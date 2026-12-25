---
title: "Object Storage as a Durable Log"
date: "2026-11-18T06:42:15+09:00"
---

# Object Storage as a Durable Log

- Status: seed
- Added: 2026-11-18
- Source month: 2026-10

## Summary

Not every event stream needs millisecond latency, and **if higher latency is acceptable, using object storage at the center of a durable log can provide cost, durability, and elasticity benefits.**

## Why It Matters

Kafka-like brokers operate dedicated clusters and local/durable log structures for low latency and high throughput.

But for the following workloads, a different trade-off is possible:

- Event delivery taking hundreds of milliseconds to a few seconds is acceptable.
- Storage durability is very important.
- The workload is bursty.
- You do not want to operate a broker fleet at all times.
- Object storage economics matter more.

Cloudflare K2 is a case of implementing a partitioned durable log on top of R2 object storage.

## Core Concepts

- durable log
- object storage
- partition
- append path
- serverless streaming
- latency / cost trade-off
- elasticity
- storage-compute separation

## Example

Kafka-like:

~~~text
producer
  ↓
broker memory / local disk
  ↓
replicated log
  ↓
consumer

Advantage: low latency
Cost: broker infrastructure
~~~

Object-storage log:

~~~text
producer
  ↓
durable append layer
  ↓
object storage
  ↓
consumer

Advantage: durability / cost / elastic storage
Cost: higher latency
~~~

In the public K2 case, p99 produce latency is described as being on the order of about 1 second.

In other words, "slower than Kafka" is not a failure, but **a design that trades the latency budget the workload allows for storage economics**.

## When It Does Not Fit

- When sub-millisecond or low-single-digit-ms latency is essential
- High-frequency request/reply coordination
- When consumers require extremely fast tailing
- When ordering semantics are difficult to handle in the object-storage layer

## Confusing Points

- How do you control object write granularity and small-object amplification?
- How are partition hot spots distributed?
- Are consumer offsets/checkpoints stored in a separate metadata plane?
- How close to exactly-once semantics can be provided?

## Recall

Q. What is the key condition for using object storage for a log?  
A. It should be a workload where durability, elasticity, and cost matter more than low latency.

Q. Does this mean replacing Kafka?  
A. No. It is a separate design point with a different latency/operations trade-off.

Q. What is the most important point shown by the K2 case?  
A. Streaming architecture, too, can choose a different storage substrate depending on the workload's latency budget.

## Related

- Kafka
- [Durable Workflow](../systems/durable-workflow.md)
- Event Streaming
- Storage Tiering
- Backlog Age

## Sources

- InfoQ, *Cloudflare K2 Builds Event Streams on R2 Object Storage, at a Second of Produce Latency*  
  <https://www.infoq.com/news/2026/10/cloudflare-k2-serverless-streams/>
