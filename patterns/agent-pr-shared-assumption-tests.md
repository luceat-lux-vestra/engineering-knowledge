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
- Review bots share the trap. Bots reading the same diff with the same context can ratify the same assumption; bot consensus is not independent evidence when inputs are identical.
- The fix is not "trust agents less" in general. It is allocating human review to invariant-hunting and letting tests do consistency checking.

## Recall

Q. An agent PR is green, well covered, and bot-approved. What is the highest-value human review question?
A. What assumption do the code and tests share, and what invariant outside the diff would falsify it? Check dependents, data lifetimes, hostile inputs, and protective side effects.

Q. A guard can be deleted and no test fails. Two possible conclusions?
A. Inconclusive: the guard is dead weight, or the test suite cannot falsify it. Repeating the experiment cannot distinguish them. Keep the guard unless independent evidence supports removal; if investigation establishes required protection, add a regression test.

## Related

- [Synthetic Scars for Agent Rules](synthetic-scars-agent-rules.md)
- [Agent Context Engineering](../concepts/agent-context-engineering.md)

## Sources

- kidkender, "My agent's PR passed every test. A human still found the bug.", DEV, Dec 2026. https://dev.to/kidkender/my-agents-pr-passed-every-test-a-human-still-found-the-bug-2jom — practitioner report, 9 agent PRs, 3 maintainer-caught bugs despite green CI.
