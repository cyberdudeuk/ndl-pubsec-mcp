# Blind Data: brokered matching between data needs and data

Blind Data is a pattern for matching a stated need for public sector data with the data that could meet it, through a trusted broker, without either side seeing more than it is entitled to. This server supplies its shared terms and its discovery tools. It brokers nothing itself.

An independent prototype: not a government service, not endorsed by any government department, and not government policy.

## The idea in one paragraph

Someone needs data to answer a question that matters. Somewhere else, data that could answer it is held, sometimes sensitive. The two have never met, and often should not simply look each other up. A broker takes the request, with its purpose, legal basis and public benefit, and checks it against what data owners have said may be known about their data. The answer is given in steps, each earned by the one before: whether data exists, then checked statistics, then records in a secure setting. Every request ends in a recorded outcome, so unmet needs become evidence for what to publish next.

## How a request ends

| Outcome | Meaning |
|---|---|
| Match | A published dataset meets the need, and its stated terms allow the purpose given. |
| Near miss | A dataset covers part of the need, but falls short on topic, place, period, detail or terms. The shortfall is recorded for the publisher. |
| Gap | Nothing found meets the need. Recorded as evidence of demand. |
| Held | The need touches sensitive data and no lawful basis or accreditation has been shown yet. Nothing is disclosed until it is. |

## Answers in steps

| Grade | What it discloses |
|---|---|
| Exists or not | Whether data of this kind is held, and by whom; no contents. |
| Yes or no | One fact confirmed or not, without the records behind it. |
| Checked statistics | Counts and statistics checked for disclosure risk before release. |
| Records in a secure setting | Record-level data, used only inside an accredited secure setting, with outputs checked before they leave. |

A **disclosure budget** caps how many graded answers one requester can receive in a period, so many narrow questions cannot piece together a sensitive fact.

## What this server provides

| Tool | Part it plays |
|---|---|
| `request_terms` | The shared terms above, the legal gateways with links to legislation.gov.uk, the purposes P1 to P7, and a first word screen that places a stated need in the open or sensitive tier |
| `catalogue_search`, `dataset_describe` | Finding published datasets that might meet a need, from data.gov.uk |
| `metadata_validate` | Checking that a dataset is described well enough to be matched, against the UK Cross-Government Metadata Exchange Model |
| `exchange_search` | Exchanges already running between public bodies, as precedents for a request |
| `cda_search`, `council_gaps` | Candidate critical data assets, and the gaps where no record is published |

The terms are drafted with AI assistance from the cited legislation and have not been reviewed: use them as a starting vocabulary, not legal advice. The `request_terms` entry in the [data dictionary](data-dictionary.md#request_terms) gives the fields.

## What is not here

The broker itself, the matching logic, any data holder's records, accreditation, and any decision about a request. Those belong to the organisations that hold the data and the law that governs it.

## Tell me what you think

Use the [contact form](https://github.com/cyberdudeuk/ndl-pubsec-mcp/issues/new?template=contact.yml).
