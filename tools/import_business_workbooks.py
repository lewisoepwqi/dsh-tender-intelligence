#!/usr/bin/env python3
"""Import the two user-owned workbooks into versioned local JSON/YAML config.

Sources are never modified. JSON is emitted into .yaml files because JSON is a
valid YAML subset and this avoids a second Python YAML dependency.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlparse

import openpyxl

from analyze_workbooks import prepare_style_read_copy, sha256, scalar


def load_workbook(path: Path, scratch: Path):
    try:
        return openpyxl.load_workbook(path, data_only=False), None
    except TypeError as error:
        if "fills.Fill" not in str(error):
            raise
        copy, replacements = prepare_style_read_copy(path, scratch)
        return openpyxl.load_workbook(copy, data_only=False), {
            "readCopy": str(copy),
            "emptyFillsReplaced": replacements,
            "nonStylePartsChanged": False,
        }


def rows(ws):
    return [[scalar(cell.value) for cell in row] for row in ws.iter_rows()]


def records(ws):
    data = rows(ws)
    headers = data[0]
    while headers and headers[-1] is None:
        headers.pop()
    output = []
    for index, values in enumerate(data[1:], start=2):
        values = values[:len(headers)] + [None] * max(0, len(headers) - len(values))
        if any(value is not None and str(value).strip() for value in values):
            output.append({"_row": index, **{header: values[position] for position, header in enumerate(headers)}})
    return headers, output


def counter(values):
    return dict(sorted(collections.Counter(str(value) for value in values if value is not None and str(value).strip()).items()))


def write_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def split_terms(value):
    if value is None:
        return []
    return [part.strip() for part in re.split(r"[、，,；;\n]+", str(value)) if part.strip()]


def money_over_100m(*values):
    return any(isinstance(value, (int, float)) and value > 10000 for value in values)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("tender_workbook", type=Path)
    parser.add_argument("profile_workbook", type=Path)
    parser.add_argument("config_dir", type=Path)
    parser.add_argument("analysis_dir", type=Path)
    args = parser.parse_args()
    args.config_dir.mkdir(parents=True, exist_ok=True)
    args.analysis_dir.mkdir(parents=True, exist_ok=True)

    tender, tender_repair = load_workbook(args.tender_workbook, args.analysis_dir / "read-copies")
    profile, profile_repair = load_workbook(args.profile_workbook, args.analysis_dir / "read-copies")
    tender_hash = sha256(args.tender_workbook)
    profile_hash = sha256(args.profile_workbook)

    project_headers, projects = records(tender["招投标项目"])
    bid_headers, bids = records(tender["竞对及报价"])
    dictionary_rows = rows(tender["下拉关键词"])
    dictionary_headers = dictionary_rows[0]
    dictionaries = {}
    for column, header in enumerate(dictionary_headers):
        values = []
        for row in dictionary_rows[1:]:
            value = row[column] if column < len(row) else None
            if value is not None and str(value).strip():
                values.append(value)
        dictionaries[header] = values

    # Positions are asserted against the actual header arrays before analysis.
    expected_project_headers = [
        "负责人（必填）", "项目招标名称（必填）", "客户", "录入方式", "标包号",
        "标包名称\n(如有标包和标的2个名称，则\n都填上，“-”隔开)", "省份", "城市", "招标各阶段", "招标公告类型",
        "项目中标类型", "信息发布日期", "限价（该标包限价，万元）", "限价（项目总价，万元）", "招标公告网址",
        "中标候选人公告网址", "中标结果公告网址", "项目中标金额(万元)", "项目中标人1", "项目中标人2（联合体及多家中标时填写）",
        "项目中标人３（联合体及多家中标时填写）",
    ]
    expected_bid_headers = ["负责人（必填）", "项目招标名称（必填）", "客户（关联）（必填）", "省份", "城市", "投标结果", "开标日期", "项目报价（万元）", "竞争对手（必填）", "候选人排名"]
    if project_headers != expected_project_headers or bid_headers != expected_bid_headers:
        raise AssertionError("Workbook headers changed; refusing silent positional import")
    p = {name: name for name in project_headers}
    b = {name: name for name in bid_headers}
    owner, project_name = project_headers[0], project_headers[1]
    customer, entry_mode, lot_number = project_headers[2], project_headers[3], project_headers[4]
    stage, award_type = project_headers[8], project_headers[10]
    lot_ceiling, project_ceiling, award_amount = project_headers[12], project_headers[13], project_headers[17]
    url_columns = project_headers[14:17]
    winner_columns = project_headers[18:21]
    bid_result, bid_quote, competitor, bid_rank = bid_headers[5], bid_headers[7], bid_headers[8], bid_headers[9]

    url_domains = collections.Counter()
    url_groups = collections.defaultdict(list)
    for row in projects:
        for column in url_columns:
            url = row.get(column)
            if url:
                domain = urlparse(str(url)).hostname
                if domain:
                    url_domains[domain] += 1
                    url_groups[str(url)].append({"row": row["_row"], "projectName": row[project_name], "field": column, "lotNumber": row[lot_number]})
    duplicate_urls = {url: occurrences for url, occurrences in url_groups.items() if len(occurrences) > 1}

    checks = {
        "customer_full_name_review": [],
        "project_name_missing_customer": [],
        "split_lot_missing_number": [],
        "award_result_missing_type": [],
        "amount_over_100m_review": [],
        "candidate_missing_rank": [],
        "award_result_missing_amount": [],
        "winning_bid_missing_quote": [],
    }
    for row in projects:
        name = str(row.get(customer) or "").strip()
        if len(name) < 6 or ("公司" in name and "有限" not in name and "责任" not in name):
            checks["customer_full_name_review"].append(row["_row"])
        if name and name not in str(row.get(project_name) or ""):
            checks["project_name_missing_customer"].append(row["_row"])
        if row.get(entry_mode) == "分标包录入" and row.get(lot_number) is None:
            checks["split_lot_missing_number"].append(row["_row"])
        if row.get(stage) == "中标结果公告" and row.get(award_type) is None:
            checks["award_result_missing_type"].append(row["_row"])
        if money_over_100m(row.get(lot_ceiling), row.get(project_ceiling), row.get(award_amount)):
            checks["amount_over_100m_review"].append(row["_row"])
        if row.get(stage) == "中标结果公告" and row.get(award_amount) is None:
            checks["award_result_missing_amount"].append(row["_row"])
    for row in bids:
        if row.get(bid_result) == "中标候选人" and row.get(bid_rank) is None:
            checks["candidate_missing_rank"].append(row["_row"])
        if row.get(bid_result) == "中标" and row.get(bid_quote) is None:
            checks["winning_bid_missing_quote"].append(row["_row"])

    project_partial_rows = [row["_row"] for row in projects if not row.get(project_name) or not row.get(customer)]
    bid_partial_rows = [row["_row"] for row in bids if not row.get(bid_headers[1]) or not row.get(competitor)]
    summary = {
        "schemaVersion": 1,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "sources": {
            "tenderWorkbook": {"path": str(args.tender_workbook), "sha256": tender_hash, "readRepair": tender_repair},
            "profileWorkbook": {"path": str(args.profile_workbook), "sha256": profile_hash, "readRepair": profile_repair},
        },
        "projects": {
            "dataRows": len(projects),
            "partialRows": project_partial_rows,
            "owners": counter(row.get(owner) for row in projects),
            "stages": counter(row.get(stage) for row in projects),
            "procurementMethods": counter(row.get(project_headers[9]) for row in projects),
            "entryModes": counter(row.get(entry_mode) for row in projects),
            "awardTypes": counter(row.get(award_type) for row in projects),
            "provinces": counter(row.get(project_headers[6]) for row in projects),
            "zeroLotCeilingRows": sum(row.get(lot_ceiling) == 0 for row in projects),
            "blankLotCeilingRows": sum(row.get(lot_ceiling) is None for row in projects),
            "zeroProjectCeilingRows": sum(row.get(project_ceiling) == 0 for row in projects),
            "blankAwardAmountRows": sum(row.get(award_amount) is None for row in projects),
            "multiWinnerRows": sum(sum(row.get(column) is not None for column in winner_columns) > 1 for row in projects),
            "winnerCapacityUsed": dict(collections.Counter(sum(row.get(column) is not None for column in winner_columns) for row in projects)),
            "sourceDomains": dict(url_domains.most_common()),
            "duplicateUrlCount": len(duplicate_urls),
            "duplicateUrlRows": sum(len(items) for items in duplicate_urls.values()),
            "duplicateUrls": duplicate_urls,
        },
        "bids": {
            "dataRows": len(bids),
            "partialRows": bid_partial_rows,
            "results": counter(row.get(bid_result) for row in bids),
            "ranks": counter(row.get(bid_rank) for row in bids),
            "competitorCount": len({row.get(competitor) for row in bids if row.get(competitor)}),
            "zeroQuoteRows": sum(row.get(bid_quote) == 0 for row in bids),
            "blankQuoteRows": sum(row.get(bid_quote) is None for row in bids),
        },
        "dictionaryCounts": {key: len(value) for key, value in dictionaries.items()},
        "qualityCheckHits": {key: {"count": len(value), "rows": value} for key, value in checks.items()},
        "note": "Hits are review flags, not proof that historical rows are wrong. Zero is counted separately from blank and is not reinterpreted.",
    }
    write_json(args.analysis_dir / "summary.json", summary)

    validations = {}
    for sheet_name in ("招投标项目", "竞对及报价"):
        validations[sheet_name] = [{
            "type": dv.type,
            "formula1": dv.formula1,
            "formula2": dv.formula2,
            "allowBlank": dv.allow_blank,
            "ranges": str(dv.sqref),
        } for dv in tender[sheet_name].data_validations.dataValidation]
    check_rows = [row[0] for row in rows(tender["填写检查的方法"])[1:] if row and row[0]]
    legacy_output = {
        "version": "legacy-excel-20261207",
        "sourceWorkbook": {"path": str(args.tender_workbook), "sha256": tender_hash},
        "sheets": {
            "招投标项目": {"headers": project_headers, "freezePanes": str(tender["招投标项目"].freeze_panes), "dataValidations": validations["招投标项目"]},
            "竞对及报价": {"headers": bid_headers, "freezePanes": str(tender["竞对及报价"].freeze_panes), "dataValidations": validations["竞对及报价"]},
            "下拉关键词": {"headers": dictionary_headers, "values": dictionaries},
        },
        "qualityRules": [{
            "id": f"legacy-{index}",
            "text": text,
            "status": "verified_from_original_sheet",
            "severity": "review" if index in (1, 2, 5, 7) else "error",
        } for index, text in enumerate(check_rows, start=1)],
        "exportPolicies": {
            "moneyUnit": "万元",
            "unknownMoney": "preserve_unknown_in_core__excel_policy_requires_business_decision",
            "zeroVersusBlank": "distinct_in_core",
            "winnerCapacity": 3,
            "winnerOverflow": "review_required_never_silent_drop",
            "originalLotNumber": "preserve_in_core__excel_mapping_requires_dictionary_match",
            "historicalWorkbookUpdate": "never_overwrite_source",
        },
    }
    write_json(args.config_dir / "legacy-excel-output.yaml", legacy_output)

    source_entries = []
    for index, (domain, count) in enumerate(url_domains.most_common(), start=1):
        examples = []
        for row in projects:
            for column in url_columns:
                url = row.get(column)
                if url and urlparse(str(url)).hostname == domain and url not in examples:
                    examples.append(url)
                if len(examples) >= 3:
                    break
            if len(examples) >= 3:
                break
        source_entries.append({
            "id": f"history-{index:03d}",
            "name": domain,
            "type": "unclassified_history_source",
            "adapter": "unassigned",
            "baseUrl": f"https://{domain}",
            "allowedHosts": [domain],
            "enabled": False,
            "status": "candidate_from_history_not_access_verified",
            "historicalReferenceCount": count,
            "exampleNoticeUrls": examples,
            "note": "历史公告链接域名归纳，不把首页当作 API；授权、原始发布渠道和适配器均待审核。",
        })
    write_json(args.config_dir / "sources.yaml", {"version": 1, "sources": source_entries})

    # Current visible module table plus all visible customer dimensions.
    module_rows = rows(profile["全模块20261120"])
    modules = []
    current_lead_type = None
    current_primary = None
    for row_number, values in enumerate(module_rows[1:], start=2):
        values += [None] * (5 - len(values))
        lead_type = str(values[0]).strip() if values[0] is not None else ""
        primary = str(values[1]).strip() if values[1] is not None else ""
        secondary = str(values[2]).strip() if values[2] is not None else ""
        if lead_type:
            current_lead_type = lead_type
        if primary:
            current_primary = primary
        if not secondary:
            continue
        modules.append({
            "id": secondary,
            "row": row_number,
            "leadType": current_lead_type,
            "primaryModule": current_primary,
            "moduleCode": secondary.split("-", 1)[0],
            "moduleName": secondary.split("-", 1)[1] if "-" in secondary else secondary,
            "definition": values[3],
            "keywordsRaw": values[4],
            "keywords": split_terms(values[4]),
        })
    industry_rows = rows(profile["自身行业"])
    industries = []
    current_main = None
    for row_number, values in enumerate(industry_rows[1:], start=2):
        values += [None] * (12 - len(values))
        if values[1]:
            current_main = values[1]
        if not values[2]:
            continue
        industries.append({
            "row": row_number,
            "mainIndustry": current_main,
            "industry": values[2],
            "relatedIndustry": values[3],
            "definition": values[4],
            "keywordsRaw": values[5],
            "keywords": split_terms(values[5]),
            "mutualExclusion": values[6],
            "relationLogic": values[7],
            "replaceableSearchIndustries": values[8],
            "upstream": values[9],
            "downstream": values[10],
            "governmentLogic": values[11] if len(values) > 11 else None,
            "governmentTags": values[12] if len(values) > 12 else None,
        })
    unit_rows = rows(profile["单位性质（股权关系）"])
    unit_types = [{"id": row[0], "name": row[1], "definition": row[2]} for row in unit_rows[2:] if len(row) >= 3 and row[1]]
    tag_rows = rows(profile["客户标签"])
    tags = []
    current_group = None
    for row in tag_rows[1:]:
        row += [None] * (3 - len(row))
        if row[0]:
            current_group = row[0]
        if row[1]:
            tags.append({"group": current_group, "name": row[1], "note": row[2]})
    migration_rows = rows(profile["项目模块0918与0818的对比表"])
    migrations = [{"change": row[0], "item": row[1], "explanation": row[2]} for row in migration_rows[1:] if len(row) >= 3 and row[0]]
    target_profile = {
        "version": "business-profile-20261120",
        "status": "imported_from_user_workbook__human_editable",
        "sourceWorkbook": {"path": str(args.profile_workbook), "sha256": profile_hash},
        "matching": {
            "mode": "multi_profile_multi_module_high_recall_then_semantic_review",
            "keywordHitIsNotBusinessRelevance": True,
            "moduleIdentity": "preserve_full_secondary_label_and_version__codes_can_change",
            "historyIsNotUnconditionalPositiveSample": True,
            "moduleRules": {
                "O3-竞聘": {
                    "requireAny": ["竞聘", "竞争上岗", "内部竞聘", "岗位竞聘"],
                    "reason": "资格审查是通用招投标条款；没有竞聘强语境时不能单独触发 O3。",
                },
            },
        },
        "modules": modules,
        "customerDimensions": {
            "industries": industries,
            "unitTypes": unit_types,
            "tags": tags,
        },
        "versions": {
            "currentSheet": "全模块20261120",
            "visibleEnterpriseSheet": "线索主模块-企业咨询20261116",
            "archiveSheets": ["线索主模块20260918", "线索主模块20260818存档"],
            "comparisonSheet": "项目模块0918与0818的对比表",
            "migrations": migrations,
        },
        "samplePolicy": {
            "developmentSamples": "user_history_rows_require_business_labeling",
            "independentEvaluationSamples": "not_yet_frozen",
            "doNotUseEvaluationNamesForAutonomousDiscovery": True,
        },
    }
    write_json(args.config_dir / "target-profiles.yaml", target_profile)
    write_json(args.config_dir / "rule-pack.yaml", {
        "version": "legacy-excel-20261207+generic-v1",
        "genericRules": legacy_output["exportPolicies"],
        "legacyExcelRules": legacy_output["qualityRules"],
    })
    write_json(args.config_dir / "output-profiles.yaml", {
        "version": 1,
        "profiles": [
            {"id": "generic-jsonl", "adapter": "jsonl", "enabled": True, "includeEvidence": True, "fileName": "tender-intelligence.jsonl"},
            {"id": "collection-report-md", "adapter": "markdown_run_report", "enabled": True, "fileName": "collection-report.md"},
            {"id": "daily-opportunities-md", "adapter": "markdown_opportunities", "enabled": True, "fileName": "opportunities.md"},
            {"id": "legacy-business-excel", "adapter": "legacy_excel", "enabled": False, "contract": "legacy-excel-output.yaml", "templatePath": str(args.tender_workbook), "note": "契约已从原件提取；实现和真实导入验证前保持禁用。"},
        ],
    })
    write_json(args.config_dir / "tasks.yaml", {
        "version": 1,
        "tasks": [
            {"id": "legacy-history-import", "type": "legacy_excel_import", "enabled": True, "sourceWorkbook": str(args.tender_workbook), "targetProfiles": ["business-profile-20261120"], "outputProfiles": ["generic-jsonl", "collection-report-md"], "historyIsUnverifiedBusinessData": True},
            {"id": "daily-public-discovery", "type": "online_discovery", "enabled": False, "sources": [], "targetProfiles": ["business-profile-20261120"], "outputProfiles": ["generic-jsonl", "collection-report-md", "daily-opportunities-md"], "note": "待启用经过访问审核的正式来源；历史候选域名不等于持续采集源。"},
        ],
    })
    print(json.dumps({
        "configDir": str(args.config_dir),
        "analysis": str(args.analysis_dir / "summary.json"),
        "projectRows": len(projects),
        "bidRows": len(bids),
        "sourceDomains": len(url_domains),
        "modules": len(modules),
        "industries": len(industries),
        "unitTypes": len(unit_types),
        "tags": len(tags),
        "qualityCheckHits": {key: len(value) for key, value in checks.items()},
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
