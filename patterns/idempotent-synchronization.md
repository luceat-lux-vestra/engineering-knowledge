---
title: "Idempotent Synchronization"
date: "2026-11-17T00:20:15+09:00"
tags:
  - reliability
---

# Idempotent Synchronization

- Status: learning
- Added: 2026-11-17
- Source month: 2026-08~11

## Summary

To synchronize two systems reliably, before choosing a technology you must first decide **who the authoritative owner is**, and whether the same write is safe when it arrives multiple times.

## Why It Matters

Synchronization in the form of "read from A and write to B" breaks easily in real operations because of retries, duplicates, bidirectional edits, partial failures, delays, and omissions.

In particular, if both systems are allowed to freely modify the same entity and conflicts are resolved with `last-write-wins`, conflict handling becomes the core system.

## Core Concepts

- authoritative owner / source of truth
- idempotent write
- stable business key
- change detection
- retryable queue
- drift detection
- dead-letter queue
- observability / audit

## Example

Suppose a customer address can be edited in both CRM and Billing.

A bad structure:

```text
CRM ──write──> Billing
CRM <──write── Billing
```

If both are owners, when they are modified at the same time the synchronization layer has to decide "which value is correct."

A simpler structure:

```text
CRM = customer profile owner
        ↓
 idempotent sync
        ↓
Billing = replica / consumer
```

Even if the same customer update is delivered three times, a stable identity such as `customer_id + version` should make the result the same as if it had been applied once.

For change detection, use the cheapest means available first where possible.

```text
change log / updated_at
        ↓
hash comparison
        ↓
full compare
```

## Check-Then-Act Is Not Concurrency Correctness

Even if the application checks for existence first, a race remains between concurrent consumers.

~~~text
worker A: exists(event_id)? false
worker B: exists(event_id)? false

worker A: insert
worker B: insert
~~~

It is therefore safer to divide the roles as follows:

~~~text
application pre-check
= an optimization that reduces unnecessary inserts

UNIQUE(event_id)
= correctness invariant
~~~

A duplicate insert colliding with a UNIQUE constraint can be handled as an expected duplicate path.

The key is to **place final authority for preventing duplicates in a concurrency-safe storage primitive**.

Redis SETNX or an application lock can also be used depending on the situation, but if the final business row is authoritatively stored in a relational DB, you should verify that the DB's UNIQUE/PK constraints and transaction boundary actually guarantee the invariant.

## Confusing Points

- When ownership is split by entity, how should cross-entity transactions be handled?
- When bidirectional synchronization is truly necessary, how far can a conflict resolution policy be generalized?
- Where is the boundary between business idempotency and transport-level deduplication?

## Recall

Q. What is the first question in synchronization?  
A. "Who is the authoritative owner of this data?"

Q. What is the basic property needed to make retries safe?  
A. Idempotency of the write operation.

Q. How do you find synchronization that is silently breaking?  
A. A separate detection path is needed, such as drift metrics, heartbeats, a DLQ, and audit/observability.

## Related

- Idempotency
- Eventual Consistency
- Outbox Pattern
- Ownership Boundary

## Sources

- DZone, *Designing a Reliable Data Synchronization Layer: Idempotency, Ownership, and Observability*  
  https://dzone.com/articles/data-sync-design
- DZone, *Idempotency Under Concurrency: Why Your Application Check Isn't the Last Line of Defense*  
  https://dzone.com/articles/idempotency-under-concurrency
