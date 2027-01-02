---
title: "Workload-Specialized Storage"
date: "2026-11-18T03:58:06+09:00"
tags:
  - storage
---

# Workload-Specialized Storage

- Status: seed
- Added: 2026-11-18
- Source month: 2026-09

## Summary

If business invariants and access patterns are sufficiently clear, **specialized storage that keeps only the functionality the actual workload needs** can be much simpler and faster than preserving all the guarantees of a general-purpose database.

## Why It Matters

A general-purpose managed database provides a broad set of features—replication, consistency, transactions, partitioning, failover, and so on—to support diverse workloads.

But if a particular serving workload does not actually need those guarantees, you keep paying unnecessary complexity for cost and latency.

Perplexity's CobbleDB case is an example of redesigning storage for the narrow workload of search serving.

## Core Concepts

- workload-specific storage
- access pattern
- batch read
- local NVMe
- async replication
- eventual consistency
- hedged read
- AZ affinity
- hot path / durable path separation

## Example

A search serving workload:

~~~text
1 query
→ about 100–120 page keys
→ batch-read multiple keys
→ relatively large payload per record
→ very high read QPS
~~~

If the key invariants here are:

- Reads overwhelmingly dominate.
- Slight replication lag is acceptable.
- Global transactions are not needed.
- A durable source exists separately.

then the hot serving layer can make different choices from a general-purpose DB.

~~~text
Durable storage
    ↓ batch export
S3 / batch handoff
    ↓
CobbleDB
  ├─ local NVMe
  ├─ RocksDB MultiGet
  ├─ async replica update
  ├─ AZ-affine routing
  └─ hedged read
~~~

In other words, the key point is not that "building your own DB makes it fast," but that **optimization was possible because the workload invariants were known precisely enough to discard unneeded guarantees**.

## Results in the Public Case

In the production figures published by Perplexity, batch-read latency decreased substantially compared with DynamoDB.

- median: about 31.4ms → 5.6ms
- p99: about 123ms → 24.2ms

In exchange, however, they took on operational responsibilities directly, such as node lifecycle, backup verification, and partition rebalancing.

## Confusing Points

- At what point does the operational cost of in-house storage become smaller than the cost of a managed DB?
- How do you specify whether eventual consistency is acceptable as a business invariant?
- How do you prevent a specialized store from growing into a second general-purpose platform?

## Recall

Q. Was the reason for abandoning a general-purpose DB simply performance?  
A. No. It was because they were paying for guarantees and an operational model the workload did not require.

Q. What is the prerequisite for specialized storage design?  
A. You must know the access patterns and consistency/transaction invariants very precisely.

Q. What is the biggest cost?  
A. Taking on directly the operational responsibilities that a managed service handled on your behalf.

## Related

- Eventual Consistency
- Hedged Request
- Storage Tiering
- RocksDB
- Workload Characterization

## Sources

- InfoQ, *Home Made CobbleDB Replaces DynamoDB at Perplexity to Cut Query Latency 5x and Reduce Cloud Storage*  
  https://www.infoq.com/news/2026/09/cobbledb-perplexity/
