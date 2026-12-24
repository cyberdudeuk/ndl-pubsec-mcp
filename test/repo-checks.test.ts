// Vaccination: every repository check must fail on a deliberately broken copy of the repository.
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module without types
import { checkRepo, findEmails, isDeckOrFilm } from "../tools/check-repo.mjs";
import standards from "../src/data/standards.json" with { type: "json" };

const ROOT = join(import.meta.dirname, "..");
const temps: string[] = [];

const ignoredDirs = readFileSync(join(ROOT, ".gitignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l.endsWith("/")).map((l) => l.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const IGNORED = new RegExp(`(^|[\\\\/])(\\.git|${ignoredDirs.join("|")})([\\\\/]|$)`);

function brokenCopy(breakIt: (dir: string) => void): string[] {
  const dir = mkdtempSync(join(tmpdir(), "ndl-check-"));
  temps.push(dir);
  // Skip everything git ignores (read from .gitignore), so local output such as screenshots never slows the
  // deliberate-break copies (defect D-045, check C-38).
  cpSync(ROOT, dir, { recursive: true, filter: (s) => !IGNORED.test(relative(ROOT, s)) });
  breakIt(dir);
  return checkRepo(dir) as string[];
}

afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("repository checks", () => {
  it("the real repository passes", () => {
    expect(checkRepo(ROOT)).toEqual([]);
  });

  it("C-01 catches an email address and allows reserved example domains only in tests", () => {
    const planted = ["someone", "gov.uk"].join("@");
    expect(findEmails(`contact ${planted}`)).toHaveLength(1);
    expect(findEmails("a@example.org", { allowReserved: true })).toHaveLength(0);
    expect(findEmails("a@example.org")).toHaveLength(1);
    expect(brokenCopy((d) => writeFileSync(join(d, "docs", "planted.md"), `Write to ${planted}`)).join()).toMatch(/C-01/);
  });

  it("C-02 catches a deck or film", () => {
    expect(isDeckOrFilm("x/pitch.PPTX")).toBe(true);
    expect(brokenCopy((d) => writeFileSync(join(d, "docs", "showcase.mp4"), "")).join()).toMatch(/C-02/);
  });

  it("C-03 catches a workflow GitHub would ignore", () => {
    expect(brokenCopy((d) => writeFileSync(join(d, ".github", "workflows", "CI"), "name: CI")).join()).toMatch(/C-03/);
  });

  it("C-04 catches unfilled placeholders", () => {
    expect(brokenCopy((d) => writeFileSync(join(d, "docs", "p.md"), "git clone https://github.com/[username]/x")).join()).toMatch(/C-04/);
  });

  it("C-05 catches a tool with no test or no data dictionary entry", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "src", "server.ts");
      writeFileSync(p, readFileSync(p, "utf8") + '\nserver.registerTool("orphan_tool", {}, async () => ({ content: [] }));\n');
    });
    expect(out.filter((x) => x.startsWith("C-05 orphan_tool"))).toHaveLength(2);
  });

  it("C-06 catches a defect with no check", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "docs", "defect-register.md");
      writeFileSync(p, readFileSync(p, "utf8") + "\n| D-999 | 2026-11-08 | planted | none | none | open |\n");
    });
    expect(out.join()).toMatch(/C-06 D-999/);
  });

  it("C-07 catches a stale department claim", () => {
    expect(brokenCopy((d) => { mkdirSync(join(d, "docs"), { recursive: true }); writeFileSync(join(d, "docs", "old.md"), "work produced as a DSIT officer"); }).join()).toMatch(/C-07/);
  });


  it("C-08 catches conformance figures that do not match the recorded run", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "docs", "conformance.md");
      writeFileSync(p, readFileSync(p, "utf8").replace("All 12 valid examples", "All 13 valid examples"));
    });
    expect(out.join()).toMatch(/C-08/);
    const readme = brokenCopy((d) => {
      const p = join(d, "README.md");
      writeFileSync(p, readFileSync(p, "utf8").replace("all 32 cases", "all 31 cases"));
    });
    expect(readme.join()).toMatch(/C-08 README.md/);
  });

  it("C-08 catches real-record figures that do not match live-parity-result.json (O-05)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "docs", "conformance.md");
      writeFileSync(p, readFileSync(p, "utf8").replace("| contactPoint | 50 of 50 |", "| contactPoint | 49 of 50 |"));
    });
    expect(out.join()).toMatch(/C-08 docs\/conformance.md.*live-parity-result/);
  });
});

describe("site build identifier", () => {
  it("C-09 catches a build id that ignores the page template", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "tools", "build-site.mjs");
      writeFileSync(p, readFileSync(p, "utf8").replace(', template: TEMPLATE_FILES.map(read)', ""));
    });
    expect(out.join()).toMatch(/C-09/);
    const css = brokenCopy((d) => {
      const p = join(d, "tools", "build-site.mjs");
      writeFileSync(p, readFileSync(p, "utf8").replace('"tools/site/site.css", ', ""));
    });
    expect(css.join()).toMatch(/C-09 .*site\.css/);
  });
});

describe("required status checks", () => {
  it("C-10 catches a CI job renamed away from the required check name", () => {
    const out = brokenCopy((d) => {
      const p = join(d, ".github", "workflows", "ci.yml");
      writeFileSync(p, readFileSync(p, "utf8").replace("  build-and-test:\n", "  verify:\n"));
    });
    expect(out.join()).toMatch(/C-10/);
  });
});

describe("dependency audit gate", () => {
  it("C-11 catches CI without the npm audit gate", () => {
    const out = brokenCopy((d) => {
      const p = join(d, ".github", "workflows", "ci.yml");
      writeFileSync(p, readFileSync(p, "utf8").replace("npm audit --audit-level=low", "echo skipped"));
    });
    expect(out.join()).toMatch(/C-11/);
  });

  it("C-15 catches CI that does not lint the Python tools (D-023)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, ".github", "workflows", "ci.yml");
      writeFileSync(p, readFileSync(p, "utf8").replace("ruff check .", "echo skipped"));
    });
    expect(out.join()).toMatch(/C-15/);
  });
});

describe("pinned actions", () => {
  it("C-14 catches a workflow action referenced by tag instead of commit SHA (D-022)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, ".github", "workflows", "ci.yml");
      writeFileSync(p, readFileSync(p, "utf8").replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v7"));
    });
    expect(out.join()).toMatch(/C-14 .github\/workflows\/ci.yml:\d+: actions\/checkout@v7/);
  });
});

describe("standards register", () => {
  it("every entry has a provenance label, a check date and an https link", () => {
    for (const s of standards.standards) {
      expect(["V", "S", "K", "U"]).toContain(s.provenance);
      expect(s.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.link).toMatch(/^https:\/\//);
      expect(s.evidence.length).toBeGreaterThan(10);
    }
  });
});

describe("estate and vocabulary checks", () => {
  it("C-12 catches a hand-edited vocabulary and a claimed review", () => {
    expect(brokenCopy((d) => { const p = join(d, "src", "data", "vocabulary.json"); writeFileSync(p, readFileSync(p, "utf8").replace("Data Catalog Vocabulary", "Data Catalogue Vocabulary")); }).join()).toMatch(/C-12 .*out of step/);
    expect(brokenCopy((d) => { const p = join(d, "src", "data", "vocabulary.json"); writeFileSync(p, readFileSync(p, "utf8").replace('"review_level": "unknown"', '"review_level": "H3"')); }).join()).toMatch(/C-12/);
  });
  it("C-13 catches a manifest that drifts from the server", () => {
    expect(brokenCopy((d) => { const p = join(d, "integrations", "ndl-mcp-domain.json"); const m = JSON.parse(readFileSync(p, "utf8")); m.tools.pop(); writeFileSync(p, JSON.stringify(m)); }).join()).toMatch(/C-13 integrations/);
    expect(brokenCopy((d) => { const p = join(d, "src", "data", "federation.json"); writeFileSync(p, readFileSync(p, "utf8").replace(/"vendoredFrom": "[^"]+"/, '"vendoredFrom": "somewhere"')); }).join()).toMatch(/C-13 .*vendoredFrom/);
  });
});

describe("independent prototype (ADR 0006, D-024)", () => {
  const team = ["Data", "Management", "Team"].join(" ");
  it("C-16 catches the owner's team named in published material", () => {
    const out = brokenCopy((d) => writeFileSync(join(d, "docs", "prd.md"), readFileSync(join(d, "docs", "prd.md"), "utf8") + `\nOwner: ${team}\n`));
    expect(out.join()).toMatch(/C-16 docs\/prd\.md: names the owner's team/);
  });
  it("C-16 catches a claim of official status outside the historic records", () => {
    const out = brokenCopy((d) => writeFileSync(join(d, "README.md"), readFileSync(join(d, "README.md"), "utf8") + "\nThis is official work.\n"));
    expect(out.join()).toMatch(/C-16 README\.md: claims official status/);
  });
  it("C-16 catches GOV.UK Frontend or a government publisher on the page", () => {
    const css = brokenCopy((d) => writeFileSync(join(d, "docs", "assets", "govuk-frontend.min.css"), "/* */"));
    expect(css.join()).toMatch(/C-16 docs\/assets\/govuk-frontend\.min\.css/);
    const pub = brokenCopy((d) => {
      const p = join(d, "docs", "index.html");
      writeFileSync(p, readFileSync(p, "utf8").replace('"creativeWorkStatus"', '"publisher":{"@type":"GovernmentOrganization"},"creativeWorkStatus"'));
    });
    expect(pub.join()).toMatch(/C-16 docs\/index\.html: uses GOV\.UK Frontend or names a government publisher/);
  });
  it("C-16 catches ADR 0002 no longer marked as superseded", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "docs", "adr", "0002-official-and-personal-repositories.md");
      writeFileSync(p, readFileSync(p, "utf8").replace(/; wording superseded by \[ADR 0006\]\([^)]*\)/, ""));
    });
    expect(out.join()).toMatch(/C-16 docs\/adr\/0002/);
  });
  it("C-17 catches the page or README without the independent-prototype statement", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "README.md");
      writeFileSync(p, readFileSync(p, "utf8").replace(/not endorsed by any government department/gi, "reviewed"));
    });
    expect(out.join()).toMatch(/C-17 README\.md/);
  });
  it("C-01 allows reserved example domains in the generated checker examples, and nowhere else on the page", () => {
    const reserved = ["data-team", "example.org"].join("@");
    const real = ["someone", "gov.uk"].join("@");
    const okHere = brokenCopy((d) => writeFileSync(join(d, "docs", "assets", "examples.js"), `window.X = "${reserved}";\n`));
    expect(okHere.join()).not.toMatch(/C-01 docs\/assets\/examples\.js/);
    const realHere = brokenCopy((d) => writeFileSync(join(d, "docs", "assets", "examples.js"), `window.X = "${real}";\n`));
    expect(realHere.join()).toMatch(/C-01 docs\/assets\/examples\.js/);
    const onPage = brokenCopy((d) => writeFileSync(join(d, "docs", "index.html"), readFileSync(join(d, "docs", "index.html"), "utf8") + reserved));
    expect(onPage.join()).toMatch(/C-01 docs\/index\.html/);
  });
  it("C-07 still catches an unquoted department claim on the page", () => {
    const out = brokenCopy((d) => writeFileSync(join(d, "docs", "index.html"), readFileSync(join(d, "docs", "index.html"), "utf8") + "<p>Written as a DSIT officer.</p>"));
    expect(out.join()).toMatch(/C-07 docs\/index\.html/);
  });
});

describe("page structure (D-025)", () => {
  it("C-18 catches a duplicate id and a reference to a missing id", () => {
    const dup = brokenCopy((d) => {
      const p = join(d, "docs", "index.html");
      writeFileSync(p, readFileSync(p, "utf8").replace('id="checker-form"', 'id="checker"'));
    });
    expect(dup.join()).toMatch(/C-18 docs\/index\.html: id "checker" is used more than once/);
    const dangling = brokenCopy((d) => {
      const p = join(d, "docs", "index.html");
      writeFileSync(p, readFileSync(p, "utf8").replace('aria-controls="p-live"', 'aria-controls="p-nowhere"'));
    });
    expect(dangling.join()).toMatch(/C-18 .*#p-nowhere/);
  });
  it("C-19 catches code blocks that inherit the light inline-code background (D-026)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "tools", "site", "site.css");
      writeFileSync(p, readFileSync(p, "utf8").replace(/^pre code \{[^}]*\}\n/m, ""));
    });
    expect(out.join()).toMatch(/C-19 tools\/site\/site\.css/);
  });

  it("C-20 catches a narrow-screen override placed before its base rule (D-027)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "tools", "site", "site.css");
      const css = readFileSync(p, "utf8");
      const mq = css.match(/^@media \(max-width: 960px\) \{ \.layout.*$/m)![0];
      writeFileSync(p, mq + "\n" + css.replace(mq, ""));
    });
    expect(out.join()).toMatch(/C-20 .*"\.drawer" in @media \(max-width: 960px\)/);
  });
  it("C-21 catches a bug report form that leaves out a tool (D-028)", () => {
    const out = brokenCopy((d) => {
      const p = join(d, ".github", "ISSUE_TEMPLATE", "bug_report.yml");
      writeFileSync(p, readFileSync(p, "utf8").replace(" domain_list,", ""));
    });
    expect(out.join()).toMatch(/C-21 .*domain_list/);
  });
  const breakFile = (rel: string, from: string | RegExp, to: string) => brokenCopy((d) => {
    const p = join(d, ...rel.split("/"));
    const before = readFileSync(p, "utf8");
    const after = before.replace(from, to);
    if (after === before) throw new Error(`test break did not apply to ${rel}`);
    writeFileSync(p, after);
  });

  it("C-22 catches a pill colour below AA contrast (D-033)", () => {
    expect(breakFile("tools/site/site.css", "--pill: #b4410a;", "--pill: #e8590c;").join()).toMatch(/C-22 .*light theme --on-pill on --pill is 3\.\d+:1/);
    expect(breakFile("tools/site/site.css", "--on-pill: #0d1120;", "--on-pill: #ffffff;").join()).toMatch(/C-22 .*dark theme --on-pill on --pill/);
  });

  it("C-23 catches a Last updated date that is not the latest release (D-030)", () => {
    expect(breakFile("docs/index.html", /Last updated<\/th><td>[^<(]+/, "Last updated</th><td>8 November 2026 ").join()).toMatch(/C-23/);
  });

  it("C-24 catches a map that shrinks on phones (D-031)", () => {
    expect(breakFile("tools/site/site.css", ".map { width: 100%; min-width: 720px;", ".map { width: 100%;").join()).toMatch(/C-24 .*\.map has no min-width/);
    expect(breakFile("docs/index.html", 'class="card scroll-x" role="region" aria-label="Estate map', 'class="card" role="region" aria-label="Estate map').join()).toMatch(/C-24 docs\/index\.html/);
  });

  it("C-25 catches a copy button with no room above the code (D-029)", () => {
    expect(breakFile("tools/site/site.css", "padding: 44px 18px 16px;", "padding: 16px 18px;").join()).toMatch(/C-25/);
  });

  it("C-26 catches tab bars that do not wrap (D-032)", () => {
    expect(breakFile("tools/site/site.css", "display: flex; flex-wrap: wrap; gap: 4px; border-bottom", "display: flex; gap: 4px; border-bottom").join()).toMatch(/C-26/);
  });

  it("C-27 catches a tie cut short in the worked example (D-034)", () => {
    expect(breakFile("docs/index.html", /(id="ex-describe"[\s\S]*?)<code>version<\/code>/, "$1version").join()).toMatch(/C-27 .*version/);
  });
  it("C-28 catches a chart label cut off at the chart edge (D-035)", () => {
    expect(breakFile("docs/index.html", /(<svg class="chart" viewBox="0 0 )\d+/, "$1560").join()).toMatch(/C-28 .*runs past the chart edge/);
  });
  it("C-22 catches a provenance tag that goes back to a translucent tint or a weak colour (D-036)", () => {
    expect(breakFile("tools/site/site.css", ".tag--V { background: var(--ok-soft); color: var(--ok-ink);", ".tag--V { background: color-mix(in srgb, var(--ok) 16%, transparent); color: var(--ok);").join()).toMatch(/C-22 .*translucent tint/);
    expect(breakFile("tools/site/site.css", "--ok-ink: #145c37;", "--ok-ink: #1b7f4b;").join()).toMatch(/C-22 .*light theme --ok-ink on --ok-soft/);
  });
  it("C-29 catches the repository's own content going back to Crown copyright or OGL (ADR 0007)", () => {
    expect(breakFile("LICENCE", "Copyright (c) 2026 cyberdudeuk", "Copyright (c) 2026 Crown Copyright (Government Digital Service)").join()).toMatch(/C-29 LICENCE: the copyright line/);
    expect(breakFile("docs/index.html", /Content: <a href="https:\/\/creativecommons[^<]*<\/a>\. © 2026 cyberdudeuk\. Third-party material keeps its own licence: the xGov MEM model is © Crown copyright under the <a href="[^"]*">Open Government Licence v3\.0<\/a>\./, 'Content: <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>. © Crown copyright 2026.').join()).toMatch(/C-29 docs\/index\.html footer: .*claims Crown copyright or OGL/);
    expect(breakFile("README.md", "© 2026 cyberdudeuk.", "© Crown copyright 2026.").join()).toMatch(/C-29 README\.md: "© Crown copyright 2026\." claims/);
  });
  it("C-29 reads every footer licence paragraph, not just the first (D-038)", () => {
    const stale = '<p>Code: <a href="x">MIT Licence</a>. Content: <a href="y">Open Government Licence v3.0</a>. © Crown copyright 2026</p>';
    expect(breakFile("docs/index.html", "</footer>", `${stale}</footer>`).join()).toMatch(/C-29/);
  });

  it("C-31 catches an ecosystem style that recolours logos inside nodes (D-039)", () => {
    expect(breakFile("tools/site/ecosystem.mjs", ".eco__node > rect {", ".eco__node rect {").join()).toMatch(/C-31/);
  });

  it("C-32 catches an API catalogue pin too old to call current (O-19)", () => {
    expect(breakFile("src/generated/api-catalogue.json", /"commitDate": "[^"]*"/, '"commitDate": "2020-01-01"').join()).toMatch(/C-32/);
    expect(breakFile("src/generated/api-catalogue.json", /"commitDate": "[^"]*"/, '"commitDate": "not a date"').join()).toMatch(/C-32/);
  });

  it("C-33 catches a tool with no job in the page's tool filter (D-040)", () => {
    expect(breakFile("tools/build-site.mjs", ' server_search: "connect",', "").join()).toMatch(/C-33 .*server_search/);
  });

  it("C-34 catches the hero-only button style used on a light surface (D-041)", () => {
    expect(breakFile("tools/site/assist.js", '"btn btn--outline", "Open Claude"', '"btn btn--line", "Open Claude"').join()).toMatch(/C-34 tools\/site\/assist.js/);
  });

  it("C-35 catches a tool input with no size limit (D-042)", () => {
    expect(breakFile("src/server.ts", "          .refine((r) => JSON.stringify(r).length <= MAX_RECORD_CHARS", "          .optional((r) => JSON.stringify(r).length <= MAX_RECORD_CHARS").join()).toMatch(/C-35 .*record input/);
    expect(breakFile("src/server.ts", 'query: z.string().trim().min(2).max(200).optional().describe("Words for a journey', 'query: z.string().trim().min(2).optional().describe("Words for a journey').join()).toMatch(/C-35 .*string input/);
  });

  it("C-36 catches the search ranking losing its question tests (D-043)", () => {
    expect(breakFile("test/ask-rank.test.ts", "#xch-tell-us-once", "#xch-something-else").join()).toMatch(/C-36/);
  });

  it("C-37 catches a catalogue compiled from one file, or a typed-in API count (D-044)", () => {
    expect(breakFile("src/generated/api-catalogue.json", '"data/catalogue-from-json-source.csv"', '"data/other.csv"').join()).toMatch(/C-37 .*compiled without/);
    expect(breakFile("tools/site/ecosystem.json", "co-cddo, {apiCount} APIs", "co-cddo, 231 APIs").join()).toMatch(/C-37 .*typed in/);
  });

  it("C-38 catches deliberate-break copies that ignore .gitignore (D-045)", () => {
    expect(breakFile("test/repo-checks.test.ts", "filter: (s) => !IGNORED.test", "filter: (s) => !/node_modules/.test").join()).toMatch(/C-38/);
  });

  it("C-39 catches a stale or hand-edited exchanges feed, or one without its caution", () => {
    expect(breakFile("docs/exchanges.json", '"id": "ukef-hmrc"', '"id": "ukef-hmrc-copy"').join()).toMatch(/C-39 .*differ from src/);
    expect(breakFile("docs/exchanges.json", "not evidence that the exchange uses it", "evidence").join()).toMatch(/C-39 .*caution/);
    expect(breakFile("docs/index.html", 'id="xch-set-up-a-company"', 'id="xch-gone"').join()).toMatch(/C-39 .*anchor/);
    expect(breakFile("docs/exchanges.json", '"providerId": "companies-house",', "").join()).toMatch(/C-39 .*no providerId/);
  });

  it("C-40 catches an API query that is not scoped to a party to the exchange (D-046)", () => {
    expect(breakFile("src/data/exchanges.json", '"query": "benefit",\n     "provider": "department-for-work-and-pensions"', '"query": "water"').join()).toMatch(/C-40 .*names no provider/);
    expect(breakFile("src/data/exchanges.json", '"query": "land",\n     "provider": "hm-land-registry"', '"query": "land",\n     "provider": "nhs-digital"').join()).toMatch(/C-40 .*not a party/);
  });

  it("C-41 catches a publiccode.yml that disagrees with package.json or CITATION.cff (D-047)", () => {
    expect(breakFile("publiccode.yml", "license: MIT AND CC-BY-4.0", "license: MIT AND OGL-UK-3.0").join()).toMatch(/C-41 .*differs from CITATION/);
    expect(breakFile("publiccode.yml", "softwareVersion: 0.4.0", "softwareVersion: 0.3.0").join()).toMatch(/C-41 .*softwareVersion/);
    expect(breakFile("publiccode.yml", "contact form only)", "contact form only) someone@example.org").join()).toMatch(/C-41 .*email/);
  });

  it("C-43 catches a spotlight that could move without Play, or a label that escapes the strip (D-050)", () => {
    expect(breakFile("tools/site/site.js", "    $(\".sp-ctl\", sp).hidden = false;", "    window.setInterval(function () { go(cur + 1); }, 7000);\n    $(\".sp-ctl\", sp).hidden = false;").join()).toMatch(/C-43 .*timer outside rotate/);
    expect(breakFile("tools/site/site.js", "if (reduced) play.hidden = true; else ", "").join()).toMatch(/C-43 .*reduced motion/);
    expect(breakFile("tools/site/site.css", ".sp-slide { position: relative; ", ".sp-slide { ").join()).toMatch(/C-43 .*position: relative/);
  });

  it("C-44 catches what widened the page at 320 px (D-051)", () => {
    expect(breakFile("tools/site/site.css", ".card, .note, .lead, td { overflow-wrap: anywhere; }", "").join()).toMatch(/C-44 .*overflow-wrap/);
    expect(breakFile("tools/visual_inspect.py", ", (320, \"light\")]", "]").join()).toMatch(/C-44 .*320 px/);
  });

  it("C-47 catches a manifest or lockfile a merge left broken (D-054)", () => {
    // The exact damage found on Dependabot PR #43: both sides of a conflict kept, no comma between them
    const dup = '"typescript-eslint": "8.72.2",\n    "vitest": "5.1.1"\n    "typescript-eslint": "8.73.0",\n    "vitest": "5.1.2"';
    expect(breakFile("package.json", /"typescript-eslint": "[^"]+",\s*"vitest": "[^"]+"/, dup).join()).toMatch(/C-47 package\.json: not valid JSON/);
    // Same, but with the comma: JSON.parse accepts it and quietly keeps the second version
    expect(breakFile("package.json", /"typescript-eslint": "[^"]+",\s*"vitest": "[^"]+"/, dup.replace('"5.1.1"\n', '"5.1.1",\n')).join()).toMatch(/C-47 package\.json: vitest is listed twice in devDependencies/);
    expect(breakFile("package.json", '"vitest": "5.1.2"', '"vitest": "5.1.3"').join()).toMatch(/C-47 package-lock\.json: devDependencies vitest is 5\.1\.2 but package\.json says 5\.1\.3/);
    expect(breakFile("package-lock.json", '"lockfileVersion": 3,', '<<<<<<< HEAD\n  "lockfileVersion": 3,\n=======\n  "lockfileVersion": 3,\n>>>>>>> main').join()).toMatch(/C-47 package-lock\.json: merge conflict markers/);
  });

  it("C-49 catches the old address of a project that moved (D-058)", () => {
    expect(breakFile("tools/site/ecosystem.json", "https://gds-dtx.github.io/dcat-ap-uk/", "https://cyberdudeuk.github.io/dcat-ap-uk/").join()).toMatch(/C-49 tools\/site\/ecosystem\.json/);
  });

  it("C-48 catches a prose table that would crush on a phone (D-055)", () => {
    expect(breakFile("docs/index.html", '<table class="table--stack"><caption>Defect register', "<table><caption>Defect register").join()).toMatch(/C-48 docs\/index\.html: table "Defect register" lacks table--stack/);
    expect(breakFile("docs/index.html", /<td data-label="Status">/, "<td>").join()).toMatch(/C-48 docs\/index\.html: 1 cell\(s\) in "Defect register" have no data-label/);
    expect(breakFile("docs/ecosystem.html", /<td data-label="Kind">/, "<td>").join()).toMatch(/C-48 docs\/ecosystem\.html: 1 cell\(s\) in "The components"/);
    expect(breakFile("docs/assets/site.css", "@media (max-width: 600px) {\n  .table--stack thead", "@media (max-width: 1px) {\n  .table--stack thead").join()).toMatch(/C-48 docs\/assets\/site\.css: the stacking rule/);
    expect(breakFile("docs/ecosystem.html", "@media (max-width: 600px) {\n  .table--stack thead", "@media print {\n  .table--stack thead").join()).toMatch(/C-48 docs\/ecosystem\.html: the stacking rule/);
  });

  it("C-46 catches a page that reads today's date (D-053)", () => {
    expect(breakFile("tools/site/guide-sections.mjs", "(pinned ${esc(apiSources.catalogue.commitDate)}; refreshed monthly)", "(${Math.floor((Date.now() - 0) / 86400000)} days; refreshed monthly)").join()).toMatch(/C-46 tools\/site\/guide-sections/);
  });

  it("C-45 catches a plural made by adding s (D-052)", () => {
    expect(breakFile("tools/site/spotlight.mjs", "kinds.map((k) => [`k-${k}`, PLURALS[k]])", "kinds.map((k) => [`k-${k}`, `${KINDS[k]}s`])").join()).toMatch(/C-45 spotlight/);
    expect(breakFile("docs/index.html", ">Case studies</button>", ">Case studys</button>").join()).toMatch(/C-45 docs/);
  });

  it("C-30 catches a footer with no room for the Top button (D-037)", () => {
    expect(breakFile("tools/site/site.css", "footer { padding-bottom: 76px; }", "").join()).toMatch(/C-30/);
  });
});


describe("superseded decisions (D-049)", () => {
  it("C-42 catches a superseded ADR listed without its label", () => {
    const out = brokenCopy((d) => {
      const p = join(d, "docs", "index.html");
      writeFileSync(p, readFileSync(p, "utf8").replace(" (wording superseded by ADR 0006)", ""));
    });
    expect(out.join()).toMatch(/C-42 docs\/index\.html: ADR 0002-official-and-personal-repositories\.md is superseded/);
  });
});
