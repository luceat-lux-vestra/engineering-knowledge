---
title: "End-to-End Latency Optimization"
date: "2026-11-18T06:42:18+09:00"
tags:
  - observability
---

# End-to-End Latency Optimization

- Status: learning
- Added: 2026-11-18
- Source month: 2026-10

## Summary

Latency optimization is less about making a single component faster than about **reducing work on the end-to-end path users actually wait for, starting that work earlier, and removing dependencies**.

## Why It Matters

Even if backend API p50/p99 improves, the time until users see the first screen may stay the same.

The actual request path includes all of the following together:

- retrieval
- hydration
- ranking
- ad lookup
- serialization
- network
- image fetch
- frontend render

Optimizing only component-local metrics may therefore have almost no effect on the latency users actually feel overall.

## Core Concepts

- end-to-end latency
- critical path
- above-the-fold
- hydration
- parallelization
- dependency elimination
- hedged request
- do less work
- measure / identify / fix / validate

## Example

Before:

~~~text
retrieve 50,000 candidates
        ↓
hydrate all of them
        ↓
ranking
        ↓
use only the top 50
~~~

In effect, expensive hydration was being performed even on data that would mostly be discarded.

Improved:

~~~text
cheap retrieval/filter
        ↓
hydrate only the necessary candidates
        ↓
ranking
        ↓
presentation data handled separately
~~~

In other words, **removing work that does not need to be done** can be a bigger optimization than doing the same work faster.

## Set a User-Centered KPI

In the Uber Eats case, rather than backend API latency, the primary metric was Above-the-Fold completion: first-screen results being ready together with their images.

This perspective prioritizes:

~~~text
"Did the time users waited actually decrease?"
~~~

over:

~~~text
"The server got 100ms faster"
~~~

## First Check the Path That Actually Executes

In SK DEVOCEAN's legacy web tuning case, the main-screen thumbnail N+1 that AI had suggested as a high priority was not executed in that request, because the posts at the time already had thumbnails. In a separate author list, 46 DB calls were observed for 10 posts, and the figure of 6 after the improvement is a pre-measurement estimate from the original article's appendix. Call count is an indicator of DB workload, not evidence that users waited that much less.

First, use tracing to verify whether that branch actually executes for representative requests and data. Before and after a fix, compare the same user metric (for example, p95 first-screen completion time) under similar request, data, and cache conditions. Look at DB call counts and query times together when explaining why it changed.

## Move Work to Build Time to Remove It from the Request Path

GitHub's Primer changed from calculating styles with JavaScript when handling a request or initializing a component to generating stylesheets at build time with CSS Modules. It used a feature flag to switch between the old and new approaches, and compared the screens produced by the two approaches using snapshots from its existing visual regression tests. GitHub reported that in the Primer migration completed in December 2024, page server-side rendering (SSR) time decreased by 55% and component initialization time by 25%. Neither figure means the first screen appeared that much sooner.

Even if the amount of CSS transferred increases, the screen can appear sooner if the work removed from the request path is greater. Conversely, on a slow network, if the CSS needed for rendering arrives late, it can offset the SSR improvement. When comparing, separate cold-cache and warm-cache cases on the same page, and look at transferred CSS bytes, SSR time, and component initialization time together with a user metric (for example, LCP p75, the time until the main content is displayed).

## Four Reusable Questions

1. Does this work need to be done at all?
2. Can it be started earlier?
3. Can it be parallelized?
4. Can one dependency be removed?

Only after that do low-level optimization.

## Confusing Points

- How do you accurately decompose component latency and its contribution to end-to-end latency?
- At what point does a hedged request reduce tail latency but increase downstream load?
- How do you connect a user KPI to a backend SLO?

## Recall

Q. Is the first question in latency optimization "How can we make it faster?"  
A. No. "Can we reduce or eliminate this work altogether?" may come first.

Q. Why might users not notice an improvement in a component metric?  
A. Because that component may be a small part of the overall critical path, or another dependency may be the bottleneck.

Q. What is the core way of thinking in the Uber Eats case?  
A. Do less work, start work earlier, remove dependencies, and measure user-visible completion.

## Related

- P99
- Critical Path
- Hedged Request
- Backpressure
- Micro-Batching

## Sources

- InfoQ, *Uber Eats Rebuilds Search Pipeline to Cut End-to-End Latency by 50%*  
  https://www.infoq.com/news/2026/10/uber-eats-search-latency/

- SK DEVOCEAN, *A Web Performance Improvement Story with Claude Code*  
  https://devocean.sk.com/blog/techBoardDetail.do?id=168230

- The GitHub Blog, *Improving site performance by shipping more CSS*  
  https://blog.github.com/engineering/architecture-optimization/improving-site-performance-by-shipping-more-css/
