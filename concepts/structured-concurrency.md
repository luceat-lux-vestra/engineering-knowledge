---
title: "Structured Concurrency"
date: "2026-11-18T06:42:01+09:00"
---

# Structured Concurrency

- Status: seed
- Added: 2026-11-18
- Source month: 2026-10

## Summary

Structured Concurrency is a concurrency model that groups multiple concurrent child tasks into **a unit of work with a single lifecycle**, structurally guaranteeing the relationships among success, failure, cancellation, and termination.

## Why It Matters

Traditional Future/Executor-based code easily allows a child task, once started, to outlive its parent scope.

That can lead to the following problems.

- One child fails, but the rest keep running.
- The parent has already finished, but a background task remains.
- Failure propagation and cancellation policies are scattered throughout the code.
- It is unclear which lifetime each task belongs to.

Structured Concurrency brings these relationships inside a lexical scope.

## Core Concepts

- task scope
- parent / child lifetime
- failure propagation
- cancellation
- join policy
- virtual thread
- structured cleanup
- fail-fast

## Example

~~~text
request
 ├─ fetch user
 ├─ fetch order
 └─ fetch permission
~~~

If all three tasks are children completing a single request, the following invariants are natural.

~~~text
one fails
→ cancel the rest
→ parent fails

parent scope ends
→ no unfinished child remains
~~~

With the existing approach, this policy has to be implemented manually for each Future, and it is easy to miss something.

In Structured Concurrency, the task tree itself expresses ownership.

## Relationship to Virtual Threads

Virtual Threads make it cheap to run blocking tasks.

Structured Concurrency deals with **how to group, wait for, and cancel multiple such tasks, and how to propagate failure**. For the layer-by-layer mechanics, see [Cancellation Must Be Propagated, Layer by Layer](../patterns/cancellation-propagation.md).

The two are therefore not substitutes for each other.

~~~text
Virtual Thread
= cheap concurrency primitive

Structured Concurrency
= concurrency lifetime / failure structure
~~~

## Current State in Java

JEP 543 integrated Structured Concurrency into JDK 28 as a final API.

JDK 28 GA is scheduled for March 2027, so as of 2026-11, this does not mean it is a generally available feature that can be used immediately on a production baseline.

## Confusing Points

- Should the timeout policy live on the whole task tree or on individual children?
- Which Joiner policy is suitable for fan-out work that allows partial success?
- How should the boundary be drawn between structured concurrency and long-running background tasks outside the request scope?

## Recall

Q. What core problem does Structured Concurrency aim to solve?  
A. Making the lifetime and failure relationships of concurrent tasks explicit through a parent-child structure.

Q. Is it the same concept as Virtual Threads?  
A. No. Virtual Threads deal with execution cost; Structured Concurrency deals with task structure and lifecycle.

Q. Why avoid a situation where the parent scope has ended but a child is still alive?  
A. Ownership and cleanup become unclear, and failure/cancellation can leak.

## Related

- [Virtual Threads](./virtual-threads.md)
- ScopedValue
- [Cancellation Must Be Propagated, Layer by Layer](../patterns/cancellation-propagation.md)
- Fail-Fast
- Fan-Out / Fan-In

## Sources

- InfoQ, *JEP 543 Finalizes Structured Concurrency in JDK 28, Ending Seven Preview Rounds*  
  https://www.infoq.com/news/2026/10/jep-543-jdk-28/
