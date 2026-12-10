// End-to-end over the MCP protocol, using the SDK's in-memory transport and a stubbed catalogue.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createServer, PROMPT_NAMES, TOOL_NAMES } from "../src/server.js";
import { ckanPackage, jsonResponse, validDataset } from "./fixtures.js";

let client: Client;

async function connect(fetcher: (u: string) => Promise<Response>) {
  const server = createServer({ fetcher, baseUrl: "https://ckan.example.org/api/action" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const c = new Client({ name: "test", version: "0" });
  await c.connect(b);
  return c;
}

const data = (r: unknown) => (r as { structuredContent: Record<string, unknown> }).structuredContent;

beforeEach(async () => {
  client = await connect(async (u) =>
    u.includes("package_search")
      ? jsonResponse({ success: true, result: { count: 2, results: [ckanPackage(), ckanPackage({ id: "b", name: "b" })] } })
      : jsonResponse({ success: true, result: ckanPackage() })
  );
});

describe("MCP server", () => {
  it("lists exactly the read-only tools in TOOL_NAMES", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.destructiveHint).toBe(false);
      expect(t.description?.length).toBeGreaterThan(40);
    }
  });

  it("catalogue_search returns summarised results", async () => {
    const r = data(await client.callTool({ name: "catalogue_search", arguments: { query: "school census", limit: 2 } }));
    expect(r.ok).toBe(true);
    expect(r.returned).toBe(2);
    expect(JSON.stringify(r)).not.toMatch(/@example\.org/);
  });

  it("catalogue_search rejects each bad input on its own, before calling the catalogue", async () => {
    // one fault per call, so one rule cannot mask another (defect D-012)
    for (const args of [{ query: "x" }, { query: "flood risk", limit: 21 }, { query: "flood risk", limit: 0 }, { query: "flood risk", offset: -1 }, { query: "flood risk", organisation: "Bad Slug!" }]) {
      const r = await client.callTool({ name: "catalogue_search", arguments: args });
      expect(r.isError, JSON.stringify(args)).toBe(true);
    }
    const ok = await client.callTool({ name: "catalogue_search", arguments: { query: "flood risk", limit: 20 } });
    expect(ok.isError).toBeFalsy();
  });

  it("dataset_describe returns the dataset and its xGov MEM gaps", async () => {
    const r = data(await client.callTool({ name: "dataset_describe", arguments: { id: "school-census-example" } }));
    const mem = r.xgovMem as { valid: boolean; draftRecord: Record<string, unknown> };
    expect(mem.valid).toBe(false);
    expect(mem.draftRecord.type).toBe("dcat:Dataset");
    expect(JSON.stringify(r)).not.toMatch(/@example\.org/);
  });

  it("dataset_describe refuses ids that are not slugs", async () => {
    const r = await client.callTool({ name: "dataset_describe", arguments: { id: "../../etc/passwd" } });
    expect(r.isError).toBe(true);
  });

  it("metadata_validate validates a record", async () => {
    const ok = data(await client.callTool({ name: "metadata_validate", arguments: { record: validDataset } }));
    expect(ok.valid).toBe(true);
    const bad = data(await client.callTool({ name: "metadata_validate", arguments: { record: { ...validDataset, accessRights: "nope" } } }));
    expect(bad.valid).toBe(false);
  });

  it("standard_explain lists all and finds one, and says what it knows when it cannot", async () => {
    const all = data(await client.callTool({ name: "standard_explain", arguments: {} }));
    expect((all.standards as unknown[]).length).toBeGreaterThanOrEqual(5);
    const one = data(await client.callTool({ name: "standard_explain", arguments: { id: "xgov-mem" } }));
    expect((one.standard as { provenance: string }).provenance).toMatch(/^[VSKU]$/);
    const none = await client.callTool({ name: "standard_explain", arguments: { id: "nothing-like-this" } });
    expect(none.isError).toBe(true);
  });

  it("reports catalogue outages as tool errors with a hint", async () => {
    const down = await connect(async () => { throw new TypeError("fetch failed"); });
    const r = await down.callTool({ name: "catalogue_search", arguments: { query: "flood risk" } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r)).toMatch(/NDL_MCP_CKAN_BASE/);
  });

  it("exposes the rule set and standards register as resources", async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual(["ndl-pubsec-mcp://exchanges", "ndl-pubsec-mcp://federation", "ndl-pubsec-mcp://standards", "ndl-pubsec-mcp://xgov-mem/rules"]);
    const r = await client.readResource({ uri: "ndl-pubsec-mcp://xgov-mem/rules" });
    expect((r.contents[0] as { text: string }).text).toContain("Dataset");
  });

  it("term_lookup summarises the bundled vocabulary and certifies nothing in it", async () => {
    const r = data(await client.callTool({ name: "term_lookup", arguments: {} }));
    const v = r.vocabulary as { certified: number; terms: number };
    expect(r.ok).toBe(true);
    expect(v.terms).toBeGreaterThan(10);
    expect(v.certified).toBe(0);
  });

  it("term_lookup finds a term with its certification state", async () => {
    const r = data(await client.callTool({ name: "term_lookup", arguments: { query: "DCAT" } }));
    const t = (r.terms as { label: string; certification: { certified: boolean; reviewLevel: string } }[])[0];
    expect(t.label).toBe("DCAT");
    expect(t.certification).toMatchObject({ certified: false, reviewLevel: "unknown" });
  });

  it("term_lookup reads a configured register and reports a certified term", async () => {
    const dir = mkdtempSync(join(tmpdir(), "r2-"));
    const path = join(dir, "glossary.json");
    writeFileSync(path, JSON.stringify({ terms: [{ term_id: "EX-001", preferred_label: "Data owner", definition: "Accountable for a data domain.", status: "endorsed", drafted_by: "human", review_level: "H3", semantic_bindings: "dept.assets.owner" }] }));
    const server = createServer({ vocabPath: path, fetcher: async () => jsonResponse({ success: true, result: {} }) });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const c = new Client({ name: "test", version: "0" });
    await c.connect(b);
    const r = data(await c.callTool({ name: "term_lookup", arguments: { id: "EX-001" } }));
    expect(r.term).toMatchObject({ bindings: ["dept.assets.owner"], certification: { certified: true, reviewLevel: "H3" } });
    rmSync(dir, { recursive: true, force: true });
  });

  it("term_lookup reports an unreadable register as an error, not as an empty vocabulary", async () => {
    const server = createServer({ vocabPath: "/nonexistent/glossary.json", fetcher: async () => jsonResponse({ success: true, result: {} }) });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const c = new Client({ name: "test", version: "0" });
    await c.connect(b);
    const r = await c.callTool({ name: "term_lookup", arguments: { query: "owner" } });
    expect(r.isError).toBe(true);
  });

  it("term_lookup rejects bad input before searching", async () => {
    for (const args of [{ query: "x" }, { id: "bad id!" }, { query: "dcat", limit: 26 }]) {
      const r = await client.callTool({ name: "term_lookup", arguments: args });
      expect(r.isError, JSON.stringify(args)).toBe(true);
    }
  });

  it("domain_list names the data quality commons with its provenance", async () => {
    const r = data(await client.callTool({ name: "domain_list", arguments: {} }));
    const domains = r.domains as { domain: string; self: boolean; vendoredFrom?: string; tools: string[] }[];
    expect(domains.find((d) => d.self)?.tools.sort()).toEqual([...TOOL_NAMES].sort());
    const dq = domains.find((d) => d.domain === "data-quality");
    expect(dq?.vendoredFrom).toMatch(/^cyberdudeuk\/dq-commons@[0-9a-f]{7}/);
    expect(dq?.tools).toContain("check_data");
    // D-021: the vendored manifest once listed 12 of the 15 tools dq-commons serves (fixed in dq-commons#41)
    expect(dq?.tools).toHaveLength(15);
    expect(dq?.tools).toEqual(expect.arrayContaining(["playbook", "estimate_effort", "weave_rules"]));
  });

  it("api_search finds HMRC's VAT check, which the catalogue lacks, and labels its source", async () => {
    const r = data(await client.callTool({ name: "api_search", arguments: { query: "VAT number" } }));
    const apis = r.apis as { name: string; inCatalogue: boolean; source: string; documentation: string }[];
    expect(r.ok).toBe(true);
    expect(apis[0].name).toBe("Check a UK VAT number");
    expect(apis[0].inCatalogue).toBe(false);
    expect(apis[0].source).toMatch(/named source, checked \d{4}-\d{2}-\d{2} \(V\)/);
    expect(apis[0].documentation).toMatch(/^https:\/\/www\.tax\.service\.gov\.uk\//);
  });

  it("api_search filters by provider and returns catalogue entries with a pinned source", async () => {
    const r = data(await client.callTool({ name: "api_search", arguments: { query: "EORI", provider: "hm-revenue-customs" } }));
    const apis = r.apis as { name: string; provider: string; source: string; inCatalogue: boolean }[];
    expect(apis.map((a) => a.name)).toEqual(["Check an EORI Number"]);
    expect(apis[0].provider).toBe("HM Revenue & Customs");
    expect(apis[0].inCatalogue).toBe(true);
    expect(apis[0].source).toMatch(/^co-cddo\/api-catalogue@[0-9a-f]{7} \(\d{4}-\d{2}-\d{2}\)$/);
  });

  it("api_search returns nothing rather than guessing, and rejects bad input", async () => {
    const none = data(await client.callTool({ name: "api_search", arguments: { query: "zzqx nonexistent" } }));
    expect(none.total).toBe(0);
    const bad = await client.callTool({ name: "api_search", arguments: { query: "x" } });
    expect(bad.isError).toBe(true);
    const inj = await client.callTool({ name: "api_search", arguments: { query: "tax", provider: "<script>" } });
    expect(inj.isError).toBe(true);
  });

  it("no API entry carries an email address (C-01, compile_api_catalogue drops the maintainer field)", async () => {
    const r = data(await client.callTool({ name: "api_search", arguments: { query: "api", limit: 25 } }));
    expect(JSON.stringify(r)).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const { ALL_APIS } = await import("../src/lib/apis.js");
    expect(JSON.stringify(ALL_APIS)).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  });

  it("exchange_search finds exchanges by journey, party and audience, each with sources", async () => {
    const death = data(await client.callTool({ name: "exchange_search", arguments: { query: "report a death" } }));
    expect((death.exchanges as { id: string }[]).map((e) => e.id)).toContain("tell-us-once");
    const hmrc = data(await client.callTool({ name: "exchange_search", arguments: { party: "HMRC" } }));
    expect((hmrc.exchanges as { parties: string[] }[]).every((e) => e.parties.some((p) => p.includes("HMRC")))).toBe(true);
    const biz = data(await client.callTool({ name: "exchange_search", arguments: { audience: "Business" } }));
    expect((biz.exchanges as { audience: string }[]).every((e) => e.audience.toLowerCase().includes("business"))).toBe(true);
    const all = data(await client.callTool({ name: "exchange_search", arguments: {} }));
    for (const e of all.exchanges as { sources: { url: string }[]; provenance: string }[]) {
      expect(e.sources.length).toBeGreaterThan(0);
      for (const src of e.sources) expect(src.url).toMatch(/^https:\/\//);
      expect(["V", "S", "K", "U"]).toContain(e.provenance);
    }
    expect((all.register as { agreements: number }).agreements).toBeGreaterThan(0);
  });

  it("cda_search returns candidates only, strong first, with filters", async () => {
    const r = data(await client.callTool({ name: "cda_search", arguments: { query: "universal credit" } }));
    const list = r.candidates as { level: string; title: string; ownerToSupply: string[]; purposes: string[] }[];
    expect(list.length).toBeGreaterThan(0);
    expect(r.note).toMatch(/not designations/);
    expect(list.every((c) => ["strong candidate", "candidate"].includes(c.level))).toBe(true);
    const firstOther = list.findIndex((c) => c.level !== "strong candidate");
    if (firstOther >= 0) expect(list.slice(firstOther).every((c) => c.level !== "strong candidate")).toBe(true);
    expect(list.every((c) => c.ownerToSupply.every((p) => p.length > 0))).toBe(true);
    const stats = data(await client.callTool({ name: "cda_search", arguments: { purpose: "P5", level: "strong candidate", limit: 25 } }));
    expect((stats.candidates as { purposes: string[]; level: string }[]).every((c) => c.purposes.includes("P5") && c.level === "strong candidate")).toBe(true);
    const risk = data(await client.callTool({ name: "cda_search", arguments: { people_at_risk: true, organisation: "Department for Education" } }));
    expect((risk.candidates as { peopleAtRisk: string; owner: string }[]).every((c) => c.peopleAtRisk && /education/i.test(c.owner))).toBe(true);
    expect((r.source as { commit: string }).commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("council_gaps reports a council's gaps, an asset type's coverage, and the list of types", async () => {
    const types = data(await client.callTool({ name: "council_gaps", arguments: {} }));
    expect(types.total).toBe(32);
    const byCode = data(await client.callTool({ name: "council_gaps", arguments: { council: "E06000001" } }));
    expect((byCode.council as { name: string }).name).toMatch(/Hartlepool/);
    expect(byCode.expected).toBe((byCode.found as number) + (byCode.missing as number));
    expect(byCode.note).toMatch(/not missing data/);
    const care = data(await client.callTool({ name: "council_gaps", arguments: { asset_type: "LA05" } }));
    expect(care.councilsHolding).toBe((care.councilsShowing as number) + (care.councilsMissing as number));
    expect(care.councilsMissing as number).toBeGreaterThan(care.councilsShowing as number);
    const none = await client.callTool({ name: "council_gaps", arguments: { council: "Nowhere Atall" } });
    expect(none.isError).toBe(true);
    const bad = await client.callTool({ name: "council_gaps", arguments: { council: "<script>" } });
    expect(bad.isError).toBe(true);
  });

  it("request_terms gives outcomes, gateways by purpose, answer grades and a word screen", async () => {
    const all = data(await client.callTool({ name: "request_terms", arguments: {} }));
    expect((all.outcomes as { id: string }[]).map((o) => o.id)).toEqual(["match", "near-miss", "gap", "held"]);
    const gws = all.gateways as { url: string; id: string }[];
    expect(gws.filter((g) => g.id !== "none").every((g) => g.url.startsWith("https://www.legislation.gov.uk/"))).toBe(true);
    const fraud = data(await client.callTool({ name: "request_terms", arguments: { purpose: "P7", section: "gateways" } }));
    expect((fraud.gateways as { id: string }[]).map((g) => g.id)).toEqual(["dea-5-3", "dea-5-4"]);
    expect(fraud.outcomes).toBeUndefined();
    const sens = data(await client.callTool({ name: "request_terms", arguments: { need: "Blue Badge eligibility from benefits records" } }));
    expect((sens.screen as { tier: string; matched: string[] }).tier).toBe("sensitive");
    expect((sens.screen as { matched: string[] }).matched).toEqual(expect.arrayContaining(["benefit", "blue badge", "eligib"]));
    // negative tests: whole words only, so "taxi" and "courtyard" do not trip the screen
    const open = data(await client.callTool({ name: "request_terms", arguments: { need: "taxi ranks and courtyard gritting routes" } }));
    expect((open.screen as { tier: string }).tier).toBe("open");
    const bad = await client.callTool({ name: "request_terms", arguments: { purpose: "P9" } });
    expect(bad.isError).toBe(true);
  });

  it("the critical data asset catalogue holds no email addresses", async () => {
    const { CANDIDATES, COUNCILS, ASSET_TYPES } = await import("../src/lib/cda.js");
    expect(JSON.stringify({ CANDIDATES, COUNCILS, ASSET_TYPES })).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  });

  it("metadata_validate refuses a record larger than the limit (D-042)", async () => {
    const big = { title: "x".repeat(110_000) };
    const r = await client.callTool({ name: "metadata_validate", arguments: { record: big } });
    expect(r.isError).toBe(true);
  });

  it("exchange_search rejects a party with characters outside the allowlist", async () => {
    const r = await client.callTool({ name: "exchange_search", arguments: { party: "<script>" } });
    expect(r.isError).toBe(true);
  });

  it("standard_explain filters by domain", async () => {
    const r = data(await client.callTool({ name: "standard_explain", arguments: { domain: "Cyber security" } }));
    const list = r.standards as { domain: string }[];
    expect(list.length).toBeGreaterThan(3);
    expect(list.every((s) => s.domain === "Cyber security")).toBe(true);
  });

  it("offers exactly the prompts in PROMPT_NAMES, each naming the tools it uses", async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name).sort()).toEqual([...PROMPT_NAMES].sort());
    const p = await client.getPrompt({ name: "journey-exchanges", arguments: { journey: "register a death" } });
    const text = (p.messages[0]!.content as { text: string }).text;
    expect(text).toContain("exchange_search");
    expect(text).toContain("register a death");
  });

  it("server_search lists estate servers and marks candidates as not endorsed", async () => {
    const r = data(await client.callTool({ name: "server_search", arguments: {} }));
    const list = r.servers as { id: string; status: string }[];
    expect(list.find((s) => s.id === "discoverability")?.status).toBe("this server");
    expect(list.find((s) => s.id === "dcat-ap-uk")?.status).toBe("estate");
    for (const c of list.filter((s) => s.status.startsWith("candidate"))) expect(c.status).toMatch(/not endorsed/);
    const law = data(await client.callTool({ name: "server_search", arguments: { query: "legislation" } }));
    expect((law.servers as unknown[]).length).toBeGreaterThan(0);
  });
});
