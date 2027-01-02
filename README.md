# engineering-knowledge

[![GitHub Stars](https://img.shields.io/github/stars/luceat-lux-vestra/engineering-knowledge?style=flat&label=Stars)](https://www.star-history.com/?repos=luceat-lux-vestra%2Fengineering-knowledge&type=date)

A **personal knowledge repository for understanding and recalling** development and architecture knowledge.

Public knowledge site: [ek.ox0.uk](https://ek.ox0.uk/)

New notes are written in English for a global developer audience.

This repository is not a place to pile up article links or news summaries. It organizes concepts in the author's own words and accumulates related sources, so that the same topic can be reconstructed quickly when revisited later.

## Role

- `engineering-knowledge`: knowledge for understanding and remembering
- `research-to-action`: hypotheses and experiments worth verifying or applying
- `ox0`: writing worth publishing externally once empirical or applied results exist

The flow is as follows.

```text
mail / article / paper / incident
            ↓
engineering-knowledge
            ↓
"Is it actually worth verifying or applying?"
            ↓ yes
research-to-action
            ↓
experiment / implementation / evidence
            ↓
"Is there a result worth sharing externally?"
            ↓ yes
ox0
```

## Storage Principles

1. **Store by concept, not by technology name.**
   - Good examples: `progressive-collapse.md`, `idempotent-synchronization.md`
   - Examples to avoid: `infoq-2026-08-article.md`
2. Do not copy article summaries. Always leave a one-line `Summary`, an example in your own words (under `Cases`), and `Confusing Points`.
3. Even when a new source is found, if it covers the same concept, accumulate it in the existing document's `Sources`.
4. If there is no action yet, do not promote it to R2A.
5. Without actual experiment or application results, do not promote it to an ox0 writing topic.

## Knowledge Linking Policy

Documents in this repository are managed not as a bundle of independent notes, but as a **connected knowledge graph**.

1. When writing a new document or enriching an existing one, if there is a meaningful relationship with an existing document, link to it with an internal link inside the body context.
2. The canonical internal links owned by this repository use **relative-path Markdown links** that are readable in both GitHub and Quartz. Example: `[Virtual Threads](concepts/virtual-threads.md)`.
3. `## Related` is a supplementary navigation area. When listing an existing document title in Related, do not leave it as plain text; make it a real internal link.
4. A backlink is not created by duplicating a reverse link in the document on the other side. Quartz derives it from a real, meaningful link on one side.
5. Do not create forced links to increase graph density, and do not impose a "minimum of N links per document" rule. If there is no relationship, there may be no link.
6. Do not document a non-existent concept for the purpose of filling the graph, and do not arbitrarily link to a different document with a similar name.
7. CI uses the Markdown parser installed from Quartz's lockfile to validate the relative-path links (including reference-style links) in documents subject to publication, and the real document relationships in Related. File existence alone does not determine publishability, and code examples are not interpreted as links. This validates target paths; it does not guarantee that a heading anchor exists. A broken internal link must fail before merge.
8. Quartz's graph/backlinks are only a projection showing these Markdown relationships; the source of truth for a relationship is the document content.
9. The publication scope is README.md and the Markdown documents under concepts/, patterns/, and systems/. README.md is projected as the site index, so instead of linking from other documents to README.md, use an individual document or an anchor in the current document. Wiki links, raw HTML href/src, root-absolute or internal non-public paths, symlinks, and unexpected file types are not allowed. When introducing a new asset type, update the validation and projection contracts together.

## Document Status

- `seed`: initially organized. Understanding is still shallow or questions remain.
- `learning`: the concept is being reinforced through multiple sources.
- `stable`: when reread, it can be understood independently and core questions can be answered.

## Minimum Document Template

New notes are written in English for a global developer audience, using the following template. Not every heading needs extensive content in every note, but the full heading set is the standard structure; keep a heading brief rather than inventing material to fill it.

```markdown
---
title: "Topic"
date: "YYYY-MM-DDTHH:MM:SS+09:00"
---

# Topic

- Status: seed
- Added: YYYY-MM-DD

## Summary

One line only.

## Why It Matters

## Core Concepts

## Situation Forms

## Identification Process

## Preconditions to Determine

## Cases

## Confusing Points

## Recall

Q. ...?
A. ...

## Related

## Sources
```

## Promotion Rules

### → research-to-action

Promote only when one of the following holds.

- It can directly affect the design of a current project.
- A verifiable technical hypothesis has emerged.
- The potential for improvement in performance, stability, operating cost, or development productivity can actually be measured.
- There is a reason to reproduce an external case in our code or workload.

Simply being a "good concept" or "worth studying" is not a reason for promotion.

### → ox0

The following are required.

- At least one of: a directly conducted experiment, implementation, incident analysis, or operational experience
- Reproducible evidence or comparison material
- An original conclusion that goes beyond a simple news summary

## Initial knowledge set — 2026-08

- [Agent Context Engineering](concepts/agent-context-engineering.md)
- [Virtual Threads](concepts/virtual-threads.md)
- [Random Access Parquet](concepts/random-access-parquet.md)
- [Progressive Collapse](concepts/progressive-collapse.md)
- [Idempotent Synchronization](patterns/idempotent-synchronization.md)
- [State-Space Remediation](patterns/state-space-remediation.md)
- [Durable Workflow](systems/durable-workflow.md)


## Knowledge set — 2026-09

- [Telemetry Signal vs Volume](concepts/telemetry-signal-vs-volume.md)
- [Backlog Depth vs Age](concepts/backlog-depth-vs-age.md)
- [Progressive Delivery for Foundational Platforms](patterns/progressive-delivery-for-foundational-platforms.md)
- [Infrastructure State Boundaries](patterns/infrastructure-state-boundaries.md)
- [Workload-Specialized Storage](patterns/workload-specialized-storage.md)

Updated existing notes:

- [Durable Workflow](systems/durable-workflow.md) — Postgres durable execution and Netflix Conductor scaling
- [Agent Context Engineering](concepts/agent-context-engineering.md) — durable receipts and context compression


## Knowledge set — 2026-10

- [Structured Concurrency](concepts/structured-concurrency.md)
- [DPoP and Sender-Constrained Tokens](concepts/dpop-and-sender-constrained-tokens.md)
- [Reproducible Builds](concepts/reproducible-builds.md)
- [Formal Methods Thinking](concepts/formal-methods-thinking.md)
- [Object Storage as a Durable Log](patterns/object-storage-durable-log.md)
- [End-to-End Latency Optimization](patterns/end-to-end-latency-optimization.md)

Updated existing notes:

- [Backlog Depth vs Age](concepts/backlog-depth-vs-age.md) — zero lag vs recovery verdict
- [Agent Context Engineering](concepts/agent-context-engineering.md) — downstream verification bottlenecks

Promotion candidate, not yet created in R2A:

- Distributed batch with database-only coordination — Spring Batch brokerless partitioning as evidence for an OxideBatch experiment


## Knowledge set — 2026-11

- [Verification Yield vs Accuracy](concepts/verification-yield-vs-accuracy.md)
- [Deployment Convergence and Isolation](patterns/deployment-convergence-and-isolation.md)
- [Technical Debt as Learning Debt](concepts/technical-debt-as-learning-debt.md)

Updated existing notes:

- [Idempotent Synchronization](patterns/idempotent-synchronization.md) — check-then-act race and database-enforced uniqueness
- [Agent Context Engineering](concepts/agent-context-engineering.md) — repository hygiene and agent distraction
- [Backlog Depth vs Age](concepts/backlog-depth-vs-age.md) — user-visible queue latency and distributed tracing

Existing R2A owners enriched from November evidence:

- #35 — concurrent idempotency / database invariant
- #7 — agent distraction / context signal density
- #62 — verification accuracy vs yield / correlated reviewers
- #45 — MCP gateway production governance

## Knowledge set — 2027-01

- [Test the Seam: Values Across Persistence and API Boundaries](patterns/test-the-seam.md)
- [Cancellation Must Be Propagated, Layer by Layer](patterns/cancellation-propagation.md)
- [An Agent's Tool Registry Is an Authority Surface](patterns/agent-tool-authority-surface.md)
- [Why AI-Built Tools Get Abandoned](patterns/why-ai-tools-get-abandoned.md)
- [Rebuild Cutover Correctness: The Watermark Is the Product](patterns/rebuild-cutover-correctness.md)
- [Decision Provenance: Seal the Manifest, Not the Explanation](patterns/decision-provenance-manifest.md)

Updated existing notes:

- [Agent PRs and Shared-Assumption Tests](patterns/agent-pr-shared-assumption-tests.md) — independent evidence by author, method, and oracle; traceability table, proof gate, base-branch-pinned checks; outcome-calibrated review routing, oracle/judge calibration
- [Verification Yield vs Accuracy](concepts/verification-yield-vs-accuracy.md) — falsify, don't confirm; allocate verification by outcome risk
- [Formal Methods Thinking](concepts/formal-methods-thinking.md) — when to model-check before code exists
- [Structured Concurrency](concepts/structured-concurrency.md) — cancellation linked to the propagation pattern
- [Agent Context Engineering](concepts/agent-context-engineering.md) — decision quality as reliability, context lifecycle; skills earn their place by measured A/B
- [An Agent's Tool Registry Is an Authority Surface](patterns/agent-tool-authority-surface.md) — authority in settings and skills, deterministic gates at irreversible actions
- [Synthetic Scars for Agent Rules](patterns/synthetic-scars-agent-rules.md) — earn retention by ablation, not plausibility
- [Rebuild Cutover Correctness: The Watermark Is the Product](patterns/rebuild-cutover-correctness.md) — entity pin as cutover escape hatch
