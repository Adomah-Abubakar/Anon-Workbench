"""Bounded, session-scoped localhost Flask API. Not a hosted multi-user service."""

from __future__ import annotations

import copy
from datetime import timedelta
import io
import math
import secrets
import threading
import time
import tempfile
import weakref
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from flask import Flask, Request, jsonify, request, send_file, send_from_directory, session
from werkzeug.exceptions import HTTPException

from .service import MAX_BYTES, MAX_CELLS, MAX_COLUMNS, MAX_ROWS, execute, prepare, read_csv
from .excel import inspect_excel, read_excel
from .projects import ProjectStore, register_projects, source_identity, validate_draft
from .trials import TrialStore, ACTIVE, export_csv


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
    app.config.update(WORKSPACE_IDLE_HOURS=12, ARTIFACT_RETENTION_HOURS=12)
    if test_config:
        app.config.update(test_config)
    if app.testing and not app.config.get("PROJECT_DATABASE"):
        temporary = tempfile.TemporaryDirectory(prefix="anon-project-tests-")
        weakref.finalize(app, temporary.cleanup)
        app.config["PROJECT_DATABASE"] = str(Path(temporary.name) / "projects.sqlite3")
    store = ProjectStore(app.config.get("PROJECT_DATABASE") or Path(__file__).resolve().parents[1] / "instance" / "projects.sqlite3")
    if not (test_config and "SECRET_KEY" in test_config):
        app.config["SECRET_KEY"] = store.secret
    app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=365)
    app.config["SESSION_REFRESH_EACH_REQUEST"] = False
    app.extensions["projects"] = store
    trials = TrialStore(store)
    app.extensions["trials"] = trials
    defaults = {"idle_hours": float(app.config["WORKSPACE_IDLE_HOURS"]), "artifact_hours": float(app.config["ARTIFACT_RETENTION_HOURS"])}
    if any(not math.isfinite(v) or not 0 < v <= 8760 for v in defaults.values()):
        raise ValueError("Retention defaults must be positive hours, up to one year.")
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
            session.permanent = True
        with lock:
            now, policies = time.time(), {}
            def policy(owner):
                if owner not in policies:
                    policies[owner] = trials.settings(owner, defaults)
                return policies[owner]
            for key in [key for key, value in workbooks.items() if now - value.get("last_access", value["created"]) >= policy(value["owner"])["idle_hours"] * 3600]:
                workbooks.pop(key)
            expired = [key for key, value in datasets.items() if now - value.get("last_access", value["created"]) >= policy(value["owner"])["idle_hours"] * 3600
                       and not any(job["dataset_id"] == key and job["status"] in {"queued", "running"} for job in jobs.values())]
            for key in expired:
                datasets.pop(key)
            # Completed artifacts have their own clock. Source expiry must never
            # delete newly completed evidence or the first completed status poll.
            for key in [key for key, job in jobs.items() if job["status"] not in ACTIVE
                        and now - job.get("finished", now) >= policy(job["owner"])["artifact_hours"] * 3600]:
                jobs.pop(key)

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

    def project_deleted(owner, project_id):
        for key in [key for key, job in jobs.items() if job["owner"] == owner and job.get("project_id") == project_id]:
            jobs.pop(key)
        for record in datasets.values():
            if record["owner"] == owner and record.get("project_id") == project_id:
                record.pop("project_id", None)

    register_projects(app, store, datasets, lock, owned, body, trials.busy, project_deleted)

    def run_view(identifier):
        result = trials.get(session["owner"], identifier)
        job = owned(jobs, identifier)
        if result is None:
            return None
        result["progress"] = job.get("progress") if job and result["status"] in ACTIVE else None
        if job and job.get("evidence_saved") is False:
            result.update(status="failed", error=job["error"], evidence_saved=False)
        result["csv_available"] = bool(job and "csv" in job)
        result["csv_expires_at"] = (job["finished"] + trials.settings(session["owner"], defaults)["artifact_hours"] * 3600
                                    if result["csv_available"] else None)
        return result

    @app.get("/api/workspace/settings")
    def workspace_settings():
        return jsonify(trials.settings(session["owner"], defaults))

    @app.put("/api/workspace/settings")
    def save_workspace_settings():
        payload = body()
        if set(payload) != {"idle_hours", "artifact_hours"} or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 < v <= 8760 for v in payload.values()):
            raise ValueError("Choose positive retention hours, up to 8,760 hours (one year).")
        return jsonify(trials.save_settings(session["owner"], payload))

    @app.post("/api/workspace/heartbeat")
    def heartbeat():
        payload = body()
        if set(payload) - {"project_id", "dataset_id", "workbook_id"} or any(not isinstance(v, str) for v in payload.values()):
            raise ValueError("Supply only project, dataset or workbook identifiers.")
        pid = payload.get("project_id")
        if pid and store.get(session["owner"], pid) is None:
            return jsonify(error="Saved project not found."), 404
        with lock:
            now = time.time()
            for key, record in datasets.items():
                if record["owner"] == session["owner"] and (key == payload.get("dataset_id") or pid and record.get("project_id") == pid):
                    record["last_access"] = now
            workbook = owned(workbooks, payload.get("workbook_id"))
            if workbook:
                workbook["last_access"] = now
            current = owned(datasets, payload.get("dataset_id"))
        return jsonify(dataset_available=current is not None,
                       upload_expires_at=current["last_access"] + trials.settings(session["owner"], defaults)["idle_hours"] * 3600 if current else None)

    @app.get("/api/projects/<project_id>/trials")
    def project_trials(project_id):
        if store.get(session["owner"], project_id) is None:
            return jsonify(error="Saved project not found."), 404
        result = trials.list(session["owner"], project_id, request.args.get("include_archived") == "1")
        with lock:
            for item in result["trials"]:
                job = owned(jobs, item["id"])
                if job and job.get("evidence_saved") is False:
                    item.update(status="failed", error=job["error"], evidence_saved=False)
                item["csv_available"] = bool(job and "csv" in job)
                item["csv_expires_at"] = job["finished"] + trials.settings(session["owner"], defaults)["artifact_hours"] * 3600 if item["csv_available"] else None
        return jsonify(result)

    @app.get("/api/projects/<project_id>/trials/export.<kind>")
    def export_trials(project_id, kind):
        project = store.get(session["owner"], project_id)
        if project is None:
            return jsonify(error="Saved project not found."), 404
        result = trials.list(session["owner"], project_id, include_archived=True, details=kind == "json")
        if kind == "json":
            from .projects import encode
            content = encode({"format_version": 1, "kind": "anonworkbench-trial-results", "exported_at": time.time(),
                              "source": project["source"], "configuration_draft": project["draft"], "trials": result["trials"],
                              "contains_dataset_records": False, "optimizer_checkpoint": False}).encode()
            mime = "application/json"
        elif kind == "csv":
            content, mime = export_csv(result["trials"]), "text/csv"
        else:
            return jsonify(error="Choose JSON or CSV results export."), 404
        return send_file(io.BytesIO(content), mimetype=mime, as_attachment=True, download_name=f"anonworkbench-all-trials.{kind}")

    @app.put("/api/runs/<identifier>/archive")
    def archive_trial(identifier):
        payload = body()
        if set(payload) != {"archived"} or type(payload["archived"]) is not bool:
            raise ValueError("Supply archived: true or false.")
        with lock:
            trial = trials.get(session["owner"], identifier)
            if trial is None:
                return jsonify(error="Trial not found."), 404
            if trial["status"] in ACTIVE:
                return jsonify(error="Wait for this trial to finish before archiving it."), 409
            trials.archive(session["owner"], identifier, payload["archived"])
        return "", 204

    @app.delete("/api/runs/<identifier>")
    def delete_trial(identifier):
        with lock:
            trial = trials.get(session["owner"], identifier)
            if trial is None:
                return jsonify(error="Trial not found."), 404
            if trial["status"] in ACTIVE:
                return jsonify(error="Wait for this trial to finish before deleting it."), 409
            trials.delete(session["owner"], identifier)
            jobs.pop(identifier, None)
        return "", 204

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", service="anonworkbench", mode="localhost-memory",
                       input_formats=["csv", "xlsx", "xls", "xlsm"], import_revision=3,
                       project_drafts=True,
                       local_execution_revision=1,
                       trial_history_revision=1,
                       limits={"bytes": MAX_BYTES, "cells": MAX_CELLS, "rows": MAX_ROWS, "columns": MAX_COLUMNS},
                       retention="Configuration and trial evidence persist in SQLite until deleted. Source uploads expire after configurable inactivity; CSV downloads expire independently after completion. Defaults are 12 hours. Python restart clears records and CSVs, not saved reports.")

    def save_dataset(data):
        # Caller holds the lock. Workbook imports and CSV use exactly the same store.
        if len(datasets) >= 8:
            return jsonify(error="Local upload capacity reached. Forget an old upload first."), 409
        identifier = uuid4().hex
        data.update(id=identifier)
        datasets[identifier] = {"owner": session["owner"], "created": time.time(), "last_access": time.time(), "data": data}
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
                                    "last_access": time.time(), "content": content, "filename": file.filename, "preview": None}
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
            record["last_access"] = time.time()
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
            if request.args.get("keep_artifacts") != "1":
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
            record["last_access"] = time.time()
        model, _, audit, _ = prepare(data, body())
        return jsonify(valid=True, records=model.n_records, original_deviation=model.original_deviation,
                       released_columns=list(model.data.columns), preparation=audit)

    def worker(identifier, owner, data, payload):
        def progress(stage, iteration, total, score, feasible, infeasible):
            with lock:
                jobs[identifier]["progress"] = {"iteration": iteration, "total": total,
                    "best_objective": score, "feasible_evaluations": feasible, "infeasible_evaluations": infeasible}
        try:
            with lock:
                trials.start(owner, identifier)
                jobs[identifier]["status"] = "running"
            report, csv_bytes = execute(data, payload, progress)
            with lock:
                report["run_id"] = identifier
                retained = trials.finish(owner, identifier, report=report)
                jobs[identifier].update(status="completed", report=retained, csv=csv_bytes, finished=time.time())
        except Exception as error:
            # Do not log source rows or expose unexpected exception details.
            safe_error = ("This trial ran out of memory on the local machine. Close other applications or reduce the trial size before retrying."
                          if isinstance(error, MemoryError) else str(error) if isinstance(error, (ValueError, RuntimeError))
                          else "Scientific execution failed. Review types and reduce the trial settings.")
            with lock:
                try:
                    trials.finish(owner, identifier, error=safe_error)
                    jobs[identifier].update(status="failed", error=safe_error, finished=time.time())
                except Exception:
                    jobs[identifier].update(status="failed", finished=time.time(), evidence_saved=False,
                        error="Trial evidence could not be saved to SQLite. Check available disk space and database permissions; this outcome is not safely persisted.")

    @app.post("/api/datasets/<dataset_id>/runs")
    def start_run(dataset_id):
        payload = body()
        with lock:
            record = owned(datasets, dataset_id)
            if record is None:
                return jsonify(error="Dataset not found. Upload again after a backend restart."), 404
            data = record["data"]
            if any(job["status"] in {"queued", "running"} for job in jobs.values()):
                return jsonify(error="The local worker is busy. Wait for the active trial to finish."), 409
            _, _, _, configuration = prepare(data, payload)
            source = source_identity(data)
            project_id = payload.get("project_id", record.get("project_id"))
            if project_id is not None and not isinstance(project_id, str):
                raise ValueError("Invalid project identifier.")
            project = store.get(session["owner"], project_id) if project_id else None
            if payload.get("project_id") and project is None:
                return jsonify(error="Saved project not found."), 404
            if project and any(project["source"][k] != source[k] for k in ("checksum", "source_import", "records")):
                return jsonify(error="Dataset does not match this saved project."), 409
            if project is None:
                draft = {"attributes": [{k: a[k] for k in ("name", "type", "role", "policy")} for a in configuration["attributes"]],
                         "parameters": configuration["parameters"], "schema_confirmed": True, "page": "Experiments"}
                project = store.create(session["owner"], source, validate_draft(draft, [a["name"] for a in data["attributes"]]))
            project_id = project["id"]
            record.update(project_id=project_id, last_access=time.time())
            identifier = uuid4().hex
            trials.create(session["owner"], identifier, project_id, dataset_id, source, configuration)
            jobs[identifier] = {"owner": session["owner"], "project_id": project_id, "dataset_id": dataset_id, "status": "queued", "progress": None}
            try:
                executor.submit(worker, identifier, session["owner"], data, copy.deepcopy(payload))
            except Exception:
                trials.finish(session["owner"], identifier, error="The local worker could not start. Retry explicitly.")
                jobs[identifier].update(status="failed", finished=time.time())
                return jsonify(id=identifier, status="failed", project_id=project_id,
                               error="The local worker could not start. Retry explicitly."), 202
        return jsonify(id=identifier, status="queued", project_id=project_id), 202

    @app.get("/api/runs/<identifier>")
    def get_run(identifier):
        with lock:
            result = run_view(identifier)
            if result is None:
                return jsonify(error="Run not found in this browser session."), 404
            return jsonify(result)

    @app.post("/api/runs/<identifier>/finalize")
    def finalize(identifier):
        payload = body()
        if payload.get("acknowledged") is not True:
            raise ValueError("Explicitly acknowledge the report and residual disclosure risks first.")
        with lock:
            result = run_view(identifier)
            if result is None:
                return jsonify(error="Run not found in this browser session."), 404
            if result["status"] != "completed" or not result["report"]["validation"]["released_k_valid"]:
                return jsonify(error="Only a completed, structurally validated run can be finalized."), 409
            job = owned(jobs, identifier)
            if not result["csv_available"] or job is None:
                return jsonify(error="The CSV is no longer in memory. The saved analysis remains available; re-upload and explicitly rerun to obtain a new CSV."), 409
            job.setdefault("artifact_id", uuid4().hex)
            return jsonify(artifact_id=job["artifact_id"], release_approval=False, expires_at=result["csv_expires_at"])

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
