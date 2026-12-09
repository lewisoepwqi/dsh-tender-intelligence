#!/usr/bin/env python3
"""Strict adapter for the user-supplied legacy tender workbook.

Import: XLSX -> canonical JSON with cell evidence and money status.
Export: canonical JSON -> a NEW XLSX using the original sheets/dictionaries.
"""
from __future__ import annotations

import argparse
import datetime as dt
import decimal
import hashlib
import json
import os
import re
import sys
import uuid
import zipfile
from pathlib import Path

import openpyxl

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


def records(ws):
    data = [[scalar(cell.value) for cell in row] for row in ws.iter_rows()]
    headers = data[0]
    while headers and headers[-1] is None:
        headers.pop()
    output = []
    for index, values in enumerate(data[1:], start=2):
        values = values[:len(headers)] + [None] * max(0, len(headers) - len(values))
        if any(value is not None and str(value).strip() for value in values):
            output.append({"_row": index, **{header: values[position] for position, header in enumerate(headers)}})
    return headers, output

EXPECTED_PROJECT_HEADERS = [
    "负责人（必填）", "项目招标名称（必填）", "客户", "录入方式", "标包号",
    "标包名称\n(如有标包和标的2个名称，则\n都填上，“-”隔开)", "省份", "城市", "招标各阶段", "招标公告类型",
    "项目中标类型", "信息发布日期", "限价（该标包限价，万元）", "限价（项目总价，万元）", "招标公告网址",
    "中标候选人公告网址", "中标结果公告网址", "项目中标金额(万元)", "项目中标人1", "项目中标人2（联合体及多家中标时填写）",
    "项目中标人３（联合体及多家中标时填写）",
]
EXPECTED_BID_HEADERS = ["负责人（必填）", "项目招标名称（必填）", "客户（关联）（必填）", "省份", "城市", "投标结果", "开标日期", "项目报价（万元）", "竞争对手（必填）", "候选人排名"]


def money(value):
    if value is None or (isinstance(value, str) and not value.strip()):
        return {"raw": value, "unit": "万元", "status": "unknown", "normalizedWan": None, "normalizedCny": None}
    try:
        number = decimal.Decimal(str(value))
    except decimal.InvalidOperation:
        return {"raw": value, "unit": "万元", "status": "unparsed", "normalizedWan": None, "normalizedCny": None, "missingReason": "non_numeric_legacy_value"}
    return {
        "raw": value,
        "unit": "万元",
        "status": "reported",
        "normalizedWan": str(number.normalize()),
        "normalizedCny": str((number * 10000).quantize(decimal.Decimal("0.01"))),
    }


def fingerprint(value) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def load(path: Path, scratch: Path):
    try:
        return openpyxl.load_workbook(path, data_only=False)
    except TypeError as error:
        if "fills.Fill" not in str(error):
            raise
        copy, _ = prepare_style_read_copy(path, scratch)
        return openpyxl.load_workbook(copy, data_only=False)


def import_workbook(path: Path):
    wb = load(path, Path.cwd() / ".runtime" / "legacy-excel-read")
    project_headers, projects = records(wb["招投标项目"])
    bid_headers, bids = records(wb["竞对及报价"])
    if project_headers != EXPECTED_PROJECT_HEADERS or bid_headers != EXPECTED_BID_HEADERS:
        raise ValueError("LEGACY_HEADER_MISMATCH")
    dictionary_rows = list(wb["下拉关键词"].iter_rows(values_only=True))
    dictionary = {}
    for index, header in enumerate(dictionary_rows[0][:10]):
        dictionary[header] = [scalar(row[index]) for row in dictionary_rows[1:] if row[index] is not None and str(row[index]).strip()]
    project_rows = []
    for row in projects:
        values = [row[header] for header in project_headers]
        project_rows.append({
            "recordType": "legacy_project",
            "externalId": f"招投标项目!{row['_row']}",
            "row": row["_row"],
            "owner": values[0],
            "projectDisplayName": values[1],
            "customer": values[2],
            "entryMode": values[3],
            "lotNumberRaw": values[4],
            "lotName": values[5],
            "province": values[6],
            "city": values[7],
            "stageRaw": values[8],
            "procurementMethodRaw": values[9],
            "awardTypeRaw": values[10],
            "publishedAt": values[11],
            "lotCeiling": money(values[12]),
            "projectCeiling": money(values[13]),
            "tenderUrl": values[14],
            "candidateUrl": values[15],
            "awardUrl": values[16],
            "awardAmount": money(values[17]),
            "winners": [value for value in values[18:21] if value is not None],
            "raw": {header: values[index] for index, header in enumerate(project_headers)},
            "cellEvidence": {header: {"cell": f"{openpyxl.utils.get_column_letter(index + 1)}{row['_row']}", "value": values[index]} for index, header in enumerate(project_headers) if values[index] is not None},
            "verificationStatus": "unverified_history",
        })
    bid_rows = []
    for row in bids:
        values = [row[header] for header in bid_headers]
        bid_rows.append({
            "recordType": "legacy_bid",
            "externalId": f"竞对及报价!{row['_row']}",
            "row": row["_row"],
            "owner": values[0],
            "projectDisplayName": values[1],
            "customer": values[2],
            "province": values[3],
            "city": values[4],
            "resultRaw": values[5],
            "openingDate": values[6],
            "quote": money(values[7]),
            "competitor": values[8],
            "rank": values[9],
            "raw": {header: values[index] for index, header in enumerate(bid_headers)},
            "cellEvidence": {header: {"cell": f"{openpyxl.utils.get_column_letter(index + 1)}{row['_row']}", "value": values[index]} for index, header in enumerate(bid_headers) if values[index] is not None},
            "verificationStatus": "unverified_history",
        })
    return {
        "schemaVersion": 1,
        "sourceWorkbook": {"path": str(path), "sha256": sha256(path)},
        "headers": {"projects": project_headers, "bids": bid_headers},
        "dictionary": dictionary,
        "projects": project_rows,
        "bids": bid_rows,
    }


def issue(code, message, severity="error"):
    return {"code": code, "message": message, "severity": severity}


def enum_error(record, field, dictionary, dictionary_key, label):
    value = record.get(field)
    if value is not None and value not in dictionary.get(dictionary_key, []):
        return issue("ENUM_MAPPING_FAILED", f"{label}不在当前字典中: {value}")
    return None


def validate_project(record, dictionary):
    errors, warnings = [], []
    for field, label in (("owner", "负责人"), ("projectDisplayName", "项目招标名称"), ("customer", "客户")):
        if record.get(field) is None or not str(record.get(field)).strip():
            errors.append(issue("REQUIRED_FIELD_MISSING", f"{label}为空"))
    customer = str(record.get("customer") or "").strip()
    if len(customer) < 6 or ("公司" in customer and "有限" not in customer and "责任" not in customer):
        warnings.append(issue("CUSTOMER_FULL_NAME_REVIEW", "客户全称需要重点核对", "warning"))
    if customer and customer not in str(record.get("projectDisplayName") or ""):
        errors.append(issue("PROJECT_NAME_MISSING_CUSTOMER", "项目名称未完整包含客户全称"))
    if record.get("entryMode") == "分标包录入" and record.get("lotNumberRaw") is None:
        errors.append(issue("SPLIT_LOT_MISSING_NUMBER", "分标包录入时标包号为空"))
    if record.get("stageRaw") in ("中标结果公告", "中标（成交）结果公告"):
        if record.get("awardTypeRaw") is None:
            errors.append(issue("AWARD_TYPE_MISSING", "中标结果公告未填写项目中标类型"))
        if record.get("awardAmount", {}).get("normalizedWan") is None:
            errors.append(issue("AWARD_AMOUNT_MISSING", "中标结果公告未填写中标金额"))
    if len(record.get("winners", [])) > 3:
        errors.append(issue("WINNER_OVERFLOW", "中标人超过模板3个字段容量，禁止静默丢弃"))
    for money_field in ("lotCeiling", "projectCeiling", "awardAmount"):
        value = record.get(money_field, {}).get("normalizedWan")
        if value is not None and decimal.Decimal(str(value)) > 10000:
            warnings.append(issue("AMOUNT_OVER_100M_REVIEW", f"{money_field}金额突破亿元", "warning"))
    for field, key, label in (("owner", "负责人", "负责人"), ("entryMode", "录入方式", "录入方式"), ("lotNumberRaw", "标包号", "标包号"), ("stageRaw", "招标各阶段", "招标各阶段"), ("procurementMethodRaw", "招标公告类型", "招标公告类型"), ("awardTypeRaw", "项目中标类型", "项目中标类型"), ("province", "省份", "省份"), ("city", "城市", "城市")):
        problem = enum_error(record, field, dictionary, key, label)
        if problem:
            errors.append(problem)
    return errors, warnings


def validate_bid(record, dictionary):
    errors, warnings = [], []
    for field, label in (("owner", "负责人"), ("projectDisplayName", "项目招标名称"), ("customer", "客户（关联）"), ("competitor", "竞争对手")):
        if record.get(field) is None or not str(record.get(field)).strip():
            errors.append(issue("REQUIRED_FIELD_MISSING", f"{label}为空"))
    if record.get("resultRaw") == "中标候选人" and record.get("rank") is None:
        if record.get("singleCandidateEvidence") is True:
            record["rank"] = 1
        else:
            errors.append(issue("CANDIDATE_RANK_MISSING", "中标候选人排名为空，且无只有一家候选人的证据"))
    if record.get("resultRaw") == "中标" and record.get("quote", {}).get("normalizedWan") is None:
        errors.append(issue("WINNING_BID_QUOTE_MISSING", "中标竞对记录报价为空"))
    for field, key, label in (("owner", "负责人", "负责人"), ("resultRaw", "投标结果", "投标结果"), ("rank", "候选人排名", "候选人排名"), ("province", "省份", "省份"), ("city", "城市", "城市")):
        problem = enum_error(record, field, dictionary, key, label)
        if problem:
            errors.append(problem)
    return errors, warnings


def excel_date(value):
    if not isinstance(value, str) or not value.startswith(("20", "19")):
        return value
    try:
        return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return value


def excel_number(value):
    if value is None:
        return None
    try:
        number = decimal.Decimal(str(value))
        return int(number) if number == number.to_integral_value() else float(number)
    except decimal.InvalidOperation:
        return value


def export_workbook(template: Path, payload: dict, output: Path, review_path: Path):
    if template.resolve() == output.resolve():
        raise ValueError("REFUSE_OVERWRITE_SOURCE")
    wb = load(template, output.parent / ".ti-read-copies")
    if [cell.value for cell in wb["招投标项目"][1][:21]] != EXPECTED_PROJECT_HEADERS or [cell.value for cell in wb["竞对及报价"][1][:10]] != EXPECTED_BID_HEADERS:
        raise ValueError("LEGACY_HEADER_MISMATCH")
    dictionary = payload.get("dictionary") or import_workbook(template)["dictionary"]
    for stage in ("单一来源采购公示", "中标（成交）结果公告", "终止公告", "中标候选人公示", "政府采购合同公告", "验收结果公告"):
        if stage not in dictionary.get("招标各阶段", []):
            dictionary.setdefault("招标各阶段", []).append(stage)
    for method in ("框架协议", "合作创新采购", "比选采购", "竞价采购", "谈判采购", "单源直接采购"):
        if method not in dictionary.get("招标公告类型", []):
            dictionary.setdefault("招标公告类型", []).append(method)
    for sheet_name, width in (("招投标项目", 21), ("竞对及报价", 10)):
        ws = wb[sheet_name]
        for row in ws.iter_rows(min_row=2, max_row=ws.max_row, max_col=width):
            for cell in row:
                cell.value = None
    review = []
    warnings = []
    project_ws = wb["招投标项目"]
    project_row = 2
    for record in payload.get("projects", []):
        record = dict(record)
        errors, record_warnings = validate_project(record, dictionary)
        warnings.extend({"externalId": record.get("externalId"), **item} for item in record_warnings)
        if errors:
            review.append({"recordType": "legacy_project", "externalId": record.get("externalId"), "errors": errors, "record": record})
            continue
        values = [
            record.get("owner"), record.get("projectDisplayName"), record.get("customer"), record.get("entryMode"), record.get("lotNumberRaw"), record.get("lotName"),
            record.get("province"), record.get("city"), record.get("stageRaw"), record.get("procurementMethodRaw"), record.get("awardTypeRaw"), excel_date(record.get("publishedAt")),
            excel_number(record.get("lotCeiling", {}).get("normalizedWan")), excel_number(record.get("projectCeiling", {}).get("normalizedWan")), record.get("tenderUrl"), record.get("candidateUrl"), record.get("awardUrl"),
            excel_number(record.get("awardAmount", {}).get("normalizedWan")), *(record.get("winners", []) + [None, None, None])[:3],
        ]
        for column, value in enumerate(values, start=1):
            project_ws.cell(project_row, column).value = value
        project_row += 1
    bid_ws = wb["竞对及报价"]
    bid_row = 2
    for record in payload.get("bids", []):
        record = dict(record)
        errors, record_warnings = validate_bid(record, dictionary)
        warnings.extend({"externalId": record.get("externalId"), **item} for item in record_warnings)
        if errors:
            review.append({"recordType": "legacy_bid", "externalId": record.get("externalId"), "errors": errors, "record": record})
            continue
        values = [record.get("owner"), record.get("projectDisplayName"), record.get("customer"), record.get("province"), record.get("city"), record.get("resultRaw"), excel_date(record.get("openingDate")), excel_number(record.get("quote", {}).get("normalizedWan")), record.get("competitor"), record.get("rank")]
        for column, value in enumerate(values, start=1):
            bid_ws.cell(bid_row, column).value = value
        bid_row += 1
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp.xlsx")
    wb.save(temporary)
    temporary.replace(output)
    review_path.write_text(json.dumps({"schemaVersion": 1, "items": review, "warnings": warnings}, ensure_ascii=False, indent=2) + "\n")
    # Re-open the generated file and verify exact headers and sheet names.
    check = openpyxl.load_workbook(output, read_only=True, data_only=False)
    if check.sheetnames != wb.sheetnames or [cell.value for cell in check["招投标项目"][1][:21]] != EXPECTED_PROJECT_HEADERS or [cell.value for cell in check["竞对及报价"][1][:10]] != EXPECTED_BID_HEADERS:
        raise AssertionError("GENERATED_WORKBOOK_CONTRACT_MISMATCH")
    return {
        "output": str(output),
        "sha256": sha256(output),
        "projectsWritten": project_row - 2,
        "bidsWritten": bid_row - 2,
        "reviewItems": len(review),
        "warnings": len(warnings),
        "reviewPath": str(review_path),
        "sourceOverwritten": False,
    }


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    import_parser = sub.add_parser("import")
    import_parser.add_argument("source", type=Path)
    import_parser.add_argument("output", type=Path)
    export_parser = sub.add_parser("export")
    export_parser.add_argument("template", type=Path)
    export_parser.add_argument("payload", type=Path)
    export_parser.add_argument("output", type=Path)
    export_parser.add_argument("review", type=Path)
    args = parser.parse_args()
    if args.command == "import":
        result = import_workbook(args.source)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        print(json.dumps({"output": str(args.output), "projects": len(result["projects"]), "bids": len(result["bids"]), "sourceSha256": result["sourceWorkbook"]["sha256"]}, ensure_ascii=False))
    else:
        payload = json.loads(args.payload.read_text())
        result = export_workbook(args.template, payload, args.output, args.review)
        print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"error": f"{type(error).__name__}: {error}"}, ensure_ascii=False), file=sys.stderr)
        raise
