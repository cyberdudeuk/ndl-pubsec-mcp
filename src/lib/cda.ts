// Candidate critical data assets and council data gaps, from the Public Sector Data Quality Commons catalogue
// (cyberdudeuk/dq-commons, pinned in src/generated/cda-catalogue.json). Pure functions, no network.
// Every entry is a candidate inferred from public evidence: only the owning organisation can designate one.
import data from "../generated/cda-catalogue.json" with { type: "json" };

export const CDA_SOURCE = {
  ...data.source,
  ref: `${data.source.repository.replace("https://github.com/", "")}@${data.source.commit.slice(0, 7)} (${data.source.commitDate})`
};
export const CDA_ABOUT = data.about;
export const PURPOSES: Record<string, string> = data.purposes;

export interface Candidate {
  id: string; title: string; owner: string; ownerId: string; source: string; level: string; purposes: string[];
  personalData: string; peopleAtRisk: string; services: string[]; lifeEvents: string[]; evidence: string; ownerToSupply: string[];
}

export const CANDIDATES: readonly Candidate[] = data.candidates.map((c) => ({
  ...c,
  ownerToSupply: c.ownerToSupply.map((i) => data.ownerProperties[i] ?? "")
}));
export const ASSET_TYPES = data.assetTypes;
export const COUNCILS = data.councils;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ");
const words = (s: string) => norm(s).split(/\s+/).filter((w) => w.length > 1);

export interface CandidateFilter {
  organisation?: string;
  purpose?: string;
  level?: "strong candidate" | "candidate";
  peopleAtRisk?: boolean;
}

/** Every query word must start a word in the title, owner, services, life events or people at risk.
 * Strong candidates come first, then by title. */
export function searchCandidates(query: string | undefined, f: CandidateFilter = {}): Candidate[] {
  const q = words(query ?? "");
  const org = f.organisation ? norm(f.organisation).trim() : "";
  return CANDIDATES.filter((c) => {
    if (f.level && c.level !== f.level) return false;
    if (f.purpose && !c.purposes.includes(f.purpose)) return false;
    if (f.peopleAtRisk && !c.peopleAtRisk) return false;
    if (org && !norm(`${c.owner} ${c.ownerId}`).includes(org)) return false;
    if (!q.length) return true;
    const hay = words([c.title, c.owner, c.services.join(" "), c.lifeEvents.join(" "), c.peopleAtRisk].join(" "));
    return q.every((w) => hay.some((h) => h.startsWith(w)));
  }).sort((a, b) => Number(b.level === "strong candidate") - Number(a.level === "strong candidate") || a.title.localeCompare(b.title));
}

export type AssetType = (typeof data.assetTypes)[number];
export type Council = (typeof data.councils)[number];

/** Councils matched by ONS (GSS) code or by every word of the name. */
export function findCouncils(council: string): Council[] {
  const code = council.trim().toUpperCase();
  if (/^[ENSW]\d{8}$/.test(code)) return COUNCILS.filter((c) => c.gss === code);
  const q = words(council);
  return COUNCILS.filter((c) => q.every((w) => words(c.name).some((h) => h.startsWith(w))));
}

/** For one council: each asset type it holds, found on data.gov.uk or not, with who is at risk when it is missing. */
export function councilGaps(c: Council) {
  const missing = new Set(c.missing);
  const gaps = ASSET_TYPES.filter((t) => missing.has(t.id));
  return {
    council: { gss: c.gss, name: c.name, type: c.type, nation: c.nation },
    expected: c.expected,
    found: c.found,
    missing: gaps.length,
    gaps: gaps.map((t) => ({ id: t.id, name: t.name, purposes: t.purposes, sharedWith: t.sharedWith, open: t.open, peopleAtRisk: t.peopleAtRisk, source: t.source })),
    atRiskGaps: gaps.filter((t) => t.peopleAtRisk).length
  };
}

/** For one asset type: how many councils that hold it show it on data.gov.uk. */
export function assetTypeCoverage(id: string) {
  const t = ASSET_TYPES.find((x) => x.id === id.toUpperCase());
  if (!t) return undefined;
  const missingIn = COUNCILS.filter((c) => c.missing.includes(t.id));
  const showing = COUNCILS.filter((c) => c.foundTypes.includes(t.id));
  return {
    type: t,
    councilsHolding: missingIn.length + showing.length,
    councilsShowing: showing.length,
    councilsMissing: missingIn.length,
    missingIn: missingIn.map((c) => ({ gss: c.gss, name: c.name }))
  };
}
