---
title: "Technical Debt as Learning Debt"
date: "2026-11-18T09:24:42+09:00"
---

# Technical Debt as Learning Debt

- Status: seed
- Added: 2026-11-18
- Source month: 2026-11

## Summary

Technical debt is not always the result of bad design; it can arise from **the difference between what has newly been learned by actually using the software and the understanding expressed by the existing code**.

## Why It Matters

Even if a design was reasonable given the information available at the time of the initial implementation, understanding of the domain changes through experience with production traffic, user behavior, operational incidents, and new requirements.

But if the code and architecture keep preserving the old understanding, a gap emerges.

~~~text
past understanding
   ↓
implementation
   ↓
production / user feedback
   ↓
new understanding

new understanding != current implementation
              ↓
          technical debt
~~~

Interpreting all debt as "code that was thrown together in the past" can therefore lead to a misdiagnosis of why it arose.

## Core Concepts

- technical debt
- learning by doing
- sociotechnical system
- shared understanding
- architecture evolution
- organizational memory
- AI-generated code
- code comprehension

## Example

Initially, the design was based on the judgment that:

~~~text
a single payment status is enough
~~~

If operating the system teaches that:

~~~text
transport failure
!= provider failure
!= business failure

UNKNOWN / RETRY_PENDING / MANUAL_REVIEW are needed
~~~

then the existing simple status model becomes debt, even if it was reasonable at the time.

What matters is not finding who was at fault, but **reflecting the newly learned facts in the software model**.

## Why AI Can Increase Debt

If AI coding makes implementation throughput faster than the rate at which shared understanding forms:

~~~text
code production ↑↑
team comprehension ↑
        ↓
gap widens
~~~

This is especially true when code accumulates quickly without people sufficiently reading the reasoning and trade-offs; hidden assumptions then have to be rediscovered at the point of a future change.

Technical debt in the AI era therefore includes not only code quality, but also the following.

- not knowing why this structure was chosen
- not knowing which invariants must be preserved
- having no decision history
- weak code ownership/understanding

## Confusing Points

- How can learning-driven debt be distinguished from a simple quality defect?
- When new understanding emerges, when is it worth paying the cost of changing the architecture?
- Do decision records reduce the occurrence of debt itself, or only the cost of repaying it?

## Recall

Q. Is technical debt always poorly built code?  
A. No. It may have been reasonable in the past, but new learning can make the current model outdated.

Q. What does it mean to repay debt?  
A. Reflecting newly acquired domain/operational knowledge back into the software model and architecture.

Q. Why can AI coding increase debt?  
A. Because the speed of implementation can outpace the rate at which the team forms understanding and ownership.

## Related

- Architecture Evolution
- [Agent Context Engineering](./agent-context-engineering.md)
- Documentation
- ADR
- Sociotechnical Systems

## Sources

- InfoQ, *Technical Debt Is Social; It Is the Price of Learning by Doing*  
  <https://www.infoq.com/news/2026/11/tech-debt-learning-doing/>
