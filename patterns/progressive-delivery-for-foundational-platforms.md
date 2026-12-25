---
title: "Progressive Delivery for Foundational Platforms"
date: "2026-11-18T03:57:57+09:00"
---

# Progressive Delivery for Foundational Platforms

- Status: seed
- Added: 2026-11-18
- Source month: 2026-09

## Summary

A foundational platform that the whole company depends on should be **deployed slowly with a smaller blast radius than a typical product service, and observed deeply through synthetic workflows that mimic real user flows**.

## Why It Matters

For a typical application team, fast production deployment after passing CI may be reasonable.

But for foundational platforms such as compute, databases, networking, and observability ingestion—where a failure affects many services at the same time—the blast radius of a failed change is much larger.

Rather than aiming for the same CD speed, you should therefore design **the method of safe iteration itself**.

## Core Concepts

- foundational platform
- blast radius
- progressive deployment
- synthetic monitoring
- production validation
- canary / staged rollout
- deep observation
- time as a failure detector

## Example

A typical service:

~~~text
CI
 ↓
deploy
 ↓
application metrics
~~~

A foundational platform:

~~~text
CI
 ↓
synthetic workflow mimicking a real customer
 ↓
a very small production slice
 ↓
sufficient observation time
 ↓
next slice
 ↓
gradual expansion
~~~

Here, synthetic monitoring is not simply GET /health.

For a data platform, for example, a test that performs the entire vertical workflow customers use is more useful:

~~~text
create cluster
→ run a real job
→ verify the result
→ terminate cluster
~~~

## Why Time Is Also a Validation Tool

Foundational platforms can have problems that a short test suite does not catch.

- resource leak
- delayed failure
- rare race
- scale-dependent behavior
- long-tail traffic interaction

Rather than a fast rollout, **the time spent observing sufficiently after deploying small** therefore becomes part of the validation process itself.

## Confusing Points

- What is a good unit for dividing rollout slices?
- How do you isolate a synthetic workflow so it does not create production side effects?
- How do you measure the balance between a slow rollout and change lead time?

## Recall

Q. What is the key difference of a foundational platform?  
A. When it fails, not just a specific feature but many services, or the business itself, can be affected at the same time.

Q. How does synthetic monitoring differ from a health check?  
A. It performs an end-to-end workflow like a real customer, validating the platform's actual usage path.

Q. Why should rollout be slow?  
A. To maintain a small blast radius while observing problems that emerge over time.

## Related

- [Progressive Collapse](../concepts/progressive-collapse.md)
- Canary Deployment
- Synthetic Monitoring
- Blast Radius
- Continuous Delivery

## Sources

- InfoQ / QCon, *Continuous Delivery for Foundational Platforms*  
  <https://www.infoq.com/presentations/cd-reliability-innovation/>
