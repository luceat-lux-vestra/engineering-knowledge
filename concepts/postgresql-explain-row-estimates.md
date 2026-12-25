---
title: "Reading Row Estimates in PostgreSQL EXPLAIN"
date: "2026-12-13T19:47:37+09:00"
---

# Reading Row Estimates in PostgreSQL EXPLAIN

- Status: seed
- Added: 2026-12-13
- Source month: 2026-04

## Summary

Comparing the estimated output row count and the actual output row count of the same node in `EXPLAIN ANALYZE` shows whether the execution plan was built on wrong assumptions. **An estimate becoming accurate and a query becoming faster are separate things.**

## Why It Matters

If more rows than expected enter a join, a plan chosen on the assumption of a small volume can be expensive on the actual data. Rather than fixing a slow upper node first, it is better to descend toward the children and find the condition where the large error first arises. Even if this query is slow, whether it is the bottleneck for actual user requests should be checked separately from the perspective of [End-to-End Latency Optimization](../patterns/end-to-end-latency-optimization.md).

## Core Concepts

- `rows` is the planner's estimated **output row count of the node**. It is not the total number of rows scanned.
- `actual rows` is the average output row count per execution of the node. When comparing it with the same node's `rows`, look at both on a per-execution basis; to gauge the total output volume, multiply by `loops`, though if the displayed average row count is rounded, this value is approximate.
- If an upper node stops reading early, as with `LIMIT`, the estimate and the actual value can differ. Do not immediately treat the difference as a statistics error.

## Example

Suppose `pending` is about 10.9% of all orders, but all of tenant 42's orders are `pending`. Treating the two conditions as independent, only about 109 of tenant 42's 1,000 orders would seem to match. In reality, all 1,000 match.

Run the entire SQL block below in a new connection to a test DB dedicated to the experiment (a session with no active transaction). Do not share the session with existing work. It uses only a temporary table and its statistics, and rolls back at the end. If the statistics name is omitted, the name is chosen automatically in the same temporary schema as the target table.

~~~sql
BEGIN;
CREATE TEMP TABLE ek_orders (tenant_id integer, status text);
INSERT INTO ek_orders
SELECT i % 100,
       CASE WHEN i % 100 = 42 OR (i / 100) % 10 = 0
            THEN 'pending' ELSE 'paid' END
FROM generate_series(0, 99999) AS g(i);
ALTER TABLE ek_orders ALTER COLUMN tenant_id SET STATISTICS 1000;
ALTER TABLE ek_orders ALTER COLUMN status SET STATISTICS 1000;
ANALYZE ek_orders;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT tenant_id, status FROM ek_orders
WHERE tenant_id = 42 AND status = 'pending';

CREATE STATISTICS (mcv)
ON tenant_id, status FROM ek_orders;
ANALYZE ek_orders;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT tenant_id, status FROM ek_orders
WHERE tenant_id = 42 AND status = 'pending';
ROLLBACK;
~~~

Reproduction results on PostgreSQL 19.0 (PGlite 0.6.3):

| Condition | Execution node | Estimated rows | Actual rows | Rows removed by filter | Local buffer hits |
| --- | --- | ---: | ---: | ---: | ---: |
| Per-column statistics | Seq Scan | 109 | 1,000 | 99,000 | 541 |
| After adding multivariate frequency statistics | Seq Scan | 1,000 | 1,000 | 99,000 | 541 |

Both have `loops=1`. Since `ANALYZE` was run from the start, this is not a case where stale statistics are the problem. `mcv` records frequently occurring **combinations of values**, reflecting this tenant's skew. The execution method and the data read are unchanged, so this result does not support concluding that it got faster.

In AppSignal's feed example as well, the difference between `Sort`'s 300 rows and 1,500 rows already appears in the `Hash Join` directly below it. This does not mean applying the prescription above as-is to that example. It is an example of distinguishing an error inherited by an upper node from an error that first arises at that node.

## Confusing Points

- **When should statistics be adjusted?** If even a single condition is off, first check whether the distribution has changed and whether the statistics are up to date. If single conditions are accurate but estimates are badly wrong only when combining conditions on the same table, consider multivariate statistics. These statistics are not used directly for selectivity estimation of joins between tables.
- **When should an index be considered?** When the row count estimate is accurate but the number of rows actually read and discarded, or buffer accesses, is large and query cost is a problem. Do not judge it insufficient based solely on the name `Seq Scan`.
- **How should it be verified?** Compare estimated and actual row counts, node types, and buffers again with the same query and a similar data distribution. `EXPLAIN ANALYZE` actually executes, so do not carelessly run write queries or heavy queries in production.

## Recall

Q. The estimate became accurate, from 109 rows to 1,000 rows, so why is it still a sequential scan?

A. Statistics change how the planner sees the data distribution. They do not automatically change the path for reading the table or the actual read cost.

## Related

- [End-to-End Latency Optimization](../patterns/end-to-end-latency-optimization.md)

## Sources

- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/19/using-explain.html)
- [PostgreSQL: CREATE STATISTICS](https://www.postgresql.org/docs/19/sql-createstatistics.html)
- [AppSignal: Debugging Slow Ecto Queries with AppSignal](https://blog.appsignal.com/2026/04/02/debugging-slow-ecto-queries-with-appsignal.html)
