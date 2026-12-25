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
- Recovery Semantics

## Sources

- InfoQ / QCon, *How to Find Resilience Bugs in Systems that Don't Exist*  
  <https://www.infoq.com/presentations/formal-methods-principles/>
