#!/usr/bin/env python3
"""Read-only XLSX inventory for P0. Writes analysis outside the source directory."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import uuid
import warnings
import zipfile
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter

ERROR_VALUES = {"#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#GETTING_DATA"}


def scalar(value):
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return value.isoformat()
    if isinstance(value, dt.timedelta):
        return value.total_seconds()
    return str(value)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def prepare_style_read_copy(path: Path, output_root: Path) -> tuple[Path, int]:
    """Replace only empty OOXML fill elements in a separate read copy.

    Empty <fill/> is rejected by openpyxl 3.1.5. The explicit none fill has the
    same default semantics. Every non-style ZIP part remains byte-identical.
    """
    copy_dir = output_root / "_read_copies"
    copy_dir.mkdir(parents=True, exist_ok=True)
    target = copy_dir / f"{path.stem}.{os.getpid()}.xlsx"
    temporary = copy_dir / f"{path.stem}.{os.getpid()}.{uuid.uuid4().hex}.tmp.xlsx"
    replacements = 0
    try:
        with zipfile.ZipFile(path) as source, zipfile.ZipFile(temporary, "w") as destination:
            for info in source.infolist():
                payload = source.read(info.filename)
                if info.filename == "xl/styles.xml":
                    text = payload.decode("utf-8")
                    text, count = re.subn(r"<fill\s*/>", '<fill><patternFill patternType="none"/></fill>', text)
                    replacements += count
                    payload = text.encode("utf-8")
                destination.writestr(info, payload)
        if replacements == 0:
            raise ValueError("No empty fill elements found; refusing to claim a style repair")
        with zipfile.ZipFile(path) as source, zipfile.ZipFile(temporary) as copied:
            if source.namelist() != copied.namelist():
                raise AssertionError("Read copy ZIP part list differs from source")
            for name in source.namelist():
                if name != "xl/styles.xml" and source.read(name) != copied.read(name):
                    raise AssertionError(f"Read copy changed non-style part: {name}")
        temporary.replace(target)
    finally:
        if temporary.exists():
            temporary.unlink()
    return target, replacements


def analyze(path: Path, output_root: Path) -> dict:
    read_path = path
    read_repair = None
    try:
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            wb = openpyxl.load_workbook(path, data_only=False, read_only=False, keep_links=True)
            values_wb = openpyxl.load_workbook(path, data_only=True, read_only=False, keep_links=True)
    except TypeError as error:
        if "fills.Fill" not in str(error):
            raise
        read_path, replacements = prepare_style_read_copy(path, output_root)
        read_repair = {
            "reason": f"{type(error).__name__}: {error}",
            "readCopy": str(read_path),
            "readCopySha256": sha256(read_path),
            "emptyFillsReplaced": replacements,
            "sourceOverwritten": False,
            "nonStylePartsChanged": False,
        }
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            wb = openpyxl.load_workbook(read_path, data_only=False, read_only=False, keep_links=True)
            values_wb = openpyxl.load_workbook(read_path, data_only=True, read_only=False, keep_links=True)
    result = {
        "path": str(path),
        "fileName": path.name,
        "bytes": path.stat().st_size,
        "sha256": sha256(path),
        "readRepair": read_repair,
        "openpyxl": openpyxl.__version__,
        "sheetNames": wb.sheetnames,
        "activeSheet": wb.active.title if wb.active else None,
        "definedNames": [],
        "warnings": [str(item.message) for item in caught],
        "sheets": [],
    }
    for name, definition in wb.defined_names.items():
        result["definedNames"].append({"name": name, "value": definition.value, "hidden": definition.hidden})
    calculation = getattr(wb, "calculation", None)
    result["calculation"] = None if calculation is None else {
        key: scalar(getattr(calculation, key, None))
        for key in ("calcId", "calcMode", "fullCalcOnLoad", "forceFullCalc")
    }
    safe_workbook = re.sub(r"[^0-9A-Za-z._-]+", "_", path.stem)
    workbook_out = output_root / safe_workbook
    workbook_out.mkdir(parents=True, exist_ok=True)
    for sheet_index, ws in enumerate(wb.worksheets, start=1):
        value_ws = values_wb[ws.title]
        nonempty_rows = []
        formulas = []
        cached_errors = []
        comments = []
        hyperlinks = []
        styled_empty_cells = []
        for row in ws.iter_rows():
            row_values = []
            nonempty_count = 0
            for cell in row:
                value = scalar(cell.value)
                row_values.append(value)
                if value is not None:
                    nonempty_count += 1
                if cell.data_type == "f":
                    formulas.append({
                        "cell": cell.coordinate,
                        "formula": value,
                        "cachedValue": scalar(value_ws[cell.coordinate].value),
                    })
                cached = value_ws[cell.coordinate].value
                if isinstance(cached, str) and cached in ERROR_VALUES:
                    cached_errors.append({"cell": cell.coordinate, "error": cached})
                if cell.comment:
                    comments.append({"cell": cell.coordinate, "author": cell.comment.author, "text": cell.comment.text})
                if cell.hyperlink:
                    hyperlinks.append({"cell": cell.coordinate, "target": cell.hyperlink.target, "location": cell.hyperlink.location})
                if value is None and cell.has_style:
                    styled_empty_cells.append(cell.coordinate)
            if nonempty_count:
                while row_values and row_values[-1] is None:
                    row_values.pop()
                nonempty_rows.append({"row": row[0].row, "values": row_values, "nonemptyCells": nonempty_count})
        safe_sheet = f"{sheet_index:02d}_" + re.sub(r"[^0-9A-Za-z._-]+", "_", ws.title)
        sheet_payload = {
            "title": ws.title,
            "maxRow": ws.max_row,
            "maxColumn": ws.max_column,
            "nonemptyRows": nonempty_rows,
        }
        (workbook_out / f"{safe_sheet}.json").write_text(json.dumps(sheet_payload, ensure_ascii=False, indent=2) + "\n")
        validations = []
        for dv in ws.data_validations.dataValidation:
            validations.append({
                "type": dv.type,
                "operator": dv.operator,
                "formula1": dv.formula1,
                "formula2": dv.formula2,
                "allowBlank": dv.allow_blank,
                "showDropDown": dv.showDropDown,
                "showErrorMessage": dv.showErrorMessage,
                "errorTitle": dv.errorTitle,
                "error": dv.error,
                "showInputMessage": dv.showInputMessage,
                "promptTitle": dv.promptTitle,
                "prompt": dv.prompt,
                "ranges": str(dv.sqref),
            })
        hidden_rows = [index for index, dim in ws.row_dimensions.items() if dim.hidden]
        hidden_columns = [key for key, dim in ws.column_dimensions.items() if dim.hidden]
        tables = []
        for table in ws.tables.values():
            tables.append({"name": table.name, "displayName": table.displayName, "ref": table.ref})
        sheet_summary = {
            "title": ws.title,
            "state": ws.sheet_state,
            "maxRow": ws.max_row,
            "maxColumn": ws.max_column,
            "nonemptyRowCount": len(nonempty_rows),
            "nonemptyCellCount": sum(row["nonemptyCells"] for row in nonempty_rows),
            "firstNonemptyRows": nonempty_rows[:20],
            "lastNonemptyRows": nonempty_rows[-5:],
            "mergedRanges": [str(item) for item in ws.merged_cells.ranges],
            "freezePanes": str(ws.freeze_panes) if ws.freeze_panes else None,
            "autoFilter": ws.auto_filter.ref,
            "tables": tables,
            "dataValidations": validations,
            "formulas": formulas,
            "cachedErrors": cached_errors,
            "comments": comments,
            "hyperlinks": hyperlinks,
            "hiddenRows": hidden_rows,
            "hiddenColumns": hidden_columns,
            "styledEmptyCellCount": len(styled_empty_cells),
            "sheetDataJson": str((workbook_out / f"{safe_sheet}.json").relative_to(output_root)),
        }
        result["sheets"].append(sheet_summary)
    with zipfile.ZipFile(path) as archive:
        result["zipParts"] = archive.namelist()
    wb.close()
    values_wb.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("workbooks", nargs="+", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    report = {
        "schemaVersion": 1,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "readOnlySources": True,
        "workbooks": [analyze(path, args.output) for path in args.workbooks],
    }
    target = args.output / "inventory.json"
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({
        "output": str(target),
        "workbooks": [{
            "fileName": item["fileName"],
            "sha256": item["sha256"],
            "sheets": [{
                "title": sheet["title"],
                "state": sheet["state"],
                "rows": sheet["nonemptyRowCount"],
                "validations": len(sheet["dataValidations"]),
                "formulas": len(sheet["formulas"]),
                "comments": len(sheet["comments"]),
            } for sheet in item["sheets"]],
        } for item in report["workbooks"]],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
