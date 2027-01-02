---
title: "Telemetry Signal vs Volume"
date: "2026-11-18T03:57:54+09:00"
tags:
  - observability
---

# Telemetry Signal vs Volume

- Status: seed
- Added: 2026-11-18
- Source month: 2026-09

## Summary

**Reducing the number of bytes** to cut telemetry costs and **reducing noise** that is useless for incident analysis are not the same problem.

## Why It Matters

When observability costs grow, teams commonly start by cutting the "easy-to-cut categories," such as removing INFO logs, reducing the sampling rate, or shortening retention.

But the information value of telemetry is not proportional to its volume.

- Small fields such as tenant_id, trace_id, and deployment metadata can be decisive for incident scope and correlation.
- Large data, such as repeated identical stack traces, may provide almost no additional information.

A volume target such as "cut by 30%" can therefore also cut away the ability to answer future debugging questions.

## Core Concepts

- telemetry volume
- signal / noise
- observability budget
- sampling
- cardinality
- correlation metadata
- investigation query
- observability pipeline testing

## Example

Compare the following two.

~~~text
trace_id = 32 chars
tenant_id = small string
deployment_id = small string
~~~

They are small in volume, but they let you answer questions like these.

~~~text
Did this incident affect only a specific customer?
Where is the trace for this alert?
After which deployment did it start?
~~~

By contrast:

~~~text
the same 4KB stack trace × 10,000
~~~

is large in volume, but the increase in information may be limited.

Telemetry optimization should therefore verify not only "How many GB did we cut?" but also "Can we still answer our core incident questions?"

## The Observability Pipeline Is Also a Test Target

Real operational questions can be kept as test cases before and after changes to the telemetry pipeline.

Examples:

- Can the error rate for a specific tenant be isolated?
- Can an alert be connected to the relevant trace?
- Can the deployment where a regression started be found?
- Can rare failures still be analyzed after sampling?

Even if the cost reduction succeeds, if these questions cannot be answered, signal has been lost.

## Confusing Points

- By what criteria should sampling policies for traces, logs, and metrics be separated?
- How can the value of "signal that might be needed later" be assessed in advance?
- How should the boundary between high-cardinality metadata and cost be drawn?

## Recall

Q. If telemetry volume decreases, does noise automatically decrease too?  
A. No. Volume is the number of bytes, and signal is the value of the questions that data can answer.

Q. Why can small metadata matter?  
A. Small fields such as tenant, trace, and deployment can become the key links for incident scope and causality.

Q. What is a good way to verify an optimization?  
A. Test not only the volume, but also whether real incident queries can still be answered.

## Related

- Observability
- Sampling
- Cardinality
- Distributed Tracing
- Incident Response

## Sources

- DZone, *Cutting Telemetry Volume Is Not the Same as Cutting Noise*  
  https://dzone.com/articles/telemetry-volume-noise
