"""Explicit tabular preparation and reporting around the unchanged MO-OBAM engine."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import time
from collections import Counter, defaultdict
from dataclasses import asdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

import numpy as np
import pandas as pd

from mo_obam.formulation import MOOBAMFormulation
from mo_obam.privacy_metrics import PrivacyRiskEvaluator
from mo_obam.pso_solver import MOOBAMParticleSwarmOptimizer, PSOConfig
from mo_obam.schema import MOOBAMConfig, MOOBAMSchema
from .tables import assemble_table

MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 1_048_576
MAX_COLUMNS = 16_384
MAX_CELLS = 1_000_000
csv.field_size_limit(MAX_BYTES)
ROLES = {"Identifier", "Quasi-identifier", "Sensitive", "Other"}
POLICIES = {"Unresolved", "Explicit state", "Exclude column", "Median imputation"}


def digest(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def numeric(value: str) -> bool:
    try:
        return bool(value.strip()) and math.isfinite(float(value))
    except (ValueError, OverflowError):
        return False


def ensure_numeric_precision(values, column):
    """Reject source-value loss before preparation; leave engine arithmetic unchanged.

    Integral values must be exactly representable. Non-integral decimals must
    survive the engine's canonical decimal-to-float-to-decimal round trip.
    This permits ordinary decimal inputs, not arbitrary-precision arithmetic.
    """
    checked = set()
    for row, value in enumerate(values, 1):
        text = str(value).strip()
        if not text or text in checked:
            continue
        checked.add(text)
        if not numeric(text):
            continue  # Existing finite/type validation provides its own error.
        converted = float(text)
        try:
            original = Decimal(text)
            represented = Decimal.from_float(converted) if original == original.to_integral_value() else Decimal(str(converted))
            preserved = original == represented
        except InvalidOperation:
            preserved = False
        if not preserved:
            raise ValueError(f"Numerical QID {column!r} loses precision in the current numeric engine at imported data row {row}. The source was not changed. Use suitably prepared numeric data, exclude this column, or classify it as categorical only if that matches its meaning.")


def read_csv(content: bytes, filename: str, encoding="auto", delimiter="auto", header_row=1) -> dict:
    if not filename.lower().endswith(".csv"):
        raise ValueError("Choose a CSV here, or use the Excel worksheet import workflow.")
    if len(content) > MAX_BYTES:
        raise ValueError("CSV uploads are limited to 10 MB.")
    if encoding not in {"auto", "utf-8-sig", "utf-16", "utf-16-le", "utf-16-be", "cp1252", "latin-1"}:
        raise ValueError("Choose a supported CSV text encoding.")
    if delimiter not in {"auto", ",", ";", "\t", "|"}:
        raise ValueError("Choose a supported CSV separator.")
    if type(header_row) is not int or not 0 <= header_row <= MAX_ROWS:
        raise ValueError("Choose a non-negative header row; 0 means no headers.")
    notes = []
    try:
        if encoding == "auto":
            encoding = "utf-16" if content.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
            sample = content[:4096]
            if encoding == "utf-8-sig" and sample.count(b"\x00") > len(sample) // 4:
                encoding = "utf-16-le" if sample[1::2].count(0) > sample[::2].count(0) else "utf-16-be"
            try:
                text = content.decode(encoding)
            except UnicodeError:
                encoding = "cp1252"
                try:
                    text = content.decode(encoding)
                except UnicodeError:
                    encoding, text = "latin-1", content.decode("latin-1")
                notes.append("A legacy text encoding was detected. Check accented characters in preview; choose the CSV encoding explicitly if needed.")
        else:
            if encoding == "utf-16" and not content.startswith((b"\xff\xfe", b"\xfe\xff")):
                raise ValueError("No UTF-16 byte-order mark found. Choose UTF-16 LE or BE explicitly, or use auto-detection.")
            text = content.decode(encoding)
        if delimiter == "auto":
            try:
                delimiter = csv.Sniffer().sniff(text[:65536], delimiters=",;\t|").delimiter
            except csv.Error:
                delimiter = ","
        reader = csv.reader(io.StringIO(text, newline=""), strict=True, delimiter=delimiter)
        raw_headers = []
        if header_row:
            for _ in range(header_row):
                raw_headers = next(reader)
        grid = []
        width = len(raw_headers)
        if width > MAX_COLUMNS:
            raise ValueError("This table exceeds the local column memory limit.")
        for values in reader:
            if not values or not any(v.strip() for v in values):
                continue
            grid.append([v if v.strip() else "" for v in values])
            width = max(width, len(values))
            if width > MAX_COLUMNS or len(grid) > MAX_ROWS or width * len(grid) > MAX_CELLS:
                raise ValueError("This table exceeds the local memory budget of 1,000,000 cells. Split it into smaller tables; no partial dataset was imported.")
    except (UnicodeError, csv.Error, StopIteration) as error:
        raise ValueError("Could not read this CSV. Check the selected encoding, separator, header row and quoting.") from error
    if not grid and not raw_headers:
        raise ValueError("The CSV contains no table cells.")
    headers, rows, mapping, layout_notes = assemble_table(raw_headers, grid)
    data = profile_table(content, filename, headers, rows)
    data["source_import"] = {"format": "csv", "encoding": encoding, "delimiter": delimiter,
                             "header_row": header_row, "notes": notes + layout_notes, "columns": mapping}
    return data


def profile_table(content: bytes, filename: str, headers: list[str], rows: list[dict]) -> dict:
    """One profiler for validated CSV and Excel tables; no preparation or imputation."""
    attributes = []
    for name in headers:
        observed = [row[name] for row in rows if row[name] != ""]
        attributes.append({
            "name": name,
            "type": "Numerical" if observed and all(numeric(v) for v in observed) else "Categorical",
            "role": "Other",
            "missing": len(rows) - len(observed),
            "distinct": len(set(observed)),
            "policy": "Unresolved" if len(observed) < len(rows) else "Explicit state",
        })
    return {"name": Path(filename.replace("\\", "/")).name[:200], "rows": rows,
            "attributes": attributes, "demo": False, "checksum": hashlib.sha256(content).hexdigest()}


def integer(parameters: dict, name: str, lower: int, upper: int | None = None) -> int:
    value = parameters.get(name)
    if type(value) is not int or value < lower or (upper is not None and value > upper):
        bounds = f"between {lower} and {upper}" if upper is not None else f"of at least {lower}"
        raise ValueError(f"{name} must be an integer {bounds}.")
    return value


def prepare(dataset: dict, payload: dict) -> tuple:
    if payload.get("schema_confirmed") is not True:
        raise ValueError("Confirm the attribute roles before running.")
    attributes = payload.get("attributes")
    source_names = [a["name"] for a in dataset["attributes"]]
    if not isinstance(attributes, list) or any(not isinstance(a, dict) for a in attributes):
        raise ValueError("Supply an attribute schema.")
    names = [a.get("name") for a in attributes]
    if any(not isinstance(name, str) for name in names) or len(names) != len(set(names)) or set(names) != set(source_names):
        raise ValueError("The schema must describe every source column exactly once.")
    parameters = payload.get("parameters")
    if not isinstance(parameters, dict):
        raise ValueError("Supply the optimizer parameters.")
    k = integer(parameters, "k", 2, MAX_ROWS)
    clusters = integer(parameters, "clusters", 1)
    population = integer(parameters, "population", 2)
    iterations = integer(parameters, "iterations", 1)
    seed = integer(parameters, "seed", 0, 2**32 - 1)
    weight = parameters.get("lambda")
    if type(weight) not in (int, float) or not math.isfinite(weight) or not 0 <= weight <= 1:
        raise ValueError("lambda must be a finite number between 0 and 1.")
    if k * clusters > len(dataset["rows"]):
        raise ValueError("Necessary size condition failed: k × clusters exceeds the record count.")
    frame = pd.DataFrame(dataset["rows"], columns=source_names)
    retained, numeric_qids, categorical_qids, sensitive = [], [], [], []
    audit = []
    annotations_by_column = defaultdict(list)
    for cell in dataset.get("cell_annotations", []):
        annotations_by_column[cell["column"]].append(cell)
    for attribute in attributes:
        name, role, kind, policy = (attribute.get(key) for key in ("name", "role", "type", "policy"))
        if not all(isinstance(value, str) for value in (role, kind, policy)) or role not in ROLES or kind not in {"Numerical", "Categorical"} or policy not in POLICIES:
            raise ValueError(f"Invalid type, role or policy for column {name!r}.")
        if role in {"Identifier", "Other"} or policy == "Exclude column":
            audit.append({"column": name, "action": "excluded", "reason": role if role in {"Identifier", "Other"} else policy})
            continue
        if name in {"cluster", "_equivalence_class"}:
            raise ValueError(f"Rename reserved engine column {name!r} before uploading.")
        annotations = annotations_by_column[name]
        cached = sum(cell["kind"] == "formula_cached" for cell in annotations)
        unavailable = len(annotations) - cached
        if cached:
            audit.append({"column": name, "action": "saved_formula_results", "cells": cached,
                          "reason": "Workbook-saved results; freshness cannot be verified and formulas were not executed."})
        if unavailable:
            audit.append({"column": name, "action": "unavailable_import_values", "cells": unavailable,
                          "reason": "See cell annotations in the import audit; resolve through an explicit missing-value policy or exclude this column."})
        missing = frame[name].eq("")
        count = int(missing.sum())
        if role == "Quasi-identifier" and kind == "Numerical":
            ensure_numeric_precision(frame[name], name)
        if count:
            if policy == "Explicit state" and (kind == "Categorical" or role == "Sensitive"):
                state = "__MISSING__"
                while state in set(frame[name]):
                    state += "_"
                frame.loc[missing, name] = state
                audit.append({"column": name, "action": "explicit_missing_state", "cells": count, "value": state})
            elif policy == "Median imputation" and kind == "Numerical" and role == "Quasi-identifier":
                observed = frame.loc[~missing, name]
                if observed.empty or not all(numeric(v) for v in observed):
                    raise ValueError(f"Cannot calculate a finite numeric median for {name!r}.")
                median = float(np.median(observed.astype(float)))
                frame.loc[missing, name] = str(median)
                audit.append({"column": name, "action": "median_imputation", "cells": count, "value": median})
            else:
                raise ValueError(f"Resolve missing values in {name!r}: select a supported explicit policy.")
        if role == "Quasi-identifier":
            if kind == "Numerical":
                if not all(numeric(str(v)) for v in frame[name]):
                    raise ValueError(f"Numeric QID {name!r} must contain only finite numbers.")
                frame[name] = frame[name].astype(float)
                numeric_qids.append(name)
            else:
                categorical_qids.append(name)
        else:
            sensitive.append(name)
        retained.append(name)
    # Keep source column order and release only explicitly classified QIDs/SAs.
    retained = [name for name in source_names if name in retained]
    schema = MOOBAMSchema(tuple(numeric_qids), tuple(categorical_qids), tuple(sensitive))
    configuration = MOOBAMConfig(k, clusters, float(weight))
    model = MOOBAMFormulation(frame.loc[:, retained], schema, configuration)
    if not math.isfinite(model.original_deviation) or model.original_deviation <= 0:
        raise ValueError("The selected QIDs have zero or non-finite original deviation; IL is undefined.")
    pso = PSOConfig(population_size=population, iterations=iterations, seed=seed)
    source_profiles = {attribute["name"]: attribute for attribute in dataset["attributes"]}
    snapshot = {"attributes": [{**source_profiles[a["name"]], **{key: a[key] for key in ("type", "role", "policy")}} for a in attributes],
                "parameters": {"k": k, "clusters": clusters, "lambda": float(weight), "population": population, "iterations": iterations, "seed": seed},
                "schema_confirmed": True}
    return model, pso, audit, snapshot


def execute(dataset: dict, payload: dict, progress) -> tuple[dict, bytes]:
    start = time.monotonic()
    model, pso, audit, snapshot = prepare(dataset, payload)
    result = MOOBAMParticleSwarmOptimizer(model, pso).solve(progress=progress)
    # Independently re-evaluate returned decision variables, not UI-supplied metrics.
    verified = model.evaluate(result.membership, result.centroids)
    if not np.allclose([verified.information_loss, verified.entropy_sum, verified.objective],
                       [result.metrics.information_loss, result.metrics.entropy_sum, result.metrics.objective]):
        raise ValueError("Returned metrics did not match independent formulation evaluation.")
    released = result.anonymized_data.drop(columns=["cluster"])
    baseline = PrivacyRiskEvaluator(model.data, model.schema).evaluate()
    privacy = PrivacyRiskEvaluator(released, model.schema).evaluate()
    if privacy.minimum_equivalence_class_size < model.config.k:
        raise ValueError("The released equivalence classes did not satisfy the configured k.")
    for name in model.schema.sensitive_attributes:
        if not released[name].equals(model.data[name]):
            raise ValueError("A sensitive attribute changed unexpectedly during optimization.")
    class_ids = released.groupby(list(model.schema.qids), dropna=False, sort=False).ngroup()
    groups = []
    for class_id in sorted(class_ids.unique()):
        group = released.loc[class_ids == class_id]
        distinct = {name: int(group[name].nunique(dropna=False)) for name in model.schema.sensitive_attributes}
        groups.append({"id": int(class_id) + 1, "size": len(group), "distinct_sensitive": distinct,
                       "homogeneous_sensitive": [name for name, count in distinct.items() if count == 1]})
    impacts = []
    for name in model.schema.qids:
        if name in model.schema.numeric_qids:
            difference = released[name].to_numpy(dtype=float) - model.data[name].to_numpy(dtype=float)
            impacts.append({"column": name, "type": "Numerical", "squared_deviation": float(np.sum(difference**2)),
                            "mean_absolute_error": float(np.mean(np.abs(difference))),
                            "changed_records": int(np.count_nonzero(difference))})
        else:
            impacts.append({"column": name, "type": "Categorical", "changed_records": int((released[name] != model.data[name]).sum())})
    core = Path(__file__).parents[1] / "mo_obam"
    implementation = hashlib.sha256(b"".join((core / name).read_bytes() for name in
        ("schema.py", "formulation.py", "pso_solver.py", "privacy_metrics.py"))).hexdigest()
    report = {
        "format_version": 1, "illustrative": False, "execution_status": "completed",
        "dataset_id": dataset["id"], "dataset_name": dataset["name"], "source_sha256": dataset["checksum"],
        "configuration": snapshot, "configuration_sha256": digest(snapshot), "implementation_sha256": implementation,
        "adapter_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "table_adapter_sha256": hashlib.sha256(Path(__file__).with_name("tables.py").read_bytes()).hexdigest(),
        "source_import": dataset.get("source_import", {"format": "csv"}),
        "excel_adapter_sha256": hashlib.sha256(Path(__file__).with_name("excel.py").read_bytes()).hexdigest()
            if dataset.get("source_import", {}).get("format") in {"xlsx", "xls", "xlsm"} else None,
        "cell_annotation_counts": {"total": len(dataset.get("cell_annotations", [])),
                                   "by_column": dict(Counter(c["column"] for c in dataset.get("cell_annotations", [])))},
        "records": len(released), "released_columns": list(released.columns), "preparation": audit,
        "original_deviation": model.original_deviation,
        "anonymized_deviation": model.deviation_after_anonymization(result.membership, result.centroids),
        "metrics": asdict(verified), "baseline_privacy": asdict(baseline), "privacy": asdict(privacy),
        "configured_cluster_sizes": list(result.cluster_sizes), "groups": groups, "attribute_impacts": impacts,
        "seconds": time.monotonic() - start,
        "validation": {"membership_valid": True, "metrics_recomputed": True, "released_k_valid": True,
                       "sensitive_values_preserved_after_preparation": True, "release_approval": False},
        "limitations": ["This is one stochastic trial, not a proof of optimality or release approval.",
                        "Only QIDs and sensitive attributes are released; Identifier, Other and excluded columns are removed.",
                        "No numerical scaling is applied. Numeric units influence the squared-distance objective.",
                        "Review residual disclosure risks and governance before sharing. CSV values may contain spreadsheet formulas; open untrusted CSV as text."],
    }
    # Ensure scientific JSON cannot contain NaN or Infinity.
    json.dumps(report, allow_nan=False)
    return report, released.to_csv(index=False).encode("utf-8")
