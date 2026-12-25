---
title: "Deployment Convergence and Isolation"
date: "2026-11-18T09:24:38+09:00"
---

# Deployment Convergence and Isolation

- Status: seed
- Added: 2026-11-18
- Source month: 2026-11

## Summary

In a large-scale deployment system, what matters is less whether "a resource is currently healthy" than **tracking whether the specific deployment generation you intended has actually converged**, and reducing the failure coupling created by shared controller state between deployments.

## Why It Matters

If a GitOps controller shares the state of many applications and clusters in a single process, cache, and watch graph, the scale or abnormal behavior of one deployment can affect reconciliation for other deployments as well.

Moreover, just because the current Kubernetes objects are Healthy/Synced does not always make it clear whether the revision you just requested has actually been applied.

It is therefore important to handle deployment identity and convergence proof explicitly.

## Core Concepts

- GitOps
- desired state
- live state
- deployment generation
- convergence
- three-way diff
- controller isolation
- failure coupling
- ephemeral worker
- rollout identity

## Example

A shared controller:

~~~text
deployment A ─┐
deployment B ─┼─> shared watch/cache/controller
deployment C ─┘
~~~

If A becomes very large or enters an abnormal state, the resulting shared resource pressure can also affect B and C.

An isolated approach:

~~~text
deployment A -> worker A
deployment B -> worker B
deployment C -> worker C
~~~

If each deployment worker has a short lifecycle and handles only its own rollout, failure coupling can be reduced.

## Convergence Identity Is Needed

A stronger question is needed than the simple question:

~~~text
Is the current resource Healthy?
~~~

Namely:

~~~text
Has the desired state intended by deployment generation G
converged exactly onto the current live state?
~~~

To do this, rollout identity can be maintained as follows:

~~~text
previous desired state
current live state
new desired state
        ↓
three-way diff
        ↓
apply
        ↓
verify generation G convergence
~~~

## Generalization

This concept is not limited to Kubernetes.

- schema migration
- infrastructure rollout
- config deployment
- feature flag propagation
- distributed cache/config convergence

In these cases, too, "the current state looks fine" and "the change I just requested has been applied exactly" are different questions.

## Confusing Points

- At what point does the overhead of per-deployment isolation outweigh the benefits of a shared controller?
- Which resources must be authoritative in order to declare convergence?
- How should a partial rollout or intentionally skipped targets be included in the generation verdict?

## Recall

Q. Are Healthy/Synced and deployment convergence the same thing?  
A. No. You may need to prove separately that the intent of a specific rollout generation has been reflected in the actual live state.

Q. What is the risk of a shared controller?  
A. Cache, watch, and resource pressure, as well as failures, can become coupled across multiple deployments.

Q. What is the goal of isolation?  
A. To make one deployment's failures or scale characteristics interfere less with reconciliation for other deployments.

## Related

- Progressive Delivery
- GitOps
- Blast Radius
- Desired State
- Reconciliation Loop

## Sources

- InfoQ, *LinkedIn Replaces Argo CD with a Custom GitOps Engine for Kubernetes Deployments*  
  <https://www.infoq.com/news/2026/11/kubernetes-argocd-linkedin/>
