---
title: "State-Space Remediation"
date: "2026-11-17T00:20:18+09:00"
---

# State-Space Remediation

- Status: seed
- Added: 2026-11-17
- Source month: 2026-08

## Summary

Instead of accumulating recovery logic as a collection of per-failure `if/else` branches and runbooks, you can **model the current state, allowable states, and transition costs as a graph and search for a safe recovery path**.

## Why It Matters

As infrastructure topology grows more complex, adding a hard-coded remediation sequence for each failure makes it harder to handle intermediate states and compound failures.

Stripe has published an approach for MongoDB shard remediation that models infrastructure state as a graph/state machine and computes recovery plans with a search algorithm.

## Core Concepts

- state machine
- state graph
- valid / invalid state
- transition
- transition cost
- BFS / Dijkstra
- partial remediation
- planner + executor separation

## Example

The conventional approach:

```text
if primary_down:
    promote_replica()

if replica_lagging:
    rebuild_replica()

if primary_down && replica_lagging:
    ... add yet another exception
```

As the number of states grows, combinations explode.

The state-space approach:

```text
current state S0
   ↓ possible transitions
S1 ──cost 1──> S2
 │             │
 cost 5        cost 1
 │             │
 ↓             ↓
S3 ──────────> VALID
```

The recovery system does not choose "the runbook corresponding to this failure name," but computes a safe, low-cost path from the current state to a valid state.

Even if it cannot reach a fully healthy state, partial remediation—choosing a better intermediate state—can also be modeled.

## Confusing Points

- How do you limit state explosion in real operations?
- How do you define transition cost: by time, risk, or potential data loss?
- What safeguards exist when the planner receives an incorrect topology/state as input?
- Before which transitions should human approval be placed?

## Recall

Q. What is the fundamental weakness of the runbook approach?  
A. As failure combinations and intermediate states increase, hard-coded sequences explode.

Q. What does graph search aim to solve?  
A. Dynamically computing a recovery path from the current state to an allowable state.

Q. Why might Dijkstra come into play?  
A. Because not all remediation steps have the same risk/cost, a minimum-cost path may be needed rather than a minimum-step path.

## Related

- State Machine
- Automated Remediation
- Control Plane
- [Progressive Collapse](../concepts/progressive-collapse.md)

## Sources

- InfoQ, *Stripe Uses Graph Search and State Machines to Automate Database Remediation*  
  <https://www.infoq.com/news/2026/08/database-remediation-graph/>
