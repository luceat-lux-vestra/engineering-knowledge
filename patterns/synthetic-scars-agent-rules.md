---
title: "Synthetic Scars for Agent Rules"
date: "2026-12-26T13:00:00+09:00"
---

# Synthetic Scars for Agent Rules

- Status: seed
- Added: 2026-12-26

## Summary

Write agent rules as wound + trap + reflex + review, so the rule carries its reasoning and its expiry instead of becoming a blind hard-coded restriction.

## Why It Matters

Copied `AGENTS.md` / `CLAUDE.md` rules are verdicts without reasoning. A future agent (or human) cannot tell whether the current situation is the one the rule was written for, what exception is legitimate, or when the rule has become obsolete. The result is two failure modes at once: the rule is obeyed superficially where it does not apply (friction, refused useful work), and bypassed where it does apply because it looks arbitrary. A scar format keeps the incident that produced the rule attached to the rule, which is what makes contextual judgment possible. This is the same reason hard-coded restrictions age badly in code and configuration: the value survives, the reason does not — a form of [technical debt as learning debt](../concepts/technical-debt-as-learning-debt.md).

## Core Concepts

Each scar has four parts:

- **Wound** — what actually went wrong, concretely enough to recognize a repeat. Sanitized: the mechanism matters, not private names or data.
- **Trap** — the situation that looks safe or similar but is where the wound recurs. This is the trigger condition, stated as observable features, not vibes.
- **Reflex** — what to do instead, including the legitimate exception path. A reflex with no exception path is a hard-coded restriction wearing a scar costume.
- **Review / retirement** — when to re-check the scar: a date, a model/tool generation, or a condition (for example, the underlying workflow changed, or N successful runs without the trap occurring). Scars without retirement mechanics rot into the same copied-rules file they replaced.

Supporting fields worth recording when known: date added, model/tool generation at the time, and what evidence would falsify the scar (the trap occurred, reflex was skipped, nothing bad happened — repeatedly).

## Earn Retention by Ablation, Not Plausibility

A scar's review trigger says when to re-check; December 2026 skill-evaluation evidence says how. Treat each scar, rule, or skill as an intervention and measure it:

- **Blind with/without.** Run representative tasks with and without the rule/skill, judge outputs without knowing which condition produced them, and compare outcome, trajectory, and tool errors. Uber's reported skill evaluation (87% blind win rate, six times fewer tool errors for one data-warehouse skill, company-reported) is the shape, not a benchmark to copy.
- **Ablate the parts.** Remove sections of the instruction and re-run. Keep the load-bearing sentences; delete decoration. If removing the whole scar changes nothing on targeted tasks where its trap is expected to occur, with enough outcome evidence to detect the failure, the scar is either obsolete or its trap is not recognisable — both are retirement or rewrite signals, recorded as such. An A/B without targeted trap cases is inconclusive and must not retire a protective rule.
- **Re-measure on generation change.** A reflex written against an older model's weakness can become pure cost, or active harm, for a newer one. The review trigger fires the A/B; the A/B decides keep, narrow, or retire.
- **Falsification evidence, stated in advance.** Each scar already records what would falsify it. The A/B is where that evidence is collected deliberately instead of waiting for an incident to collect it.

## Situation Forms

- **Copied rule, unknown origin:** a rule inherited from a template or another repository. Convert by finding or reconstructing the wound; if none exists, the rule is a candidate for deletion, not preservation.
- **Real incident, fresh rule:** the wound is known; write the scar while the trap features are still remembered accurately.
- **Rule causing friction:** repeated false positives mean the trap is drawn too wide or the reflex lacks an exception path; narrow the trap before deleting the scar.
- **Rule never firing:** either the trap stopped occurring (retire), or agents are not recognizing it (trap features are not observable enough; rewrite).
- **Model/tool generation change:** scars written against an older model's weakness may be pure cost for a newer one; generation-tagged scars get re-tested, not assumed permanent.

## Identification Process

1. Collect candidate rules from current agent instruction files and recent incidents.
2. For each, ask: what wound produced this? If nobody knows, mark origin unknown.
3. State the trap as observable features of the situation (file types, operation kind, reversibility, scope), not as intent.
4. Write the reflex with its exception path and who can authorize the exception.
5. Add review trigger: date, generation, or condition, plus falsification evidence.
6. Trial in one repository, log firings, then keep / revise / retire each scar with evidence.

## Preconditions to Determine

- Is there a real wound, or is this speculative rule-writing? Speculative scars are hard-coding with better storytelling.
- Can the trap be recognized from observable features at decision time?
- Is the reflex cheaper than the wound, including false-positive cost?
- Does an exception path exist, and is it usable in practice (not "ask a human" for everything)?
- Where will firings be logged so retirement is evidence-based rather than memory-based?

## Cases

- **Bulk mailbox cleanup.** Wound: an agent marked a large batch of newsletter mail read because the category looked disposable; much of it was technical reading the owner wanted, and the batch had to be reverted. Trap: a category or label that mixes disposable mail with valued reading. Reflex: classify by sender and content value before bulk-marking; disposable categories only unless the owner gives explicit sender/category scope; report-first for reading material. Review: after several successful scoped batches, or when mailbox workflow changes.
- **Repository content changes.** Wound: an agent modified shared repository content before showing the exact change, forcing rework and eroding trust. Trap: a small, "obvious" edit under time pressure. Reflex: show exact files and diff first, wait for confirmation, then apply as one batch. Exception: none for shared content; local drafts are unrestricted. Review: if a reviewed-draft workflow makes the show-first step automatic.
- **Review-gate quota.** Wound: a final-review bot was invoked repeatedly on intermediate heads, burning quota and blocking merges. Trap: treating every push as needing the final gate, or copying a public-repository gate onto a private repository where it does not apply. Reflex: resolve other reviewers first, request the final review once on the final head, and check gate applicability per repository visibility. Review: when bot pricing, quota scope, or roster changes.
- **Bespoke quality restrictions.** Wound: hand-written lint-style restrictions accumulated until they encoded taste as failures and were rejected wholesale. Trap: a quality tool whose value is mostly custom hard-coded rules. Reflex: prefer standard maintained linters and factual checks; trial duplicate tools for a bounded period and keep the winner. Review: at each tooling trial decision point.

## Confusing Points

- A scar is not a postmortem. The wound is one or two sentences; the value is trap recognition and the reflex, not the full incident narrative.
- A scar is not a permission system. It guides judgment; it does not replace authorization, approval cards, or access control. Approval-token style shortcuts around scars are a security smell, not a feature.
- More scars is not better. Each scar costs [agent context](../concepts/agent-context-engineering.md) and false-positive risk. A short catalogue of real wounds beats a comprehensive rulebook.
- Retirement is not failure. A scar retired because the trap stopped occurring, or the model outgrew the weakness, is the system working.

## Recall

Q. What four parts does a scar carry, and why is the fourth not optional?
A. Wound, trap, reflex, review/retirement. Without retirement mechanics the catalogue rots into the same copied-rules file it replaced: rules outlive their reasons and become hard-coded restrictions.

Q. A rule keeps causing friction but the wound was real. Delete it?
A. Not first. Narrow the trap to observable features and give the reflex a usable exception path; delete only if firings show the trap no longer occurs or the reflex costs more than the wound.

Q. A scar has never fired and removing it in a blind A/B changes nothing. Keep it for safety?
A. Not on plausibility. Either the trap stopped occurring (retire, with the A/B as evidence) or the trap features are not recognisable at decision time (rewrite the trap). Keeping inert rules costs context and false-positive risk on every run.

## Related

- [Agent Context Engineering](../concepts/agent-context-engineering.md)
- [Technical Debt as Learning Debt](../concepts/technical-debt-as-learning-debt.md)

## Sources

- Randal L. Schwartz, "Don't Copy My CLAUDE.md — Install the Synthetic Scars Sourdough Starter Kit Instead", DEV, 2026-12-20. https://dev.to/gde/dont-copy-my-claudemd-install-the-synthetic-scars-sourdough-starter-kit-instead-4kdb ; kit repository: https://github.com/RandalSchwartz/synthetic-scars-skills (MIT).
- Comment critique on the same article: scars need retirement mechanics (date + model generation, trigger input, falsifiability) or the catalogue rots like the rules file it replaced.
- InfoQ, "How Uber Tests Whether Agent Skills Improve Results", 2026-12-09. https://www.infoq.com/news/2026/12/uber-agent-skills/ — blind with/without A/B and ablation as retention evidence; figures company-reported.
- 우아한테크, harness engineering account, 2026-12-31. https://techblog.woowahan.com/26177/ — Rules vs Skills distinction for always-on versus on-demand context cost.
