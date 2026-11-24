"""Bounded, session-scoped localhost Flask API. Not a hosted multi-user service."""

from __future__ import annotations

import copy
import io
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from flask import Flask, Request, jsonify, request, send_file, send_from_directory, session
from werkzeug.exceptions import HTTPException

from .service import MAX_BYTES, MAX_CELLS, MAX_COLUMNS, MAX_ROWS, execute, prepare, read_csv
from .excel import inspect_excel, read_excel


class MemoryUploadRequest(Request):
    def _get_file_stream(self, total_content_length, content_type, filename=None, content_length=None):
        # Werkzeug otherwise spools large multipart files to a temporary disk file.
        return io.BytesIO()


def create_app(test_config=None):
    dist = Path(__file__).resolve().parents[2] / "dist"
    app = Flask(__name__, static_folder=None)
    app.request_class = MemoryUploadRequest
    app.config.update(SECRET_KEY=secrets.token_hex(32), MAX_CONTENT_LENGTH=MAX_BYTES + 1024 * 1024,
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
                      SESSION_COOKIE_NAME="anonworkbench_session", TESTING=False)
    if test_config:
        app.config.update(test_config)
    datasets, jobs, workbooks = {}, {}, {}
    lock = threading.RLock()
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="anonworkbench")
    app.extensions["workbench"] = {"datasets": datasets, "jobs": jobs, "workbooks": workbooks, "lock": lock, "executor": executor}

    @app.before_request
    def local_boundary():
        if not request.path.startswith("/api/"):
            return None
        # Reject DNS rebinding, cross-site requests and non-loopback exposure.
        if request.host.split(":")[0] not in {"127.0.0.1", "localhost"}:
            return jsonify(error="This application is configured for localhost use only."), 403
        if request.remote_addr not in {None, "127.0.0.1", "::1"}:
            return jsonify(error="Remote API access is disabled."), 403
        origin = request.headers.get("Origin")
        parsed = urlsplit(origin) if origin else None
        if (request.headers.get("Sec-Fetch-Site") == "cross-site" or
            (parsed and (parsed.hostname not in {"127.0.0.1", "localhost"} or parsed.scheme != "http"))):
            return jsonify(error="Cross-site API requests are disabled."), 403
        if request.path != "/api/health" and "owner" not in session:
            session["owner"] = secrets.token_hex(24)
        with lock:
            for key in [key for key, value in workbooks.items() if time.time() - value["created"] > 3600]:
                workbooks.pop(key)
            expired = [key for key, value in datasets.items() if time.time() - value["created"] > 3600
                       and not any(job["dataset_id"] == key and job["status"] in {"queued", "running"} for job in jobs.values())]
            for key in expired:
                datasets.pop(key)
                for job_id in [j for j, job in jobs.items() if job["dataset_id"] == key]:
                    jobs.pop(job_id)

    @app.after_request
    def private_response(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error="Upload exceeds the 10 MB limit." if error.code == 413 else error.description), error.code

    @app.errorhandler(ValueError)
    def invalid_input(error):
        return jsonify(error=str(error)), 400

    def owned(mapping, identifier):
        value = mapping.get(identifier)
        if value is None or value["owner"] != session["owner"]:
            return None
        return value

    def body():
        value = request.get_json()
        if not isinstance(value, dict):
            raise ValueError("A JSON object is required.")
        return value

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", service="anonworkbench", mode="localhost-memory",
                       input_formats=["csv", "xlsx", "xls", "xlsm"], import_revision=2,
                       limits={"bytes": MAX_BYTES, "cells": MAX_CELLS, "rows": MAX_ROWS, "columns": MAX_COLUMNS},
                       retention="Uploads, runs and artifacts are held in process memory for up to one hour; restart clears them.")

    def save_dataset(data):
        # Caller holds the lock. Workbook imports and CSV use exactly the same store.
        if len(datasets) >= 8:
            return jsonify(error="Local upload capacity reached. Forget an old upload first."), 409
        identifier = uuid4().hex
        data.update(id=identifier)
        datasets[identifier] = {"owner": session["owner"], "created": time.time(), "data": data}
        return jsonify(data), 201

    @app.post("/api/workbooks")
    def inspect_workbook():
        file = request.files.get("file")
        if file is None or not file.filename:
            raise ValueError("Supply an .xlsx, .xlsm or .xls file in the file field.")
        content = file.read(MAX_BYTES + 1)
        info = inspect_excel(content, file.filename)
        with lock:
            if len(workbooks) >= 8:
                return jsonify(error="Workbook capacity reached. Cancel an old import first."), 409
            identifier = uuid4().hex
            workbooks[identifier] = {"owner": session["owner"], "created": time.time(),
                                    "content": content, "filename": file.filename, "preview": None}
        return jsonify(id=identifier, **info), 201

    @app.post("/api/workbooks/<identifier>/preview")
    def preview_workbook(identifier):
        payload = body()
        with lock:
            record = owned(workbooks, identifier)
            if record is None:
                return jsonify(error="Workbook not found. Choose the file again after a restart or expiry."), 404
            # Invalidate any old preview even if the new selection is invalid.
            record["preview"] = None
            data = read_excel(record["content"], record["filename"], payload.get("worksheet"), payload.get("header_row"))
            preview_id = uuid4().hex
            record["preview"] = {"id": preview_id, "data": data}
        return jsonify(preview_id=preview_id, name=data["name"], records=len(data["rows"]),
                       rows=data["rows"][:8], attributes=data["attributes"], source_import=data["source_import"],
                       cell_annotations=[a for a in data.get("cell_annotations", []) if a["row_index"] < 8],
                       annotation_summary={"total": len(data.get("cell_annotations", [])),
                                           "unavailable": sum(a["kind"] != "formula_cached" for a in data.get("cell_annotations", []))})

    @app.post("/api/workbooks/<identifier>/import")
    def import_workbook(identifier):
        payload = body()
        with lock:
            record = owned(workbooks, identifier)
            if record is None:
                return jsonify(error="Workbook not found. Choose the file again."), 404
            preview = record["preview"]
            if not preview or payload.get("preview_id") != preview["id"] or payload.get("acknowledged") is not True:
                raise ValueError("Preview the selected sheet and explicitly acknowledge its import notes first.")
            response = save_dataset(preview["data"])
            if response[1] == 201:
                workbooks.pop(identifier)  # Release original workbook bytes immediately after import.
            return response

    @app.delete("/api/workbooks/<identifier>")
    def delete_workbook(identifier):
        with lock:
            if owned(workbooks, identifier) is None:
                return jsonify(error="Workbook not found in this browser session."), 404
            workbooks.pop(identifier)
        return "", 204

    @app.post("/api/datasets")
    def upload():
        file = request.files.get("file")
        if file is None or not file.filename:
            raise ValueError("Supply a CSV file in the file field.")
        try:
            header_row = int(request.form.get("header_row", "1"))
        except ValueError:
            raise ValueError("CSV header row must be an integer; 0 means no headers.")
        data = read_csv(file.read(MAX_BYTES + 1), file.filename, request.form.get("encoding", "auto"),
                        request.form.get("delimiter", "auto"), header_row)
        with lock:
            return save_dataset(data)

    @app.delete("/api/datasets/<identifier>")
    def delete_dataset(identifier):
        with lock:
            if owned(datasets, identifier) is None:
                return jsonify(error="Dataset not found in this browser session."), 404
            related = [key for key, job in jobs.items() if job["dataset_id"] == identifier]
            if any(jobs[key]["status"] in {"queued", "running"} for key in related):
                return jsonify(error="Wait for this dataset's active trial before forgetting it."), 409
            for key in related:
                jobs.pop(key)
            datasets.pop(identifier)
        return "", 204

    @app.post("/api/datasets/<identifier>/validate")
    def validate(identifier):
        with lock:
            record = owned(datasets, identifier)
            if record is None:
                return jsonify(error="Dataset not found. Upload again after a backend restart."), 404
            data = record["data"]
        model, _, audit, _ = prepare(data, body())
        return jsonify(valid=True, records=model.n_records, original_deviation=model.original_deviation,
                       released_columns=list(model.data.columns), preparation=audit)

    def worker(identifier, data, payload):
        def progress(stage, iteration, total, score, feasible, infeasible):
            with lock:
                jobs[identifier]["progress"] = {"iteration": iteration, "total": total,
                    "best_objective": score, "feasible_evaluations": feasible, "infeasible_evaluations": infeasible}
        try:
            with lock:
                jobs[identifier]["status"] = "running"
            report, csv_bytes = execute(data, payload, progress)
            with lock:
                report["run_id"] = identifier
                jobs[identifier].update(status="completed", report=report, csv=csv_bytes)
        except Exception as error:
            # Do not log source rows or expose unexpected exception details.
            safe_error = str(error) if isinstance(error, (ValueError, RuntimeError)) else "Scientific execution failed. Review types and reduce the trial settings."
            with lock:
                jobs[identifier].update(status="failed", error=safe_error)

    @app.post("/api/datasets/<dataset_id>/runs")
    def start_run(dataset_id):
        payload = body()
        with lock:
            record = owned(datasets, dataset_id)
            if record is None:
                return jsonify(error="Dataset not found. Upload again after a backend restart."), 404
            data = record["data"]
            prepare(data, payload)  # Validate again server-side, before queueing work.
            if any(job["status"] in {"queued", "running"} for job in jobs.values()):
                return jsonify(error="The local worker is busy. Wait for the active trial to finish."), 409
            if len(jobs) >= 32:
                return jsonify(error="Local run capacity reached. Forget an old dataset first."), 409
            identifier = uuid4().hex
            jobs[identifier] = {"owner": session["owner"], "dataset_id": dataset_id, "status": "queued", "progress": None}
            executor.submit(worker, identifier, data, copy.deepcopy(payload))
        return jsonify(id=identifier, status="queued"), 202

    @app.get("/api/runs/<identifier>")
    def get_run(identifier):
        with lock:
            job = owned(jobs, identifier)
            if job is None:
                return jsonify(error="Run not found in this browser session."), 404
            return jsonify(copy.deepcopy({**{key: value for key, value in job.items() if key not in {"owner", "csv"}}, "id": identifier}))

    @app.post("/api/runs/<identifier>/finalize")
    def finalize(identifier):
        payload = body()
        if payload.get("acknowledged") is not True:
            raise ValueError("Explicitly acknowledge the report and residual disclosure risks first.")
        with lock:
            job = owned(jobs, identifier)
            if job is None:
                return jsonify(error="Run not found in this browser session."), 404
            if job["status"] != "completed" or not job["report"]["validation"]["released_k_valid"]:
                return jsonify(error="Only a completed, structurally validated run can be finalized."), 409
            job.setdefault("artifact_id", uuid4().hex)
            return jsonify(artifact_id=job["artifact_id"], release_approval=False)

    @app.get("/api/artifacts/<artifact_id>/<kind>")
    def artifact(artifact_id, kind):
        with lock:
            job = next((job for job in jobs.values() if job.get("artifact_id") == artifact_id
                        and job["owner"] == session["owner"]), None)
            if job is None:
                return jsonify(error="Artifact not found in this browser session."), 404
            if kind == "anonymized.csv":
                content, mime = job["csv"], "text/csv"
            elif kind == "report.json":
                import json
                content, mime = json.dumps(job["report"], indent=2, allow_nan=False).encode(), "application/json"
            else:
                return jsonify(error="Artifact not found."), 404
        return send_file(io.BytesIO(content), mimetype=mime, as_attachment=True, download_name=f"anonworkbench-{kind}")

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path=""):
        if path.startswith("api/"):
            return jsonify(error="API endpoint not found."), 404
        if not (dist / "index.html").is_file():
            return jsonify(message="API ready. Run npm run dev, or npm run build to serve the interface here.")
        if path and (dist / path).is_file():
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")

    return app
