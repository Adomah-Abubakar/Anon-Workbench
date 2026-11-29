"""Durable, owner-scoped scientific evidence; never source rows or CSV records."""
from __future__ import annotations

import copy
import csv
import hashlib
import io
import json
import time
from datetime import datetime, timezone

from .projects import encode

ACTIVE = {"queued", "running"}
TERMINAL = {"completed", "failed", "interrupted"}
REPORT_FIELDS = {
    "format_version", "illustrative", "execution_status", "dataset_id", "dataset_name", "source_sha256",
    "configuration", "configuration_sha256", "implementation_sha256", "adapter_sha256",
    "table_adapter_sha256", "excel_adapter_sha256", "records", "released_columns",
    "original_deviation", "anonymized_deviation", "metrics", "baseline_privacy", "privacy",
    "configured_cluster_sizes", "groups", "attribute_impacts", "seconds", "validation", "limitations",
    "cell_annotation_counts",
}


def comparison_key(source, configuration):
    attrs = [{k: a[k] for k in ("name", "type", "role", "policy")} for a in configuration["attributes"]]
    return hashlib.sha256(encode({"checksum": source["checksum"], "import": source["source_import"], "attributes": attrs}).encode()).hexdigest()


def evidence_report(report, source, configuration):
    # Only trusted, server-produced reports enter here. Whitelisting prevents a
    # later engine extension accidentally persisting rows, centroids or formulas.
    clean = {k: copy.deepcopy(v) for k, v in report.items() if k in REPORT_FIELDS}
    clean["configuration"] = copy.deepcopy(configuration)
    clean["source_import"] = copy.deepcopy(source["source_import"])
    clean["preparation"] = [{k: a[k] for k in ("column", "action", "reason", "cells") if k in a}
                            for a in report.get("preparation", [])]
    clean["comparison_key"] = comparison_key(source, configuration)
    return clean


class TrialStore:
    def __init__(self, projects):
        self.projects = projects
        with projects.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS trials (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, project_id TEXT NOT NULL,
                    dataset_id TEXT NOT NULL, source TEXT NOT NULL, configuration TEXT NOT NULL,
                    comparison_key TEXT NOT NULL, status TEXT NOT NULL, created REAL NOT NULL,
                    started REAL, finished REAL, error TEXT, report TEXT, summary TEXT,
                    archived INTEGER NOT NULL DEFAULT 0,
                    number INTEGER NOT NULL,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);
                CREATE INDEX IF NOT EXISTS trials_owner_project_created ON trials(owner,project_id,created DESC);
                CREATE TABLE IF NOT EXISTS trial_counters (
                    project_id TEXT PRIMARY KEY, value INTEGER NOT NULL,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);
                CREATE TABLE IF NOT EXISTS workspace_preferences (
                    owner TEXT PRIMARY KEY, idle_hours REAL NOT NULL, artifact_hours REAL NOT NULL);
            """)
            # One local backend process owns a database. No automatic rerun or
            # checkpoint recovery is implied by surviving scientific evidence.
            db.execute("UPDATE trials SET status='interrupted', finished=?, error=? WHERE status IN ('queued','running')",
                       (time.time(), "Python stopped before this trial finished. No result was saved; rerun explicitly."))

    def settings(self, owner, defaults):
        with self.projects.connect() as db:
            row = db.execute("SELECT idle_hours,artifact_hours FROM workspace_preferences WHERE owner=?", (owner,)).fetchone()
        return dict(row) if row else dict(defaults)

    def save_settings(self, owner, values):
        with self.projects.connect() as db:
            db.execute("INSERT INTO workspace_preferences VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET idle_hours=excluded.idle_hours,artifact_hours=excluded.artifact_hours",
                       (owner, values["idle_hours"], values["artifact_hours"]))
        return values

    def create(self, owner, identifier, project_id, dataset_id, source, configuration):
        with self.projects.connect() as db:
            db.execute("INSERT INTO trial_counters VALUES(?,1) ON CONFLICT(project_id) DO UPDATE SET value=value+1", (project_id,))
            number = db.execute("SELECT value FROM trial_counters WHERE project_id=?", (project_id,)).fetchone()[0]
            db.execute("INSERT INTO trials(id,owner,project_id,dataset_id,source,configuration,comparison_key,status,created,number) VALUES(?,?,?,?,?,?,?,'queued',?,?)",
                       (identifier, owner, project_id, dataset_id, encode(source), encode(configuration), comparison_key(source, configuration), time.time(), number))

    def start(self, owner, identifier):
        with self.projects.connect() as db:
            db.execute("UPDATE trials SET status='running',started=? WHERE owner=? AND id=? AND status='queued'", (time.time(), owner, identifier))

    def finish(self, owner, identifier, report=None, error=None):
        trial = self.get(owner, identifier)
        if trial is None:
            raise RuntimeError("Trial evidence row disappeared while running.")
        clean = evidence_report(report, trial["source"], trial["configuration"]) if report is not None else None
        if clean is not None:
            clean["run_id"] = identifier
            clean["trial_number"] = trial["number"]
        summary = None if clean is None else {
            "metrics": {k: clean["metrics"][k] for k in ("information_loss", "entropy_sum", "objective")},
            "privacy": {k: clean["privacy"][k] for k in ("homogeneity_attack_records", "minimum_equivalence_class_size", "equivalence_classes", "linkage_attack_records")},
            "seconds": clean["seconds"],
        }
        with self.projects.connect() as db:
            db.execute("UPDATE trials SET status=?,finished=?,error=?,report=?,summary=? WHERE owner=? AND id=?",
                       ("completed" if clean is not None else "failed", time.time(), error,
                        encode(clean) if clean is not None else None, encode(summary) if summary is not None else None, owner, identifier))
        return clean

    @staticmethod
    def decode(row, details=True):
        source, config = json.loads(row["source"]), json.loads(row["configuration"])
        value = {"id": row["id"], "number": row["number"], "project_id": row["project_id"], "dataset_id": row["dataset_id"],
                 "dataset_name": source["name"], "source_sha256": source["checksum"], "records": source["records"],
                 "parameters": config["parameters"], "comparison_key": row["comparison_key"],
                 "status": row["status"], "created": row["created"], "started": row["started"],
                 "finished": row["finished"], "archived": bool(row["archived"])}
        if row["error"]:
            value["error"] = row["error"]
        if row["summary"]:
            value.update(json.loads(row["summary"]))
        if details:
            value.update(source=source, configuration=config)
            if row["report"]:
                value["report"] = json.loads(row["report"])
        return value

    def get(self, owner, identifier):
        with self.projects.connect() as db:
            row = db.execute("SELECT * FROM trials WHERE owner=? AND id=?", (owner, identifier)).fetchone()
        return self.decode(row) if row else None

    def list(self, owner, project_id, include_archived=False, details=False):
        columns = "*" if details else "id,number,project_id,dataset_id,source,configuration,comparison_key,status,created,started,finished,archived,error,summary"
        with self.projects.connect() as db:
            rows = db.execute(f"SELECT {columns} FROM trials WHERE owner=? AND project_id=?" + ("" if include_archived else " AND archived=0") + " ORDER BY created,id", (owner, project_id)).fetchall()
            total = db.execute("SELECT COUNT(*),COALESCE(SUM(length(CAST(source AS BLOB))+length(CAST(configuration AS BLOB))+COALESCE(length(CAST(report AS BLOB)),0)+COALESCE(length(CAST(summary AS BLOB)),0)+COALESCE(length(CAST(error AS BLOB)),0)),0) FROM trials WHERE owner=? AND project_id=?", (owner, project_id)).fetchone()
        return {"trials": [self.decode(row, details) for row in rows], "total_count": total[0], "storage_bytes": total[1]}

    def busy(self, owner, project_id):
        with self.projects.connect() as db:
            return db.execute("SELECT 1 FROM trials WHERE owner=? AND project_id=? AND status IN ('queued','running') LIMIT 1", (owner, project_id)).fetchone() is not None

    def archive(self, owner, identifier, archived):
        with self.projects.connect() as db:
            return bool(db.execute("UPDATE trials SET archived=? WHERE owner=? AND id=? AND status NOT IN ('queued','running')", (int(archived), owner, identifier)).rowcount)

    def delete(self, owner, identifier):
        with self.projects.connect() as db:
            return bool(db.execute("DELETE FROM trials WHERE owner=? AND id=? AND status NOT IN ('queued','running')", (owner, identifier)).rowcount)


def export_csv(trials):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["trial_id", "trial_number", "dataset", "status", "archived", "submitted_utc", "started_utc", "finished_utc",
                     "k", "clusters", "lambda", "population", "iterations", "seed", "information_loss", "objective",
                     "entropy_sum", "ha_records", "minimum_released_class_size", "linkage_0.05", "linkage_0.075", "linkage_0.1", "error"])
    def date(value):
        return datetime.fromtimestamp(value, timezone.utc).isoformat() if value is not None else ""
    def safe(value):
        # These are metadata exports, not the engine's scientific record CSV.
        return "'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value
    for trial in trials:
        p, m, risk = trial["parameters"], trial.get("metrics", {}), trial.get("privacy", {})
        writer.writerow([safe(v) for v in [trial["id"], trial["number"], trial["dataset_name"], trial["status"], trial["archived"],
            date(trial["created"]), date(trial["started"]), date(trial["finished"]),
            *[p[k] for k in ("k", "clusters", "lambda", "population", "iterations", "seed")],
            m.get("information_loss", ""), m.get("objective", ""), m.get("entropy_sum", ""),
            risk.get("homogeneity_attack_records", ""), risk.get("minimum_equivalence_class_size", ""),
            *[risk.get("linkage_attack_records", {}).get(k, "") for k in ("0.05", "0.075", "0.1")], trial.get("error", "")]])
    return output.getvalue().encode("utf-8")
