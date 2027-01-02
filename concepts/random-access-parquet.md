---
title: "Random Access Parquet"
date: "2026-11-17T00:20:10+09:00"
tags:
  - storage
---

# Random Access Parquet

- Status: seed
- Added: 2026-11-17
- Source month: 2026-08

## Summary

An approach that, without turning Parquet itself into something like an OLTP DB, **adds an external index to find the needed file/row location directly, enabling point lookup in a data lake**.

## Why It Matters

Parquet and distributed query engines are strong at bulk scans and analytics, but for a single-record lookup such as `user_id = 123`, the unnecessary planning, metadata traversal, and file scan costs are large.

If an online service or AI agent continually replicates the same data to a separate serving DB to read one or two records from the data lake, storage costs and synchronization complexity arise.

Spotify's Random Access Parquet (RAP) keeps the same Parquet data while using a separate index to find the exact file/row location and perform only a small ranged read. This is a concrete access-pattern trade-off related to [Workload-Specialized Storage](../patterns/workload-specialized-storage.md): optimize the required lookup without recreating a general-purpose serving database.

## Core Concepts

- Parquet
- data lake
- analytical scan vs point lookup
- external index
- file/row location
- ranged read
- storage/serving duplication
- secondary index

## Example

Existing approach:

```text
Data Lake (Parquet)
      ↓ ETL / sync
Serving DB
      ↓
GET user 123
```

RAP-style approach:

```text
key = user:123
      ↓
external index
      ↓
file X / row range Y
      ↓
small ranged read from Parquet
```

The key is not "making Parquet a DB optimized for random access," but **providing a separate access path for random access**.

## Confusing Points

- How are index updates kept consistent with Parquet/Iceberg snapshots?
- As lookup frequency rises, at what point does a serving DB become more economical after all?
- To what extent can this be extended to range queries or multi-key queries?

## Recall

Q. Is Parquet point lookup slow because storage is slow?  
A. Not necessarily. Query planning, metadata traversal, and file/row location lookup costs can account for a large part of it.

Q. What is the core idea of RAP?  
A. Provide an external index that maps a key to the exact Parquet file/row location.

Q. What can it reduce?  
A. It can partially reduce the need to replicate the same dataset to a separate operational DB for online serving.

## Related

- Parquet
- Apache Iceberg
- Secondary Index
- Data Lakehouse
- Serving Layer

## Sources

- Spotify Engineering, *Indexing the Data Lake for Online Point Queries*  
  https://engineering.atspotify.com/2026/7/indexing-the-data-lake-for-online-point-queries
- InfoQ, *Spotify Builds External Index to Enable Low Latency Point Queries on its Data Lake*  
  https://www.infoq.com/news/2026/08/spotify-data-lake-point-queries/
