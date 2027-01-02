---
title: "Backlog Depth vs Age"
date: "2026-11-18T03:58:00+09:00"
tags:
  - observability
---

# Backlog Depth vs Age

- Status: learning
- Added: 2026-11-18
- Source month: 2026-09~11

## Summary

The backlog of a queue or streaming pipeline should be viewed separately in terms of **how many items are backed up (depth)** and **how old the oldest unprocessed data is (age)**.

## Why It Matters

Looking only at the "number of unprocessed records," as with Kafka consumer lag, can lead to misjudging the data freshness users actually experience.

The same backlog of 100,000 records may be a very short delay if the producer rate is a million per second, while even just 100 records can be data tens of minutes old or more in a system where one arrives per minute.

## Core Concepts

- backlog depth
- queue age
- Kafka offset lag
- time in queue
- freshness SLA
- checkpoint
- oldest unprocessed message

## Example

~~~text
Case A
lag = 100,000 records
producer = 1,000,000 msg/s

→ about 0.1 seconds' worth
~~~

~~~text
Case B
lag = 100 records
producer = 1 msg/min

→ about 100 minutes' worth
~~~

By record count alone, A looks far more serious, but actual freshness is worse in B.

From an operations perspective, then, look at both together.

~~~text
depth = number of unprocessed records
age   = time the oldest unprocessed record has waited
~~~

## The Hudi Case

A Hudi pipeline stores the successfully committed Kafka offset as a checkpoint.

Using this, you can compute:

~~~text
latest committed checkpoint
        ↓
seek to the next unread offset in the Kafka partition
        ↓
look up the record timestamp
        ↓
now - timestamp
        ↓
time in queue
~~~

This pattern is not limited to Hudi. If a processing system can know its "last confirmed position," the age of the oldest pending data can be observed separately.

## Zero Lag Is Not a Recovery Verdict

Backlog depth and age returning to 0 is **a signal that position movement has finished**, not evidence that business state has converged to normal.

For example, in Kafka recovery:

~~~text
consumer lag = 0
error rate = normal
~~~

Even then, the following may remain.

- duplicate side effects
- silent skips of some records
- DLQ / quarantine
- projection drift
- inconsistency between the source of truth and downstream state

A recovery run should therefore account for terminal outcomes rather than "how many were processed."

~~~text
expected
=
APPLIED
+ UPDATED
+ SKIPPED
+ DUPLICATE_SUPPRESSED
+ FAILED_FINAL
+ QUARANTINED
~~~

A record still being retried is not yet terminal.

At the end, reconciliation against the source of truth must be performed and an explicit recovery verdict issued.

~~~text
movement complete
        ↓
terminal outcomes close
        ↓
reconciliation
        ↓
CLEAR / FAILED
~~~

The key is to **separate the progress metric from the correctness verdict**.

## Above Queue Age Sits User-Visible Latency

Even if queue depth and oldest-message age look good, the overall task time users experience can be slow.

An async pipeline usually consists of several stages:

~~~text
request
  ↓
enqueue
  ↓
queue wait
  ↓
worker execution
  ↓
downstream call
  ↓
completion
~~~

The observation layers can therefore be distinguished as follows.

~~~text
depth
= how many items are backed up

age
= how long the oldest unprocessed task has waited

end-to-end latency
= how long from the user's request to business completion

recovery verdict
= whether the final business state actually converged to normal
~~~

If OpenTelemetry trace context is passed along with the queue message, everything from before enqueue through worker/downstream completion can be linked into a single trace.

In that case, basing the SLO on the latency distribution of actual user wait time rather than queue size may be more direct. See [End-to-End Latency Optimization](../patterns/end-to-end-latency-optimization.md) for a broader view of the user's wait path, and [Telemetry Signal vs Volume](telemetry-signal-vs-volume.md) for preserving the diagnostic signal needed to connect that path.

In short, the hierarchy in this note is:

~~~text
depth
!= age
!= user-visible end-to-end latency
!= correctness / recovery verdict
~~~

## Confusing Points

- With multiple partitions, should we look only at max age, or at percentiles too?
- Which should be the SLA basis: the producer timestamp or the broker arrival timestamp?
- How should freshness be defined when there is no backlog?

## Recall

Q. What does Kafka offset lag tell us?  
A. It shows how many records behind the consumer is.

Q. Can freshness be known from offset lag alone?  
A. No. Without knowing the producer rate and message age, you cannot know how old the data actually is.

Q. Generalized, what is the operational principle?  
A. Treat queue depth and oldest message age as separate metrics.

## Related

- Kafka
- Backpressure
- Freshness SLA
- Checkpoint
- Queue Monitoring

## Sources

- InfoQ, *Beyond Offset Lag: Computing Time in Queue for Apache Hudi Data Lake Pipelines at Petabyte Scale*  
  https://www.infoq.com/articles/beyond-offset-lag-kafka-apache-hudi/
- DZone, *Consumer Lag Is the Wrong Finish Line*  
  https://dzone.com/articles/consumer-lag-recovery
- InfoQ / QCon, *Uncorking Queueing Bottlenecks with OpenTelemetry*  
  https://www.infoq.com/presentations/opentelemetry-queue-observability/
