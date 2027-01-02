---
title: "Decision Provenance: Seal the Manifest, Not the Explanation"
date: "2027-01-02T19:57:00+09:00"
---

# Decision Provenance: Seal the Manifest, Not the Explanation

- Status: seed
- Added: 2027-01-02
- Source month: 2026-12

## Summary

For a material automated decision, record a sealed, content-addressed manifest of what actually decided it — inputs, model and prompt versions, policy and threshold, and structured reasons — instead of trusting the model's own explanation of why it decided.

## Why It Matters

When an automated system declines a customer, routes a change past human review, or grants an agent authority, the later question is not "what did the model say?" but "can we prove what inputs, versions, and rules produced this outcome, and would the same manifest produce the same decision?" An LLM's self-explanation is generated text: fluent, plausible, and not evidence about the computation that preceded it. Repeatability, correctness, and confidence are three different properties — a system can repeat the same wrong decision with high stated confidence — and only a recorded manifest lets anyone check which of the three a given decision actually had. This is the provenance counterpart to [Verification Yield vs Accuracy](../concepts/verification-yield-vs-accuracy.md): verification asks whether outcomes are right often enough; provenance asks whether this outcome can be reconstructed and audited.

## Core Concepts

- **Decision manifest** — a structured record created at decision time, per material transaction: an immutable, version-addressed snapshot of the inputs (retrievable for the retention period, under appropriate access controls — a hash or mutable reference alone supports integrity comparison, not reconstruction), model identity and version, prompt/template version, policy and threshold versions, tool calls and their results, the structured decision, and reason codes drawn from a fixed vocabulary.
- **Sealed / content-addressed** — the manifest is hashed and stored immutably, so later edits are detectable and the exact record can be referenced by its hash from logs, tickets, and audits. Sealing proves the record was not changed after the fact; it does not prove the decision was correct.
- **Repeatability ≠ correctness ≠ confidence** — same manifest, same decision (repeatability); decision matches the real-world requirement (correctness); stated or scored certainty (confidence). Conflating them lets a stable, confident, wrong system pass review.
- **Reason codes, not rationales** — reasons recorded as codes from a controlled vocabulary, chosen by the deciding system at decision time, can be counted, audited, and checked against policy. A free-text rationale generated afterwards can only be read.
- **Identity without exposure** — customer or record identifiers in the manifest can be HMAC'd or otherwise pseudonymised so the audit trail proves which record was decided without becoming a second copy of personal data.
- **Materiality threshold** — not every token needs a manifest. Seal decisions with external, financial, irreversible, or rights-affecting consequences; logging everything buries the material records and creates a data-protection problem of its own.

## Situation Forms

- **Declined customer:** a credit, eligibility, or access decision is challenged. Trap: the only record is a generated explanation that cites factors the system never evaluated.
- **Routed past review:** a change merges with zero human reviewers under a routing policy. Trap: nobody can later show which policy version, risk score, and threshold allowed it.
- **Agent authority grant:** a tool or skill is enabled, or an irreversible action approved (see [An Agent's Tool Registry Is an Authority Surface](agent-tool-authority-surface.md)). Trap: approval exists as a chat message, unbound to the exact action, inputs, and policy that were approved.
- **Model or prompt upgrade:** behaviour changes after a version bump. Trap: without per-decision version records, affected decisions cannot be enumerated, so impact analysis is guesswork.
- **Disputed outcome months later:** inputs have since changed in the source system. Trap: re-running today decides a different question; only the sealed manifest preserves the original one.

## Identification Process

1. Name the material decisions: which automated outcomes are external, financial, irreversible, or rights-affecting?
2. For each, list what determined it: inputs, model and prompt versions, policy/threshold versions, tool results. Anything not recorded at decision time will be reconstructed from memory later, which is to say invented.
3. Record the manifest in the deciding path, not as an after-the-fact log scrape, and seal it: hash, immutable store, reference by hash.
4. Use reason codes from a fixed vocabulary; keep free-text explanation, if any, clearly labelled as generated commentary, never as the record.
5. Pseudonymise identifiers (for example HMAC) and set retention with the same care as the underlying personal data.
6. Test reconstruction: pick a past decision, retrieve its manifest, and show that the recorded inputs and versions reproduce or explain the outcome. If the test needs the model's own narration, provenance is missing.

## Preconditions to Determine

- Which decisions are material enough to seal, and who owns that list?
- Are model, prompt, policy, and threshold versions actually pinned and recorded, or do they float behind a service name?
- Can inputs be referenced or hashed without copying personal data into the manifest?
- Is the store immutable in practice — append-only, access-controlled, retention-bound — or merely a table someone can update?
- Who may read manifests, and does that access itself get audited?

## Cases

- A December 2026 InfoQ article on dependable decisions proposes sealed decision manifests: a content-addressed record per material transaction, separating repeatability, correctness, and confidence instead of letting one stand for the others.
- A December 2026 practitioner account of proving why an AI declined a customer records inputs, model and prompt version, threshold, and reasons, with HMAC'd identifiers in an immutable store — and explicitly does not trust the LLM's self-explanation as the record.
- The routing case connects to [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md): a zero-human-review merge is a material decision whose manifest is the policy version, risk classification, checks that ran, and outcome calibration at the time.

## Confusing Points

- A sealed manifest proves the record is unchanged, not that the decision was right. Provenance enables audit; it does not replace verification.
- An explanation is not provenance. Generated rationales are output, subject to the same hallucination and bias as any other output.
- Logging everything is not sealing the material decisions. Volume without materiality, immutability, and version pinning produces a haystack, not an audit trail.
- Repeatability is the weakest of the three properties. A perfectly repeatable wrong decision is a liability with good record-keeping.

## Recall

Q. A customer asks why the system declined them, and the team pastes the model's generated explanation. What is missing?
A. Provenance. The explanation is generated text, not evidence. What is needed is the sealed manifest recorded at decision time: inputs, model and prompt versions, policy and threshold, structured reason codes — retrievable by hash from an immutable store.

Q. A decision system is highly repeatable and reports high confidence. Has it been shown correct?
A. No. Repeatability, correctness, and confidence are separate properties. Correctness needs outcome verification against the real requirement; the manifest only makes that audit possible per decision.

## Related

- [Verification Yield vs Accuracy](../concepts/verification-yield-vs-accuracy.md)
- [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md)
- [An Agent's Tool Registry Is an Authority Surface](agent-tool-authority-surface.md)

## Sources

- InfoQ, "Dependable Decisions" / sealed decision manifests, 2026-12-11/15. https://www.infoq.com/articles/dependable-ai-sealed-decision-manifests/ — repeatability ≠ correctness ≠ confidence; content-addressed manifest per material transaction.
- DEV, "Can you prove why your AI declined a customer?", 2026-12-19. https://dev.to/startupcafe/can-you-prove-why-your-ai-declined-a-customer-2p00 — record inputs, model and prompt version, threshold, and reasons; HMAC identifiers; immutable store; do not trust LLM self-explanation.
