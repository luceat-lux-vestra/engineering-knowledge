---
title: "Infrastructure State Boundaries"
date: "2026-11-18T03:58:03+09:00"
---

# Infrastructure State Boundaries

- Status: seed
- Added: 2026-11-18
- Source month: 2026-09

## Summary

Terraform state is better split along **boundaries where ownership, lifecycle, change frequency, and blast radius move together** than by resource count or file size.

## Why It Matters

Problems with a Terraform monolith are often explained as "there are too many resources," but the more fundamental problem is that infrastructure with different lifecycles and owners is bound together in a single state.

If changing one small application setting requires refreshing and planning networking, DNS, Key Vault, storage, and monitoring as well, the state has coupled change boundaries excessively.

## Core Concepts

- Terraform state
- coupling
- ownership boundary
- lifecycle boundary
- change frequency
- blast radius
- dependency graph

## Example

A bad criterion for splitting:

~~~text
resources > 500
→ let's split it into two
~~~

Better questions:

~~~text
Are these resources owned by the same team?
Do they always change together?
Are their deployment cycles similar?
Should a failure on one side have the same blast radius as the other?
~~~

For example:

~~~text
network / DNS
        ↓ stable foundation

application / app-specific secrets
        ↓ frequent change

monitoring configuration
        ↓ independent lifecycle
~~~

When change characteristics differ like this, separate state boundaries for each may be more natural.

## Why This Resembles a Service Boundary Problem

Splitting state does not make coupling itself disappear.

If split poorly, remote state references and cross-state dependencies increase, creating a different form of coupling.

The goal is therefore not "many small states," but **ownership boundaries that can be changed and verified independently**.

## Confusing Points

- At what threshold do cross-state dependencies become too numerous?
- How do you decide the owner of truly shared infrastructure such as shared networking?
- After a state split, what deployment strategy should be used when a transaction-like change is needed?

## Recall

Q. Is the sheer size of a Terraform monolith the problem?  
A. No. Different owners and lifecycles being bound within a single state boundary is the bigger problem.

Q. By what criteria can state be split?  
A. Look at whether ownership, change frequency, lifecycle, and blast radius move together.

Q. Is splitting into many pieces unconditionally good?  
A. No. As cross-state dependencies increase, new coupling arises.

## Related

- Coupling
- Ownership Boundary
- Blast Radius
- Infrastructure as Code
- Modular Architecture

## Sources

- DZone, *Your Terraform Monolith Isn't Too Big. It's Tightly Coupled.*  
  <https://dzone.com/articles/terraform-state-coupling>
