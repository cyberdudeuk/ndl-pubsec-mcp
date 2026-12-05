#!/usr/bin/env python3
"""Compile the candidate critical data asset catalogue (cyberdudeuk/dq-commons, catalogue/) into
src/generated/cda-catalogue.json for the cda_search and council_gaps tools.

Usage: python3 tools/compile_cda_catalogue.py <path to a clone of dq-commons> <commit> <commit date>

The catalogue is published under CC BY 4.0 and built from GOV.UK, data.gov.uk and ONS data (Open Government
Licence v3.0). It holds no contact details or personal data; this compiler keeps only the fields the tools need
and refuses to write if an email address appears anywhere.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "generated" / "cda-catalogue.json"
EMAIL = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)


def rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def split(v: str) -> list[str]:
    return [x.strip() for x in re.split(r"[;|]", v or "") if x.strip()]


def https(u: str) -> str:
    return u if re.match(r"^https?://", u or "") else ""


def compile_catalogue(clone: Path, commit: str, date: str) -> dict:
    cat = clone / "catalogue"
    cands = [{
        "id": c["asset_id"], "title": c["title"][:200], "owner": c["owner"], "ownerId": c["owner_org_id"],
        "source": c["source"], "level": c["level"], "purposes": split(c["purposes"]),
        "personalData": c["personal_data"], "peopleAtRisk": c["people_at_risk"],
        "services": split(c["linked_services"])[:5], "lifeEvents": split(c["life_events"]),
        "evidence": https(c["evidence_url"]), "ownerToSupply": split(c["owner_to_supply"]),
    } for c in rows(cat / "data" / "candidate-critical-data-assets.csv")]
    # The properties only an owner can supply repeat on every row: store each once and point to it by number
    props = sorted({p for c in cands for p in c["ownerToSupply"]})
    for c in cands:
        c["ownerToSupply"] = [props.index(p) for p in c["ownerToSupply"]]
    types = yaml.safe_load((cat / "reference" / "local-authority-asset-types.yaml").read_text(encoding="utf-8"))["types"]
    asset_types = [{
        "id": t["id"], "name": t["name"], "purposes": t.get("purposes", []), "sharedWith": t.get("shared_with", []),
        "route": t.get("route", ""), "personalData": str(t.get("personal_data", "")),
        "peopleAtRisk": t.get("people_at_risk", ""), "open": str(t.get("open", "")), "nations": t.get("nations", []),
        "source": https(t.get("source", "")),
    } for t in types]
    found: dict[str, list[str]] = {}
    for g in rows(cat / "data" / "local-authority-asset-gaps.csv"):
        if not g["status"].startswith("gap"):
            found.setdefault(g["gss_code"], []).append(g["asset_type_id"])
    councils = [{
        "gss": r["gss_code"], "name": r["authority"], "type": r["council_type"], "nation": r["nation"],
        "expected": int(r["asset_types_expected"] or 0), "found": int(r["asset_types_found"] or 0),
        "missing": split(r["missing"]), "foundTypes": sorted(found.get(r["gss_code"], [])),
    } for r in rows(cat / "data" / "local-authorities.csv")]
    doc = {
        "source": {"repository": "https://github.com/cyberdudeuk/dq-commons", "path": "catalogue/", "commit": commit,
                   "commitDate": date, "licence": "CC BY 4.0 (built from Open Government Licence v3.0 data)"},
        "about": "Candidate critical data assets of the UK public sector, inferred from public evidence by the Public "
                 "Sector Data Quality Commons: top 75 services, GOV.UK services and journeys, council statutory data and "
                 "data.gov.uk. Candidates only: only the owning organisation can designate a critical data asset.",
        "purposes": {"P1": "Public service delivery", "P2": "Legislative, legal or contractual requirement",
                     "P3": "Defence, national security and resilience", "P4": "Policy development and evaluation",
                     "P5": "Official statistics", "P6": "Public interest", "P7": "Fraud and error"},
        "ownerProperties": props, "candidates": cands, "assetTypes": asset_types, "councils": councils,
    }
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    if EMAIL.search(text):
        raise SystemExit("refusing to write: an email address survived compilation")
    return doc


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    d = compile_catalogue(Path(sys.argv[1]), sys.argv[2], sys.argv[3])
    OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(d['candidates'])} candidates, {len(d['assetTypes'])} council asset types, "
          f"{len(d['councils'])} councils, dq-commons {sys.argv[2][:7]}")
