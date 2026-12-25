---
title: "Virtual Threads"
date: "2026-11-17T00:20:07+09:00"
---

# Virtual Threads

- Status: seed
- Added: 2026-11-17
- Source month: 2026-08

## Summary

A Virtual Thread is **a technology for making threads cheap**, not a technology for increasing the throughput of real resources such as DB connections or downstream APIs.

## Why It Matters

A traditional servlet thread pool unintentionally also acted as a concurrency ceiling. Introducing Virtual Threads can remove this implicit admission control, so the bottleneck moves to the next resource, such as the DB connection pool, an external API, or file descriptors.

With JEP 491 in JDK 24, the representative problem of carrier threads being pinned in `synchronized` blocks was greatly reduced, but after introducing Virtual Threads, **the problem of the application needing to explicitly bound bounded resources** becomes more important.

## Core Concepts

- Virtual Thread / carrier thread
- pinning and JEP 491
- explicit resource bounding
- connection pool / downstream rate limit
- `Semaphore`
- the collapse of the `ThreadLocal` reuse assumption
- `ScopedValue`
- the difference between backpressure and WebFlux

## Example

If there are 200 existing Tomcat worker threads, the number of blocking requests being processed concurrently is also roughly bounded within that range.

```text
platform threads 200
        ↓
DB pool 50
```

If Virtual Threads allow 10,000 requests to enter concurrently, thread creation cost may not be a problem, but the DB still has only 50 connections.

```text
virtual threads 10,000
        ↓
DB pool 50  ← the real bottleneck
```

What is needed is therefore not "we turned on Virtual Threads, so we're done," but explicit concurrency control in front of each bounded resource, such as the DB and APIs.

Also, if `ThreadLocal` was used to "cache expensive objects because threads live for a long time," with Virtual Threads a new thread may be created for each request, so the caching effect can disappear.

## Confusing Points

- At which layer is it most natural to place concurrency limits such as a `Semaphore`?
- What criteria decide whether to have both the connection pool's own queue and an application-level semaphore?
- Where is the practical line for distinguishing blocking MVC + Virtual Threads from WebFlux?

## Recall

Q. Do Virtual Threads increase DB throughput?  
A. No. They only lower the cost of blocking threads; the number of DB connections and the DB's own throughput remain the same.

Q. Where does the bottleneck go after applying Virtual Threads?  
A. It can move to real bounded resources such as the connection pool, rate-limited APIs, and file descriptors.

Q. Do Virtual Threads completely replace WebFlux?  
A. No. Models where backpressure matters, such as streaming/SSE/WebSocket, remain a strength of the reactive model.

## Related

- [Progressive Collapse](./progressive-collapse.md)
- Backpressure
- Connection Pool
- Load Shedding

## Sources

- InfoQ, *Virtual Threads after JDK 24: What Changed for Production Java*  
  <https://www.infoq.com/articles/virtual-threads-after-jdk24/>
