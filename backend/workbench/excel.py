"""Inspectable Excel tables with separate source annotations and model values."""

from __future__ import annotations

import io
import math
from contextlib import ExitStack, contextmanager
from datetime import date, datetime, time, timedelta
from zipfile import ZipFile

import openpyxl
import xlrd

from .service import MAX_BYTES, MAX_CELLS, MAX_COLUMNS, MAX_ROWS, profile_table
from .tables import assemble_table

MAX_HEADER_ROW = 1_048_576
MAX_EXPANDED_BYTES = 32 * 1024 * 1024
NOTES = [
    "One sheet is imported, starting at column A and the selected header row. Sheets are never combined.",
    "Blank rows are skipped; blank cells stay missing. Hidden rows and columns are included. Merged cells are not filled down or across.",
    "Dates and times become ISO text; booleans become True/False text. Review inferred types and attribute roles before running.",
    "Stored values are imported, not display formatting: currencies, percentages and numeric zero-padding are not reproduced. Text leading zeros are preserved; store identifiers as text in Excel.",
]


@contextmanager
def workbook(content: bytes, filename: str):
    extension = filename.rsplit(".", 1)[-1].lower()
    if extension not in {"xlsx", "xlsm", "xls"}:
        raise ValueError("Choose an .xlsx, .xlsm or .xls workbook. Encrypted and .xlsb files need a readable copy first.")
    if not content or len(content) > MAX_BYTES:
        raise ValueError("Excel uploads must be non-empty and at most 10 MB.")
    book = None
    try:
        if extension in {"xlsx", "xlsm"}:
            with ZipFile(io.BytesIO(content)) as archive:
                entries = archive.infolist()
                if len(entries) > 10000 or sum(i.file_size for i in entries) > MAX_EXPANDED_BYTES:
                    raise ValueError("This workbook expands beyond the local 32 MB safety limit.")
                if any(i.flag_bits & 1 for i in entries):
                    raise ValueError("Encrypted workbooks are not supported. Upload an unencrypted copy.")
                for entry in entries:
                    if entry.filename.lower().endswith((".xml", ".rels")):
                        xml = archive.read(entry).upper()
                        if b"<!DOCTYPE" in xml or b"<!ENTITY" in xml:
                            raise ValueError("Workbook XML declarations are not supported.")
            book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=False, keep_links=False)
        else:
            book = xlrd.open_workbook(file_contents=content, on_demand=True, ragged_rows=True,
                                      formatting_info=True, logfile=io.StringIO())
        if (len(book.worksheets) if extension != "xls" else book.nsheets) > 100:
            raise ValueError("Choose a workbook with at most 100 worksheets.")
        yield book, extension
    except ValueError:
        raise
    except Exception as error:
        # Parser exceptions may contain source values. Do not expose them to clients or logs.
        raise ValueError("Could not read this Excel workbook. Check the format, remove password protection, or save a fresh values-only copy.") from error
    finally:
        if book is not None:
            book.close() if extension != "xls" else book.release_resources()


def inspect_excel(content: bytes, filename: str) -> dict:
    with workbook(content, filename) as (book, extension):
        if extension != "xls":
            sheets = [{"name": s.title, "hidden": s.sheet_state != "visible"} for s in book.worksheets]
        else:
            # Visibility is stored in sheet metadata; no sheet content is needed for selection.
            sheets = [{"name": name, "hidden": bool(book.sheet_by_index(i).visibility)}
                      for i, name in enumerate(book.sheet_names())]
        if not sheets or len(sheets) > 100:
            raise ValueError("Choose a workbook with between 1 and 100 worksheets.")
        return {"name": filename.replace("\\", "/").rsplit("/", 1)[-1][:200], "format": extension,
                "sheets": sheets, "notes": NOTES + ([
                    "Legacy .xls formula cells expose saved results only. They cannot be identified or recalculated reliably here; verify and save current values in Excel first."
                ] if extension == "xls" else [
                    "Formulas and errors do not block viewing or import. Saved formula results are used where available, with freshness unverified. Missing results and errors remain visibly annotated and require an explicit missing-value policy only if their columns are retained for a run. Formulas and macros are never executed."
                ])}


def cell_text(value, coordinate: str) -> str:
    if value is None:
        return ""
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, timedelta):
        return str(value)
    if isinstance(value, bool):
        return "True" if value else "False"
    if isinstance(value, (float, int)):
        if not math.isfinite(value):
            raise ValueError(f"Non-finite numeric cell at {coordinate}.")
        return str(int(value)) if float(value).is_integer() else str(value)
    text = str(value)
    return text if text.strip() else ""


def read_excel(content: bytes, filename: str, sheet: str, header_row: int) -> dict:
    if not isinstance(sheet, str) or not sheet:
        raise ValueError("Select one worksheet by name.")
    if type(header_row) is not int or not 0 <= header_row <= MAX_HEADER_ROW:
        raise ValueError("Choose a non-negative header row; 0 means no headers.")
    with ExitStack() as stack:
        book, extension = stack.enter_context(workbook(content, filename))
        names = book.sheetnames if extension != "xls" else book.sheet_names()
        if sheet not in names:
            raise ValueError("The selected worksheet was not found.")
        table = book[sheet] if extension != "xls" else book.sheet_by_name(sheet)
        cached_rows = None
        if extension != "xls":
            # Ignore inaccurate stored dimensions; iterate actual XML with hard scan limits.
            table.reset_dimensions()
            values = table.iter_rows(min_row=max(1, header_row))
            cached = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True, keep_links=False)
            stack.callback(cached.close)
            cached[sheet].reset_dimensions()
            cached_rows = cached[sheet].iter_rows(min_row=max(1, header_row))
        else:
            values = (table.row(i) for i in range(max(0, header_row - 1), table.nrows))
        raw_headers, grid, annotations, width = None if header_row else [], [], [], 0
        for row_number, cells in enumerate(values, max(1, header_row)):
            if row_number > MAX_ROWS or len(cells) > MAX_COLUMNS:
                raise ValueError("Selected sheet exceeds Excel's row or column bounds.")
            saved = next(cached_rows, ()) if cached_rows is not None else ()
            text, row_annotations = [], []
            for column, cell in enumerate(cells, 1):
                coordinate = f"{openpyxl.utils.get_column_letter(column)}{row_number}"
                annotation = None
                if extension != "xls":
                    value = cell.value
                    if cell.data_type == "f":
                        result = saved[column - 1] if column <= len(saved) else None
                        available = result is not None and result.data_type != "e" and (result.value is not None or result.data_type == "str")
                        formula = cell.value if isinstance(cell.value, str) else getattr(cell.value, "text", None) or "Excel array/data-table formula"
                        error = result is not None and result.data_type == "e"
                        annotation = {"kind": "formula_cached" if available else "cell_error" if error else "formula_unavailable",
                                      "formula": formula, "display": str(result.value) if error else formula}
                        value = result.value if available else None
                    elif cell.data_type == "e":
                        annotation = {"kind": "cell_error", "display": str(value)}
                        value = None
                else:
                    value = cell.value
                    if cell.ctype == xlrd.XL_CELL_ERROR:
                        annotation = {"kind": "cell_error", "display": xlrd.error_text_from_code.get(value, "Excel error")}
                        value = None
                    elif cell.ctype in {xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK}:
                        value = None
                    elif cell.ctype == xlrd.XL_CELL_BOOLEAN:
                        value = bool(value)
                    elif cell.ctype == xlrd.XL_CELL_DATE:
                        value = xlrd.xldate_as_datetime(value, book.datemode)
                        if 0 <= cell.value < 1:
                            value = value.time()
                try:
                    rendered = cell_text(value, coordinate)
                except ValueError:
                    annotation = {"kind": "unsupported_value", "display": str(value)}
                    rendered = ""
                if annotation:
                    row_annotations.append({**annotation, "coordinate": coordinate, "column_index": column - 1})
                text.append(rendered)
            while text and text[-1] == "" and not any(a["column_index"] == len(text) - 1 for a in row_annotations):
                text.pop()
            if raw_headers is None:
                raw_headers = text
                for annotation in row_annotations:
                    if annotation["kind"] != "formula_cached":
                        raw_headers[annotation["column_index"]] = annotation["display"]
                width = len(raw_headers)
                continue
            if not text and not row_annotations:
                continue
            for annotation in row_annotations:
                annotations.append({**annotation, "row_index": len(grid)})
            grid.append(text)
            width = max(width, len(text))
            if width * len(grid) > MAX_CELLS:
                raise ValueError("This table exceeds the local memory budget of 1,000,000 cells. Split it into smaller tables; no partial dataset was imported.")
        if raw_headers is None or (not raw_headers and not grid):
            raise ValueError("The selected worksheet contains no table cells at this header row.")
        headers, rows, mapping, layout_notes = assemble_table(raw_headers, grid)
    data = profile_table(content, filename, headers, rows)
    if annotations:
        data["cell_annotations"] = [{**a, "column": headers[a["column_index"]]} for a in annotations]
    data["source_import"] = {"format": extension, "worksheet": sheet, "header_row": header_row,
                             "notes": inspect_excel(content, filename)["notes"] + layout_notes, "columns": mapping}
    return data
