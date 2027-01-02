---
title: "Durable Workflow"
date: "2026-11-17T00:20:21+09:00"
tags:
  - reliability
---

# Durable Workflow

- Status: learning
- Added: 2026-11-17
- Source month: 2026-07~09

## Summary

Durable Workflow is an execution model that **persists the progress state itself** of work spanning multiple steps, so that the logical execution can continue even if a process, worker, or pod dies.

## Why It Matters

Work that cannot be completed in a single DB transaction usually forces you to implement the following problems yourself:

- How far did it succeed?
- Can only the failed step be re-executed?
- Can execution resume after waiting 3 hours or 3 days?
- If a worker dies after an external API has already succeeded, how do you prevent duplicates?
- How do you restore a workflow instance after a deploy or restart?

Systems such as Temporal and DBOS address this problem at the framework/runtime level.

## Core Concepts

- workflow / step / activity
- durable execution
- checkpoint or event history
- replay
- deterministic orchestration
- idempotent external side effect
- durable timer / signal
- workflow state vs batch checkpoint

## Example

Order processing:

```text
approve payment
  ↓
reserve inventory
  ↓
request shipping
  ↓
wait for shipping-completion event
  ↓
grant points
```

In ordinary code, if the server dies immediately after payment succeeds, you must manage yourself whether to "resume from inventory, or redo payment as well."

In Durable Workflow, the runtime remembers the completed steps and their results.

```text
payment    DONE
inventory  DONE
shipping   WAITING
```

Even when a new worker comes up, instead of unconditionally re-performing completed steps, it continues using the stored history/checkpoint.

Note, however, that an external payment gateway (PG) call itself does not automatically become exactly-once. External side effects still need separate protection, such as an idempotency key. [Idempotent Synchronization](../patterns/idempotent-synchronization.md) explains how retries and concurrency affect the write-side deduplication boundary.

## The Intuitive Difference Between Temporal / DBOS / Batch

```text
Temporal
- event history + deterministic replay
- long-running business process orchestration

DBOS
- Postgres-centric durable step/checkpoint
- lightweight durable execution with a reduced need for a separate orchestrator

Spring Batch / OxideBatch
- bounded dataset processing
- job/step/chunk checkpoint and restartability
```

The simplest distinction is as follows:

> If the **data to be processed is the protagonist, it is Batch**; if the **in-progress business state is the protagonist, it is Durable Workflow**.

## A Durable Runtime and a Fast Eval Runtime Can Be Separated

To obtain durability, a production runtime usually has to store each step's state, result, retry information, and so on; distribute tasks if needed; and restore execution after a crash or restart.

This machinery is valuable in production, but **in a local test/evaluation loop where you run things dozens to hundreds of times quickly, it can instead become a cost**.

Especially when result quality must be evaluated repeatedly, as in AI workflows, separating the workflow definition from the execution runtime, as shown below, lets the same logical flow be used in different execution environments:

```text
Workflow business logic
        │
        ├─ production
        │    └─ durable runtime
        │         persistence / retry / distribution / recovery
        │
        └─ local eval
             └─ lightweight runtime
                  fast reset / fast iteration
```

The key is not to remove durability, but to draw a boundary so that durability-related infrastructure concerns do not intrude excessively into the business workflow itself.

This perspective also connects to batch frameworks. Restart/checkpoint semantics should be preserved, but if the workload's core processing logic is excessively coupled to metadata persistence/runtime implementation, testing and building alternative runtimes can become difficult.

## Postgres Itself Can Be Used as a Durable Execution Substrate

Durable workflow does not necessarily require a separate orchestration service.

If Postgres is already a core operational dependency and the workload scale fits, the following primitives can be combined:

~~~text
workflow row
    ↓
SELECT ... FOR UPDATE SKIP LOCKED
    ↓
one worker claims it
    ↓
(execution_id, step_id) PK checkpoint
    ↓
lease / heartbeat
    ↓
expired lease → re-enqueue
~~~

The key is to push each distributed-systems invariant down into DB primitives as much as possible, rather than leaving it as an application convention.

- SKIP LOCKED: concurrent worker claim
- primary key / unique constraint: preventing duplicate checkpoints for the same step
- lease + sweeper: reclaiming executions from dead workers
- persisted wake_at: durable sleep / human approval

Note, however, that checkpoints not being duplicated and external side effects not being duplicated are separate matters. Payment gateway (PG) calls and external HTTP writes still need an idempotency contract.

Also, if there are many polling workers, connection pressure can arise, and if queue table churn is large, dead tuple/autovacuum problems can occur. If sub-millisecond dispatch is needed across thousands of workers, a separate durable engine may be more suitable.

## A Workflow Engine Must Also Separate Control Metadata from Bulk Data

Netflix Conductor's scaling case shows that even an engine implementing durable workflow itself eventually faces the general data-path separation problem.

When evaluating a large workflow, loading the entire task input/output into memory every time increases evaluation cost and heap pressure as workflow size grows.

Conductor's direction of evolution is roughly as follows:

~~~text
workflow metadata / blueprint
        ↓
lightweight evaluation

task state / large input-output
        ↓
independent storage

indexing / long-term history
        ↓
separated outside the execution critical path
~~~

In Netflix's public case, they reported changing the structure so workflow scale could grow from about 2,500 tasks to 30,000 tasks, and reducing p99 workflow evaluation latency by about 40%.

The point to generalize here is **not to treat orchestration control state and large user/task payloads as the same object on the same hot path**.

## Confusing Points

- Exactly how do Temporal's event replay and DBOS's step checkpoint differ in failure semantics?
- Are Durable Workflow and Saga in an inclusion relationship, or a usage-pattern relationship?
- If a batch framework also supports workflow orchestration, from what point does its responsibility become excessive?

## Recall

Q. What does Durable Workflow make durable?  
A. Not simply data, but "the progress state of business execution."

Q. How does it differ from an ordinary DB transaction?  
A. It handles cases that cannot be bound into a single ACID transaction across multiple systems, long durations, waiting, and retries.

Q. What is the biggest difference from OxideBatch?  
A. OxideBatch centers on restartability for bounded dataset processing, while Temporal/DBOS center on continuity of business process execution.

Q. Why can production durability and local evaluation conflict?  
A. Because persistence, distribution, and recovery machinery is needed for production stability, but adds execution cost and initialization complexity to an eval loop where repeated runs matter.

Q. What design direction mitigates this?  
A. Separating workflow business logic from the durable execution runtime, so the same logic can run on lightweight and durable runtimes respectively.

## Related

- Saga
- Idempotency
- Batch Restartability
- State Machine
- DBOS
- Temporal

## Sources

- InfoQ, *Runtime-Agnostic AI Workflows: a Pattern for Production Durability and Fast Eval Iteration*  
  https://www.infoq.com/articles/ai-workflow-pattern/
- DBOS Architecture  
  https://docs.dbos.dev/architecture
- Temporal Documentation  
  https://docs.temporal.io/
- InfoQ, *Implementing Durable Workflows on Postgres without an External Orchestrator*  
  https://www.infoq.com/articles/durable-workflows-postgres/
- InfoQ, *Netflix Reworks Conductor for 420 Million Monthly Workflow Executions and 10X Larger Workflows*  
  https://www.infoq.com/news/2026/09/netflix-conductor-4-workflow/
