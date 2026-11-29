"""Configuration drafts and source identity; TrialStore shares this SQLite database."""
from __future__ import annotations

import json
from contextlib import contextmanager
import math
import os
import re
from pathlib import Path
import secrets
import sqlite3
import time
from uuid import uuid4

PAGES = {"Overview", "Dataset", "Attributes", "Preparation", "Experiments", "Analysis", "Finalize & Download"}
PARAMETERS = {"k", "clusters", "lambda", "population", "iterations", "seed"}


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def source_identity(data):
    source = data["source_import"]
    return {"checksum": data["checksum"], "name": data["name"], "records": len(data["rows"]),
            "source_import": {k: source[k] for k in ("format", "worksheet", "header_row", "encoding", "delimiter", "columns") if k in source}}


def validate_draft(payload, names):
    if not isinstance(payload, dict) or set(payload) - {"attributes", "parameters", "schema_confirmed", "page"}:
        raise ValueError("A configuration-only draft is required; source records are not accepted.")
    attrs = payload.get("attributes")
    if not isinstance(attrs, list) or len(attrs) != len(names):
        raise ValueError("Draft columns must match the imported dataset.")
    clean = []
    for a, name in zip(attrs, names):
        if not isinstance(a, dict) or set(a) != {"name", "type", "role", "policy"} or a.get("name") != name:
            raise ValueError("Draft column names and order must match the imported dataset.")
        if (a["type"] not in ("Numerical", "Categorical") or
            a["role"] not in ("Quasi-identifier", "Sensitive", "Identifier", "Other") or
            a["policy"] not in ("Unresolved", "Explicit state", "Exclude column", "Median imputation")):
            raise ValueError("Invalid attribute classification.")
        clean.append(dict(a))
    parameters = payload.get("parameters")
    if not isinstance(parameters, dict) or set(parameters) != PARAMETERS:
        raise ValueError("Provide the six MO-OBAM parameter fields.")
    # Incomplete or scientifically invalid numbers are legitimate *drafts*, not runnable configurations.
    if any(v is not None and (type(v) not in (int, float) or abs(v) > 1e100 or not math.isfinite(v)) for v in parameters.values()):
        raise ValueError("Draft parameters must be finite numbers or empty (null).")
    confirmed = payload.get("schema_confirmed", False)
    if type(confirmed) is not bool or not isinstance(payload.get("page", "Dataset"), str) or payload.get("page", "Dataset") not in PAGES:
        raise ValueError("Invalid draft progress.")
    return {"attributes": clean, "parameters": parameters, "schema_confirmed": confirmed, "page": payload.get("page", "Dataset")}


class ProjectStore:
    def __init__(self, filename):
        self.path = Path(filename)
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR, 0o600)
        os.close(fd)
        os.chmod(self.path, 0o600)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, source TEXT NOT NULL, draft TEXT NOT NULL,
                    revision INTEGER NOT NULL, created REAL NOT NULL, updated REAL NOT NULL);
                CREATE INDEX IF NOT EXISTS projects_owner_updated ON projects(owner, updated DESC);
            """)
            db.execute("INSERT OR IGNORE INTO settings VALUES ('session_key', ?)", (secrets.token_hex(32),))
            self.secret = db.execute("SELECT value FROM settings WHERE name='session_key'").fetchone()[0]

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA secure_delete=ON")
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def decode(row):
        return {"id": row["id"], "source": json.loads(row["source"]), "draft": json.loads(row["draft"]),
                "revision": row["revision"], "created": row["created"], "updated": row["updated"]}

    def get(self, owner, identifier):
        with self.connect() as db:
            row = db.execute("SELECT * FROM projects WHERE owner=? AND id=?", (owner, identifier)).fetchone()
            return self.decode(row) if row else None

    def list(self, owner):
        with self.connect() as db:
            rows = db.execute("SELECT * FROM projects WHERE owner=? ORDER BY updated DESC", (owner,)).fetchall()
            counts = {row["project_id"]: row["total"] for row in db.execute("SELECT project_id,COUNT(*) AS total FROM trials WHERE owner=? GROUP BY project_id", (owner,)).fetchall()}
            # List is lightweight even for thousands of registered columns.
            result = []
            total = 0
            for row in rows:
                source, draft = json.loads(row["source"]), json.loads(row["draft"])
                size = len(row["source"].encode()) + len(row["draft"].encode())
                total += size
                result.append({"id": row["id"], "name": source["name"], "records": source["records"],
                               "columns": len(draft["attributes"]), "updated": row["updated"], "bytes": size,
                               "schema_confirmed": draft["schema_confirmed"]})
                result[-1]["trial_count"] = counts.get(row["id"], 0)
            return {"projects": result, "configuration_bytes": total, "database_bytes": self.path.stat().st_size}

    def create(self, owner, source, draft, identifier=None):
        identifier, now = identifier or uuid4().hex, time.time()
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO projects VALUES (?,?,?,?,1,?,?)", (identifier, owner, encode(source), encode(draft), now, now))
        return self.get(owner, identifier)

    def update(self, owner, identifier, revision, draft):
        with self.connect() as db:
            changed = db.execute("UPDATE projects SET draft=?, revision=revision+1, updated=? WHERE owner=? AND id=? AND revision=?",
                                 (encode(draft), time.time(), owner, identifier, revision)).rowcount
        return self.get(owner, identifier) if changed else None

    def import_configuration(self, owner, source, draft):
        # Serialize lookup + creation so retries/concurrent imports cannot append
        # duplicates. Navigation page and cosmetic filenames are not identity.
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            rows = db.execute("SELECT * FROM projects WHERE owner=? ORDER BY updated DESC,created DESC,id", (owner,)).fetchall()
            for row in rows:
                existing = self.decode(row)
                if (all(existing["source"][key] == source[key] for key in ("checksum", "records", "source_import"))
                    and all(existing["draft"][key] == draft[key] for key in ("attributes", "parameters", "schema_confirmed"))):
                    return existing, True
            identifier, now = uuid4().hex, time.time()
            db.execute("INSERT INTO projects VALUES (?,?,?,?,1,?,?)", (identifier, owner, encode(source), encode(draft), now, now))
            return self.decode(db.execute("SELECT * FROM projects WHERE id=? AND owner=?", (identifier, owner)).fetchone()), False

    def delete(self, owner, identifier):
        with self.connect() as db:
            return bool(db.execute("DELETE FROM projects WHERE owner=? AND id=?", (owner, identifier)).rowcount)


def register_projects(app, store, datasets, lock, owned, body, project_busy=None, project_deleted=None):
    from flask import jsonify, session

    def bind_record(record, project_id):
        record["project_id"] = project_id
        record["last_access"] = time.time()
        # Re-uploading after a browser refresh should not strand old raw copies
        # until the upload-capacity guard is reached. CSV evidence is independent.
        if not project_busy or not project_busy(session["owner"], project_id):
            for key in [key for key, other in datasets.items() if other is not record and other["owner"] == session["owner"] and other.get("project_id") == project_id]:
                datasets.pop(key)

    @app.get("/api/projects")
    def projects_list():
        return jsonify(store.list(session["owner"]))

    @app.post("/api/projects")
    def projects_create():
        payload = body()
        if not {"dataset_id", "draft"} <= set(payload) or set(payload) - {"dataset_id", "draft", "request_id"}:
            raise ValueError("Supply dataset_id and a configuration-only draft.")
        if not isinstance(payload["dataset_id"], str):
            raise ValueError("Invalid dataset identifier.")
        request_id = payload.get("request_id")
        if request_id is not None and (not isinstance(request_id, str) or not re.fullmatch(r"[0-9a-f]{32}", request_id)):
            raise ValueError("Invalid project creation request identifier.")
        with lock:
            record = owned(datasets, payload["dataset_id"])
            if record is None:
                return jsonify(error="Upload the dataset before creating a saved project."), 404
            data = record["data"]
            source = source_identity(data)
            draft = validate_draft(payload["draft"], [a["name"] for a in data["attributes"]])
        result = store.create(session["owner"], source, draft, request_id)
        if not result or any(result["source"][k] != source[k] for k in ("checksum", "source_import", "records")):
            return jsonify(error="This project creation request has already been used for a different source."), 409
        with lock:
            bind_record(record, result["id"])
        return jsonify(result), 201

    @app.get("/api/projects/<identifier>")
    def projects_get(identifier):
        project = store.get(session["owner"], identifier)
        return (jsonify(project), 200) if project else (jsonify(error="Saved project not found in this browser."), 404)

    @app.post("/api/projects/import")
    def projects_import():
        payload = body()
        if set(payload) != {"dataset_id", "backup"} or not isinstance(payload["dataset_id"], str):
            raise ValueError("Supply the re-uploaded dataset and a project backup.")
        backup = payload["backup"]
        if not isinstance(backup, dict) or set(backup) != {"format_version", "source", "draft"} or backup["format_version"] != 2:
            raise ValueError("Unsupported project backup format.")
        with lock:
            record = owned(datasets, payload["dataset_id"])
            if record is None:
                return jsonify(error="Re-upload the original dataset first."), 404
            data = record["data"]
            source = source_identity(data)
            supplied = backup["source"]
            if not isinstance(supplied, dict) or any(supplied.get(k) != source[k] for k in ("checksum", "source_import", "records")):
                return jsonify(error="The file or import layout does not match this configuration backup."), 409
            draft = validate_draft(backup["draft"], [a["name"] for a in data["attributes"]])
        result, reused = store.import_configuration(session["owner"], source, draft)
        with lock:
            bind_record(record, result["id"])
        return jsonify({**result, "import_reused": reused}), 200 if reused else 201

    @app.put("/api/projects/<identifier>")
    def projects_update(identifier):
        project = store.get(session["owner"], identifier)
        if not project:
            return jsonify(error="Saved project not found in this browser."), 404
        payload = body()
        if set(payload) != {"revision", "draft"} or type(payload["revision"]) is not int:
            raise ValueError("Supply the project revision and draft.")
        draft = validate_draft(payload["draft"], [a["name"] for a in project["draft"]["attributes"]])
        result = store.update(session["owner"], identifier, payload["revision"], draft)
        return (jsonify(result), 200) if result else (jsonify(error="This project changed in another tab. Export your settings, then reopen the saved project."), 409)

    @app.post("/api/projects/<identifier>/restore")
    def projects_restore(identifier):
        project = store.get(session["owner"], identifier)
        if not project:
            return jsonify(error="Saved project not found in this browser."), 404
        payload = body()
        if set(payload) != {"dataset_id"} or not isinstance(payload.get("dataset_id"), str):
            raise ValueError("Supply a dataset identifier.")
        with lock:
            record = owned(datasets, payload.get("dataset_id"))
            if record is None:
                return jsonify(error="Re-upload the original dataset first."), 404
            actual = source_identity(record["data"])
        expected = project["source"]
        # Filename is cosmetic; bytes, interpretation and column order are not.
        if any(actual[k] != expected[k] for k in ("checksum", "source_import", "records")):
            return jsonify(error="This file or import layout does not match the saved project. Original selections were not changed. Re-upload the original file with its saved sheet and header settings."), 409
        with lock:
            bind_record(record, identifier)
        return jsonify(project)

    @app.delete("/api/projects/<identifier>")
    def projects_delete(identifier):
        with lock:
            if project_busy and project_busy(session["owner"], identifier):
                return jsonify(error="Wait for this project's active trial before deleting its history."), 409
            if not store.delete(session["owner"], identifier):
                return jsonify(error="Saved project not found in this browser."), 404
            if project_deleted:
                project_deleted(session["owner"], identifier)
        return "", 204
