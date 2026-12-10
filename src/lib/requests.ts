// Shared terms for brokering a request for public sector data: outcomes, legal gateways, answer grades and a
// first word screen for sensitive needs. Pure functions, no network; nothing here asks or decides anything.
import data from "../data/request-terms.json" with { type: "json" };

export const REQUEST_ABOUT = { about: data.about, provenance: data.provenance, asOf: data.asOf };
export const OUTCOMES = data.outcomes;
export const ANSWERS = data.answers;
export const DISCLOSURE_BUDGET = data.disclosureBudget;
export type Gateway = (typeof data.gateways)[number];
export const GATEWAYS: readonly Gateway[] = data.gateways;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// "stem*" matches any word starting with the stem; any other entry matches only as a whole word or phrase, or its plural in s.
const SCREEN = data.sensitiveWords.map((w) => ({
  word: w.replace(/\*$/, ""),
  re: new RegExp(w.endsWith("*") ? `\\b${escape(w.slice(0, -1))}\\p{L}*` : `\\b${escape(w)}s?\\b`, "iu")
}));

/** Gateways that can serve a purpose (P1 to P7); every gateway when no purpose is given. */
export function gatewaysFor(purpose?: string): Gateway[] {
  return GATEWAYS.filter((g) => !purpose || g.purposes.includes(purpose));
}

/** A first screen on words: which tier a stated need falls in, and the words that put it there. Not a decision. */
export function screenNeed(need: string): { tier: "open" | "sensitive"; matched: string[] } {
  const matched = SCREEN.filter((s) => s.re.test(need)).map((s) => s.word);
  return { tier: matched.length ? "sensitive" : "open", matched };
}
