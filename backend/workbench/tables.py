"""Lossless column mapping for inspectable tables, independent of model validation."""


def assemble_table(raw_headers, grid):
    width = max([len(raw_headers), *(len(row) for row in grid)], default=0)
    originals = [*raw_headers, *([""] * (width - len(raw_headers)))]
    reserved = {name.strip() for name in originals if name.strip()}
    headers, used, mapping = [], set(), []
    for index, original in enumerate(originals, 1):
        name = original.strip()
        if not name or name in used:
            base = name or f"Column_{index}"
            name, suffix = base, 2
            while name in used or (name in reserved and name != original.strip()):
                name = f"{base}__{suffix}"
                suffix += 1
        used.add(name)
        headers.append(name)
        mapping.append({"position": index, "original": original, "name": name})
    rows = [dict(zip(headers, [*row, *([""] * (width - len(row)))])) for row in grid]
    notes = []
    if any(item["original"] != item["name"] for item in mapping):
        notes.append("Blank, repeated or whitespace-padded headers have unique workspace names. Original column labels are preserved in the column mapping; no data columns were dropped.")
    if any(len(row) != len(raw_headers) for row in grid):
        notes.append("Uneven rows were padded with missing cells, and extra columns retained with generated names. Review the table before selecting attributes.")
    return headers, rows, mapping, notes
