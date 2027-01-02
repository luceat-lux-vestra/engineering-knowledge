---
title: "Agent PRs and Shared-Assumption Tests"
date: "2026-12-26T15:30:00+09:00"
---

# Agent PRs and Shared-Assumption Tests

- Status: seed
- Added: 2026-12-26

## Summary

Green CI on an agent-written PR proves code and tests agree; it does not prove either one matches the invariant that lives outside the diff.

## Why It Matters

When the same agent writes the change and its tests, both inherit the same assumptions. The test suite then verifies internal consistency, not correctness against the world: state that must survive forever, path syntax that is not literal, a side effect that was quietly load-bearing. Human reviewers catch these precisely because they hold context the diff does not contain. As agent PR volume grows, [verification becomes the bottleneck](../concepts/agent-context-engineering.md) and review effort should move from re-checking what tests already prove to hunting the assumptions code and tests share.

## Core Concepts

- **Shared assumption** — a belief encoded in both implementation and tests, so no test can falsify it. Examples: old files are disposable; paths are boring literal strings; burning a token is waste rather than rate limiting.
- **Invariant outside the diff** — the real contract often lives in dependents, data lifetime, protocol semantics, or abuse resistance, none of which appear in the changed lines.
- **Hostile inputs** — inputs chosen to break the assumption, not to exercise the happy path: metacharacters, boundary lifetimes, replay, concurrency, partial failure.
- **Guard-breaking** — deliberately disabling a protective check to confirm a test actually fails; a guard no test can break is unproven — either decoration or untested protection. This is the manual form of mutation testing.
- **Protective side effect** — behavior that looks like inefficiency or waste but enforces a limit, an audit trail, or a safety property. Removing it is a behavior change, not a cleanup.

## Independent Evidence: Author, Method, Oracle

Independence is not a count of reviewers or test cases. It has three separate axes, and a check can be independent on one axis while sharing the failure on another:

- **Author independence** — the checker is not the author: a different agent, a different human, or a tool that did not produce the change. A second pass by the same author mostly re-reads the same model of the problem.
- **Method independence** — the check works differently from the implementation: property-based or fuzz tests instead of example tests, a real database instead of mocks, a hostile input instead of the happy path. A different author using the same method can still miss the same class of bug.
- **Oracle independence** — what decides pass or fail comes from outside the author's model: a specification, acceptance criteria, a protocol contract, or a dependent's behavior. If the expected result was derived from the implementation, the test can only ratify it.

When the same AI writes the code and its tests from the same misunderstanding, green tests are one opinion stated twice. The suite proves the code matches the tests; neither proves the shared model matches the world.

That changes the human role. Humans are comparatively weak defect detectors over large diffs, but they are the ones who can own the requirements and acceptance criteria — the oracle. Spend human review on whether the right invariant is being checked, and let independent methods check it mechanically and early. See [Test the Seam](test-the-seam.md) for where independent evidence is most often missing, and [Verification Yield vs Accuracy](../concepts/verification-yield-vs-accuracy.md) for why correlated reviewers do not add up to independent evidence.

## The Verification Cluster: Traceability, Proof, and Pinned Checks

November sources converge on one operating picture: verification is a set of independent, mechanical checks arranged so the agent cannot grade its own work.

- **Traceability table.** Map every requirement to its acceptance criteria, scenarios, tests, and code, one row each, and review the table for missing links before trusting a green suite. In one reported case all tests passed while only 25 of 40 specified requirements were implemented — the suite tested what existed, and nothing tested for absence. Unverified items and skip reasons belong in the table, visible, not in a completion claim.
- **Mocks from real responses.** A mock built from the same guessed shape as the implementation cannot falsify it: in the same account, frontend and mock agreed on invented field names while the real API returned different ones, and the failure appeared only against a real server. Capture a real response first, then derive types, fixtures, and mocks from it, and re-check mocks against real responses when they change. Sanitize before committing: replace credentials, tokens, personal data, and confidential values with synthetic values that preserve field presence, types, and nesting — removing a field or nulling a typed value changes the fixture's shape, so types or mocks derived from it can disagree with the real API — because a captured response is production data until proven otherwise. But do not sanitize the contract itself away: if real field names are confidential, replacing them with invented names makes the fixture differ from the API contract, and types derived from it can reproduce the invented-field failure above, so keep the real field-name contract in an access-controlled check or fixture and publish only fixtures whose real field names are safe to disclose; a synthetic fixture with safe invented names can test logic, but it cannot verify the contract. This is [Test the Seam](test-the-seam.md) applied to fixtures.
- **Proof gate.** For a claimed fix, require a test whose expected assertion or behavior fails on the old code and passes on the new — an import or setup failure on the old code proves nothing about the claimed fix — and scan the diff for tampering: existing tests weakened, deleted, or skipped, or the failing function removed. A deterministic gate deciding from the commit — no model grading the model — moves this check before human review, where it is cheap.
- **Controls vocabulary.** Name each control by where it is enforced. A prompt instruction is a request; a gate is a checkpoint that passes or fails a change; a guardrail is a boundary enforced outside the model; policy is the written, ideally machine-readable rule; approval is a recorded human decision; an audit log is the evidence afterwards. Calling a prompt a guardrail hides the absence of enforcement — the same distinction the [tool authority surface](agent-tool-authority-surface.md) draws for approval.
- **Base-branch-pinned checks.** If a change can modify the check that judges it, the check is broken. Read review rules and gate configuration from the base branch the change merges into, not from the change itself — and pin the executable code too: check scripts, local actions, and gate binaries must come from the base branch or another trusted revision, with the proposed change treated only as input to them, since a base-branch configuration that invokes a script from the change lets the change edit that script so the gate passes while the configuration stays untouched. Pinning the gate's code is not enough on its own: tests and other code from the proposed change must run isolated from the gate — no shared writable storage or process privileges — so changed code cannot overwrite the gate, its files, or its verdict after checkout; the gate reads the isolated run's result, it does not share a writable world with it. Bind a review verdict to the exact commit it reviewed; a new head invalidates it.
- **Retry cap.** Bound the fix-and-verify loop: after a small number of failed attempts (three in the Claude Code team's reported practice), stop and call a human, with the failing check stating its reason. An uncapped loop teaches the agent to rerun, loosen, or route around the check.

## Route Review by Predicted Outcome Risk, Calibrate on Outcomes

December 2026 reports move the question from "how much review?" to "which changes get scarce human review, decided by what evidence?" The pattern: allocate review effort by predicted outcome risk, and calibrate that prediction on outcomes — reverts, incidents, and fix-forwards — not on comment volume, diff size alone, or reviewer agreement.

- **Routing, not uniform review.** In Anthropic's reported system, a policy engine plus risk classifiers route each PR to zero, one, or two human reviewers. The agent is tuned on outcomes rather than on the comments it generates: a comment count measures activity, while a revert measures a decision that was wrong. Reported reverts fell from 4.9 to 1.6 per 1,000 PRs. Read that figure with its caveats: it is vendor self-reported, absolute reverts rose as volume grew, and fix-forwards were excluded — so the rate can improve while total harm does not. Any local version of this metric must count fix-forwards and incidents alongside reverts, or it will optimize the measured slice.
- **One readiness verdict, many controls.** A second account (Kiro Crew, self-reported at roughly 1,000 PRs per week, no outcome figures published) compresses five control stages into a single readiness verdict. The transferable part is not the throughput claim; it is that "ready" is one explicit, checkable verdict over named controls — including that every expected check actually ran — rather than an impression formed from a green page. An un-runnable or skipped check is unmeasured, not passed.
- **Humans get different evidence, not the same diff.** A Korean QA account reports 83 of 88 reviewers missing a planted malicious change when everyone read the same diff the same way. Correlated reading is the review form of the shared-assumption trap: more readers of identical evidence do not add independent evidence. Give reviewers different evidence channels — behaviour, provenance, data lifetime, abuse cases — and reserve human approval for irreversible actions, where a wrong yes cannot be reverted cheaply.
- **Not reading the diff is a routing decision, not an abdication.** Merging without reading every line is defensible only when the routing policy, its calibration data, and its escape hatch are explicit and audited. Otherwise it is unmeasured risk acceptance wearing automation's clothes.

This is the allocation half of [Verification Yield vs Accuracy](../concepts/verification-yield-vs-accuracy.md): yield asks how many correct results survive verification; routing asks where the next unit of human attention buys the most avoided harm.

## The Oracle Is a Component: Calibrate the Judge and the Tests

The oracle — judge model, test suite, acceptance criteria — decides pass or fail, so it is itself a component that can be wrong, biased, or gamed, and it needs calibration like any other component.

- **Judge bias is measurable, so measure it.** LLM judges show position, verbosity, and self-preference biases. Calibrate against 20–50 human-labelled examples before trusting a judge in CI, validate on held-out labels, and inspect false passes separately from false rejections: a false pass ships the defect the gate existed to stop, so aggregate accuracy hides the expensive error.
- **Pin the judge.** Record and pin the judge model version; an unpinned judge silently changes the meaning of every historical score and can drift the gate without any diff to review. Re-calibrate when the judge, prompt, or rubric changes.
- **AI-written tests can lock in the bug.** When tests are generated from the implementation's behaviour, they ratify current behaviour — including the defect — as the expected result. That is oracle dependence in its purest form: the expected value came from the code, so the test cannot falsify it. (The December account making this point concedes intuition rather than measured evidence; treat it as a mechanism to check for, not a measured rate.)
- **Never let the agent edit the judging tests, fixtures, judges, or rubrics to pass its code, or weaken them in the same change that they judge.** Editing application code so a pre-existing, independently authored test passes is the legitimate fix-and-verify operation (the proof gate below depends on it); editing the oracle to match the code collapses it into the implementation. Changes to tests, fixtures, judges, and rubrics in the same PR as the code they judge need the base-branch-pinned treatment above: judged by the version on the base branch, with the change treated as input, not as the new standard.

## Situation Forms

- **Cleanup / pruning change:** deleting old state, files, or records. Trap: some "old" state is a forever-counter or tombstone whose absence changes trust decisions.
- **Pattern / glob / regex change:** matching logic over names or paths. Trap: metacharacters in real names turn literal intent into character classes or wildcards.
- **Auth / token / quota change:** Trap: consuming or invalidating a credential may be the attempt limit itself.
- **Refactor with green tests:** Trap: tests were updated alongside code, so the suite ratifies the new assumption instead of checking the old contract.
- **Agent PR with self-written tests:** Trap: coverage is high and assertions are real, but every assertion shares the author's model of the problem.

## Identification Process

1. State the invariant in one sentence, from outside the diff: what must remain true for dependents, data, or adversaries?
2. Grep dependents and callers of the changed behavior, including non-code dependents (data files, protocols, operators).
3. List assumptions shared by code and tests; for each, design one hostile input or lifetime case that would falsify it.
4. Break each guard on purpose once; confirm a test fails. If none fails, the result is inconclusive: add the missing test, and remove the guard only with independent evidence its protection is unnecessary.
5. Ask what the old behavior protects before removing any side effect; treat "waste" as a hypothesis, not a finding.
6. Read the whole review, including bot findings refuted earlier; shared-assumption bugs often surface as a dismissed comment.

## Preconditions to Determine

- Who wrote the tests relative to the code — same agent, same session, same assumptions?
- Where does the invariant live, and is it written down anywhere a reviewer can check?
- What data lifetimes exceed the test fixtures (forever-counters, tombstones, audit records)?
- Which inputs in production are hostile or merely weird, versus the boring inputs in tests?
- Does mutation testing or guard-breaking exist for this code, or is coverage the only signal?

## Cases

- **Pruning forever-counters.** A cleanup deleted old state files; some were permanent counters, and their absence made honest users look like tamperers. Tests shared the "old equals disposable" assumption. Maintainer caught it despite green CI.
- **Gitignore metacharacters.** Pattern escaping treated `app[1]` as a character class; tests used boring paths, so the escaping bug was invisible to the suite.
- **Ticket-burn as rate limit.** Auth code consumed a ticket on failure; removing the "waste" would have removed the attempt limit the burn was enforcing.
- Pattern across cases: 9 agent PRs merged, 3 maintainer-caught bugs, all green CI. The bugs were not in the diff logic; they were in the model of the world around the diff.

## Confusing Points

- Coverage is not falsification. A fully covered shared assumption is still untested where it matters.
- Mutation testing helps but is not sufficient: mutants perturb code, while shared-assumption bugs live in the specification both code and tests follow. Hostile-input and invariant review cover the other half.
- A green suite with no traceability table cannot distinguish "all requirements verified" from "all implemented behaviour verified." Absence needs its own check.
- Review bots share the trap. Bots reading the same diff with the same context can ratify the same assumption; bot consensus is not independent evidence when inputs are identical.
- A falling revert rate is not by itself proof review improved: check absolute reverts, fix-forwards, and incidents, and whether routing simply sent less work to humans.
- The fix is not "trust agents less" in general. It is allocating human review to invariant-hunting and letting tests do consistency checking.

## Recall

Q. An agent PR is green, well covered, and bot-approved. What is the highest-value human review question?
A. What assumption do the code and tests share, and what invariant outside the diff would falsify it? Check dependents, data lifetimes, hostile inputs, and protective side effects.

Q. A guard can be deleted and no test fails. Two possible conclusions?
A. Inconclusive: the guard is dead weight, or the test suite cannot falsify it. Repeating the experiment cannot distinguish them. Keep the guard unless independent evidence supports removal; if investigation establishes required protection, add a regression test.

Q. An agent reports a bug fixed and the suite is green. What mechanical proof should exist before a human reviews?
A. A test that fails on the old code and passes on the new, no weakened or deleted existing tests, checks read from the base branch rather than the change, and a bounded retry loop that escalates instead of rerunning until green.

Q. Review capacity is fixed and PR volume doubles. What should decide which PRs get human review, and what should the routing be calibrated on?
A. Predicted outcome risk per PR (zero/one/two humans by policy and risk classifiers), calibrated on outcomes — reverts plus fix-forwards and incidents — not comment volume or diff size. Reserve human approval for irreversible actions, and treat un-runnable checks as unmeasured, not passed.

Q. An LLM judge gates merges and its scores look stable. What makes it trustworthy?
A. Calibration against 20–50 human-labelled examples with held-out validation, false passes inspected separately, and the judge version pinned and re-calibrated on change. Stability alone can mean a stable bias.

## Related

- [Synthetic Scars for Agent Rules](synthetic-scars-agent-rules.md)
- [Agent Context Engineering](../concepts/agent-context-engineering.md)
- [Test the Seam: Values Across Persistence and API Boundaries](test-the-seam.md)
- [Verification Yield vs Accuracy](../concepts/verification-yield-vs-accuracy.md)
- [An Agent's Tool Registry Is an Authority Surface](agent-tool-authority-surface.md)
- [Decision Provenance: Seal the Manifest, Not the Explanation](decision-provenance-manifest.md)

## Sources

- kidkender, "My agent's PR passed every test. A human still found the bug.", DEV, Dec 2026. https://dev.to/kidkender/my-agents-pr-passed-every-test-a-human-still-found-the-bug-2jom — practitioner report, 9 agent PRs, 3 maintainer-caught bugs despite green CI.
- cheetah100, "The Epistemology of Quality", DEV, 2026-10-10. https://dev.to/cheetah100/the-epistemology-of-quality-4cmi — independent evidence by author, method, and oracle; human review as ownership of requirements and acceptance criteria.
- 꼼비, "AI에게 처음부터 끝까지 개발을 맡겼습니다" (I delegated development to AI end to end), 요즘IT, 2026-10-28. https://yozm.wishket.com/magazine/detail/4012/ — requirement traceability table (25 of 40 requirements implemented under a green suite), mocks derived from captured real responses. Practitioner account.
- Sarvar Nadaf, "AI agents open 17 million pull requests a month. I built a gate that rejects the ones that lie.", DEV, 2026-11-17. https://dev.to/aws-builders/ai-agents-open-17-million-pull-requests-a-month-i-built-a-gate-that-rejects-the-ones-that-lie-46n7 — deterministic proof gate: test fails on old code and passes on new, tamper scan for weakened tests.
- "How to Stop Prompt Injection in AI Agents: Enforced Guardrails, Not Prompts", DEV, 2026-11. https://dev.to/syedsaifuddin045/how-to-stop-prompt-injection-in-ai-agents-enforced-guardrails-not-prompts-3jid — controls vocabulary: rules compiled to a fixed vocabulary and enforced at a gateway outside the model, not by prompt.
- Addy Osmani, "How the Claude Code team thinks about verification", claude.dev, 2026-11-16. https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification/ — review rules read from the base branch, verdicts bound to a commit, three attempts then a human. Vendor account of its own team's practice, surfaced via a November 2026 Korean newsletter.
- InfoQ, Anthropic code review report, 2026-12-25/29. https://www.infoq.com/news/2026/12/ai-code-review/ — policy engine plus risk classifiers route PRs to 0/1/2 humans; agent tuned on outcomes, not comments; reverts 4.9 to 1.6 per 1,000. Vendor self-reported; absolute reverts rose; fix-forwards excluded.
- InfoQ, "Kiro Crew Keeps a Software Factory Stable at 1,000 PRs a Week", 2026-12-21. https://www.infoq.com/news/2026/12/kiro-crew-software-factory/ — five control stages, one readiness verdict; self-reported, no outcome figures.
- 요즘IT, "PR의 Diff를 읽지 않고 머지합니다" (Merging without reading the PR diff), 2026-12-03. https://yozm.wishket.com/magazine/detail/4051/ Practitioner account of diff-less merging as a routing decision.
- 요즘IT, 카카오페이 QA account, 2026-12-31. https://yozm.wishket.com/magazine/detail/4129/ — 83 of 88 reviewers missed a planted malicious change; un-runnable checks are unmeasured (미측정), not pass; reviewers need different evidence.
- InfoQ, "Your Evals Are Lying to You: Debugging LLM-as-Judge and RAG Evaluations Before Wrong Answers Ship", 2026-12-23. https://www.infoq.com/articles/your-evals-are-lying-to-you-debugging-llm-as-judge-and-rag/ — judge bias, calibrate on 20–50 human-labelled examples, false passes separately, pin judge version.
- DEV, "More Tests, Less Confidence: Unit Testing in the AI Age", 2026-12-10. https://dev.to/gramli/more-tests-less-confidence-unit-testing-in-the-ai-age-40gp — AI-written tests can lock in bugs when the oracle is derived from the implementation; comment thread concedes intuition, not measured evidence.
