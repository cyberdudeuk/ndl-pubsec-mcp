# ADR 0008: describe the Blind Data pattern and how this server supports it

- Status: accepted (owner merged pull request #60, 16 December 2026)
- Date: 16 December 2026
- Decider: repository owner

## Context

`request_terms` (added in pull request #57) gives the shared terms for brokering a request for data: outcomes, legal gateways, purposes, graded answers and a disclosure budget. Together with the discovery tools, it is one part of a wider pattern, Blind Data: a trusted broker matching a stated need with data, disclosing answers in steps. Nothing in the repository named the pattern, so a reader arriving from a talk or a short film about it would find no explanation.

## Options

1. **No page.** Keeps the repository to its tools; readers must work out the link themselves.
2. **A page in `docs/` describing the pattern at the level of its public terms, and what this server does and does not do.** One file, listed under Documents, no new code.
3. **A section on the website.** More visible, but adds generated layout and checks for a concept that is still early.

## Decision

Option 2. The page restates terms already published in `src/data/request-terms.json` and lists the existing tools; it adds no new claims about any department's plans, no service design and no data.

## Consequences

- The page must stay in step with `request-terms.json`; if the outcomes or grades change, the page changes in the same pull request.
- ADR 0007 applies: this repository's own content is the owner's independent work under CC BY 4.0. If the wider Blind Data concept was developed in the course of the owner's employment, only the restated public terms belong here, and anything further about it would be Crown copyright under OGL and published elsewhere.
- If the pattern matures, option 3 can be revisited.
