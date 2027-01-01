---
title: "Formal Methods Thinking"
date: "2026-11-18T06:42:12+09:00"
---

# Formal Methods Thinking

- Status: seed
- Added: 2026-11-18
- Source month: 2026-10

## Summary

The practical value of Formal Methods lies not in learning tools first, but in **the habit of making system properties and environment assumptions explicit and adversarially imagining the possible states and interleavings**.

## Why It Matters

Bugs in distributed and concurrent systems often arise less from happy-path implementation than from the following.

- message reorder
- retry
- crash between steps
- timeout after side effect
- duplicated delivery
- partial network partition
- stale read
- concurrent ownership change

Attacking the properties and state space at the design stage, rather than finding these cases after writing the code, can surface defects more cheaply.

## Core Concepts

- invariant / property
- environment assumption
- state space
- interleaving
- adversarial nondeterminism
- safety
- liveness
- model checking mindset

## Example

If the design is:

~~~text
1. DB write A
2. DB write B
3. event publish C
~~~

rather than reading it sequentially, attack it like this.

~~~text
A succeeds
→ process crash

C actually publishes successfully
→ response timeout
→ retry

B and C happen in reversed order

Two workers process the same aggregate at the same time
~~~

Treating it as "if the possible order is not fixed, the worst order can happen" is the sense of adversarial nondeterminism.

## Write the Property First

For example:

~~~text
Safety:
A payment is finally reflected only once per order.

Liveness:
If the failure is retryable, a terminal state is eventually reached.

Environment assumption:
PG callbacks can be duplicated and can arrive out of order.
~~~

Without these three lines, it is hard to judge what a "wrong state" is even when looking at the implementation.

## When to Model-Check Before Code Exists

Mental adversarial thinking is cheap, but it samples interleavings; a model checker enumerates them within the model's bounds. Model-checking a design before code exists pays when three conditions hold together:

- **The failure lives in interleavings, not in a single step** — concurrency plus retry plus crash: two actors, a lost response, a restart between steps. These are the cases example tests enumerate worst.
- **The state space can be kept small** — one protocol, a few actors, a bounded number of retries. If the model needs the whole system to say anything, it will explode before it answers.
- **A production failure is expensive** — double charge, double write, lost update, two owners. Cheap, easily reversed failures are usually cheaper to catch with tests and monitoring.

The deliverable is not a proof; it is the counterexample trace. A concrete sequence — actor A retries while actor B crashes after the side effect — is something a team can read, turn into a design change, and later turn into a regression test. A model that finds no counterexample within its bounds is evidence about those bounds, not a guarantee about the implementation.

The gate is cost: state explosion, modelling skill, and keeping the model in sync as the design changes. Time-box one small protocol and write the safety and liveness properties first. A run that completes exploration within its declared bounds without a counterexample is bounded evidence; a time-box that expires mid-exploration is inconclusive, not evidence — label it as such rather than treating silence as a pass. If the protocol cannot be isolated, stay with the questions below and with falsifying tests instead; see the falsification section of [Verification Yield vs Accuracy](./verification-yield-vs-accuracy.md) and [Agent PRs and Shared-Assumption Tests](../patterns/agent-pr-shared-assumption-tests.md) for why the checker must not share the author's assumptions.

## Usable Without Formal Tools

Even without immediately adopting TLA+, Alloy, or a model checker, the following questions alone help.

- What must always be true?
- What does the external system not guarantee?
- Between which two steps would a crash be dangerous?
- What if two actors do the same work at the same time?
- What if the response disappeared but the side effect succeeded?

## Confusing Points

- When should we go beyond a mental model to TLA+ / a model checker?
- How can we verify only the core invariants without making the state space too large?
- How should business invariants and implementation invariants be separated?

## Recall

Q. What is the starting point of Formal Methods thinking?  
A. Not the implementation code, but making explicit the properties to guarantee and the environment assumptions.

Q. What is adversarial nondeterminism?  
A. A way of thinking that assumes anything whose order is not guaranteed can happen in the most unfavorable order.

Q. Is there value even without using tools?  
A. Yes. The failure/interleaving questions themselves expose design defects early.

## Related

- State Machine
- Idempotency
- Distributed Systems
- [Progressive Collapse](./progressive-collapse.md)
- [Agent PRs and Shared-Assumption Tests](../patterns/agent-pr-shared-assumption-tests.md)
- [Verification Yield vs Accuracy](./verification-yield-vs-accuracy.md)
- Recovery Semantics

## Sources

- InfoQ / QCon, *How to Find Resilience Bugs in Systems that Don't Exist*  
  https://www.infoq.com/presentations/formal-methods-principles/
