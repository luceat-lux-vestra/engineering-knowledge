---
title: "Progressive Collapse"
date: "2026-11-17T00:20:13+09:00"
---

# Progressive Collapse

- Status: seed
- Added: 2026-11-17
- Source month: 2026-08

## Summary

A phenomenon in which **the failure of a single component, through connections and load transfer, brings down surrounding components one after another and expands into a failure of the whole system**.

## Why It Matters

"Each service is sufficiently stable on its own" and "the whole system withstands failure" are different problems.

In distributed systems, connection mechanisms such as timeouts, retries, shared dependencies, autoscaling, and connection pools can instead propagate failure to the surroundings.

## Core Concepts

- cascading failure
- blast radius
- failure isolation
- bulkhead
- bounded retry
- circuit breaker
- load shedding
- shared dependency
- system property vs component property

## Example

```text
Service A failure
     ↓
B's requests delayed
     ↓
client retries increase
     ↓
B/C connection pools exhausted
     ↓
timeouts increase
     ↓
more retries
     ↓
whole system collapse
```

More than the failure of A alone, the problem is the **amplification path through retries and shared resources**.

Resilience is therefore not solved simply by making A stronger.

```text
failure isolation
+ bounded retries
+ load shedding
+ bulkhead
+ dependency reduction
```

The failure propagation path must be cut, as above.

## Confusing Points

- Which should be applied first, circuit breaker or load shedding?
- How should a retry budget be designed at the whole-system level?
- How can the blast radius of a dependency that is hard to separate completely, such as a shared DB/queue, be reduced?

## Recall

Q. Why are component reliability and system resilience different?  
A. Even if each component is stable, if the connection structure amplifies failure, the whole system can collapse easily.

Q. Is retry always a resilience feature?  
A. No. Unbounded retries can create additional load during a failure and accelerate collapse.

Q. What is the core design goal?  
A. To limit the paths along which failure propagates to other areas, and the blast radius.

## Related

- Bulkhead
- Circuit Breaker
- Backpressure
- Load Shedding
- Retry Budget
- [State-Space Remediation](../patterns/state-space-remediation.md)

## Sources

- InfoQ, *Understanding Progressive Collapse: How To Avoid A Cascading Failure*  
  <https://www.infoq.com/presentations/progressive-collapse-system-resilience/>
