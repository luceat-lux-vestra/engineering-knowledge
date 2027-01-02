---
title: "Agent Context Engineering"
date: "2026-11-17T00:26:01+09:00"
---

# Agent Context Engineering

- Status: learning
- Added: 2026-11-17
- Source month: 2026-08~11

## Summary

It is safer to treat an LLM coding agent's context window not as **storage to fill with as much material as possible, but as limited working memory that should retain only the information needed for the current task**.

## Why It Matters

In a long agent session, early instructions and prior decisions may remain in context but become diluted in importance, while stale code state and unnecessary explanations compete with the current task.

This can lead to drift such as:

- Referring again to files or paths that were already deleted or renamed.
- Missing constraints agreed on earlier.
- Widening the scope of work while fixing errors it introduced itself.
- Starting to change unrelated code.
- Adding more context and instead seeing judgment quality drop.

The key, then, is not "a bigger context" but **more accurate context selection and lifecycle management**.

## Core Concepts

- context window = working memory
- signal-to-noise ratio
- lazy-loaded context / skills
- externalized memory
- versioned context artifact
- bounded work unit
- explicit constraints
- binary done condition
- worktree isolation
- context refresh / session reset

## Example

A poor approach:

```text
All of AGENTS.md
+ all design documents
+ all past issues
+ the previous 40 turns of conversation
+ source code that may be unrelated
+ the current task
        ↓
Expect the agent to figure out what matters on its own
```

There is a lot of information, but the signal needed for the current task can get buried.

A better approach:

```text
Current goal
+ files to modify
+ constraints that must be followed
+ a few relevant design decisions
+ verification method / done condition
        ↓
Complete a small work unit
        ↓
checkpoint
        ↓
Rebuild only the context needed for the next task
```

For example, rather than "improve the architecture":

```text
Goal: eliminate the parser parity regression
Scope: files A/B/C
Prohibited: public API changes
Verification: the entire parity suite passes
Done: one cause eliminated + read-back
```

Narrowing the task boundary like this can consume less context while also reducing drift.

When assigning independent tasks to parallel agents, isolating the filesystem as well, as with a git worktree, can reduce not only context problems but also **interference from uncommitted state**.

## Storing Context and Putting It in Context Are Different

Long-term knowledge can be kept in abundance in repositories, memory, and documents.

But in a single agent run, only the necessary part of it should go in.

```text
Long-term knowledge
  ├─ docs
  ├─ memory
  ├─ ADR
  ├─ checkpoints
  └─ source code
        ↓ retrieval / selection
Current task context
        ↓
Agent
```

In other words, think of **storage capacity and active context capacity as separate**.

## Durable Receipt: The Next Session Must Be Able to Reconstruct State

What matters in long-running work is not that the model "remembers" the previous session, but that **a fresh session can reconstruct the current state from external artifacts alone**.

Anthropic's long-running agent harness case used artifacts such as:

~~~text
feature list
progress file
git history
test result
init script
~~~

Each session behaves like this:

~~~text
Read the current state
→ pick one unfinished feature
→ implement it
→ end-to-end verification
→ update the progress file
→ commit
~~~

The criterion for a good checkpoint/receipt is simple.

> Without giving it any prior conversation or model memory, can a new session read only the artifacts and accurately restore what is done and what remains?

Such a receipt is not a substitute for context compaction; it is **durable state that survives session boundaries**.

## Context Compression Is a Different Optimization from Retrieval

Besides selecting and including the necessary information, there is also a way to turn long, repeated system context itself into a shorter representation.

In Shopify's Gisting case, a system prompt of about 6,000 tokens was compressed to about 1,500 learned gist tokens, trained to preserve the same behavior.

This differs from ordinary summarization.

~~~text
full prompt
   ↓ teacher behavior
learned gist tokens
   ↓
Reproduce the same behavior as closely as possible
~~~

Context engineering therefore has distinct layers.

- Retrieval / selection: choosing what to include
- Durable receipt: leaving state across sessions
- Compression: shrinking repeated fixed context

It is important not to treat these three as the same problem.

## When Agent Output Speeds Up, Downstream Verification Can Become the Bottleneck

Even if a coding agent increases code generation speed, overall software delivery throughput does not necessarily increase at the same rate.

Research on AI-assisted development has reported that even as code/commit/PR volume increases, the increase in completed work is smaller, and review workload and downstream coordination can become new bottlenecks.

Viewed as a queue:

~~~text
agent coding capacity ↑↑
        ↓
PR arrival rate ↑
        ↓
human review / CI / integration capacity unchanged
        ↓
queueing / rework / review delay ↑
~~~

Agent productivity should therefore be assessed not just by "how much code was generated," but together with:

- accepted change throughput
- review latency
- rework rate
- escaped regression
- CI load
- rollback / incident cost

This perspective also connects to agent harness design. Rather than making the model produce more changes, **supplying small, verifiable tasks within verification capacity** may matter more for overall system throughput.

## Repository Hygiene Is Also Active Context Engineering

An agent may interpret old TODOs, FIXMEs, dead comments, obsolete ADRs, and stale issue references in a repository not as mere historical records, but as **instructions it may need to act on now**.

In a case where Google analyzed coding-agent traces, some sessions exposed to stale TODO/FIXME comments actually chased old problems the user had not asked for, and sessions where such detours occurred saw large increases in steps, tokens, and wait time.

This can be seen as **Agent Distraction**.

~~~text
obsolete TODO
stale architecture note
closed bug reference
dead code comment
        ↓
agent mistakes it for task-relevant signal
        ↓
scope drift / extra exploration / rework
~~~

Repository hygiene is therefore not just cleanup for humans.

- A TODO should have an owner and an expiry or issue link.
- Explanations of resolved workarounds should be removed or clearly marked as historical context.
- Keep AGENTS/ADR/README aligned with the current architecture.
- Distinguish "current" from "historical" in old planning documents.

In short, **stale repository state is also context noise**.

## Decision Quality Is the Reliability Metric, and Context Has a Lifecycle

A November 2026 architecture account reframes the goal: an agent's reliability depends less on the model than on the context engine that decides what information reaches it, in what order, for how long, and when it is thrown away. The measurable output is decision quality — whether the agent's choices stay correct and stable — not token volume or retrieval recall alone. Repeatability, correctness, and confidence are different properties: a system can return the same wrong decision consistently.

That makes context a lifecycle to operate, not a prompt to assemble once:

- **Selection** — choose what enters, by relevance to the current decision, with a threshold that drops low-confidence material instead of including it just in case. Context stuffing dilutes attention and adds latency.
- **Injection** — structure what was selected so instructions, evidence, and tool results keep distinct roles and provenance.
- **Compression** — shrink history while checking fidelity, rather than summarizing until constraints quietly disappear.
- **Expiration and refresh** — remove or displace stale facts when the world changes. A changed fact must evict the old one, not sit beside it; tiered expiry (minutes for telemetry, task lifetime for session state, revalidation for durable facts) keeps memory from growing without bound.

The three stores also stay distinct: context is the active working set, memory is persistence across interactions, and knowledge is the curated base of facts and rules. Treating them as one undifferentiated blob is where stale data loops and unbounded growth start. Operationally, drift shows up before failure does: rising retry and fallback rates on the same workflow are a signal worth investigating, not a diagnosis: they can mean context quality is degrading, but a model change or a failing downstream service produces the same rise with the context unchanged. Authority over tools is the neighbouring control plane; see [An Agent's Tool Registry Is an Authority Surface](../patterns/agent-tool-authority-surface.md).

## A Skill or Rule Earns Its Place by Measured A/B, Not Plausibility

Always-on rules and harness instructions cost attention on every run; on-demand skills cost it when invoked (plus their always-visible metadata). December 2026 evidence treats them as interventions to be measured, not as obviously-good additions.

- **Blind with/without comparison.** Uber's reported method runs the same prompts with and without a skill in isolation and has a judge compare outputs without knowing which used the skill. For one data-warehouse skill, answers with the skill won 87% of comparisons, with six times fewer tool errors (company-reported). The number belongs to that skill and task set; the method — blind, isolated, same prompts — is the transferable part.
- **Ablation finds the load-bearing part.** Removing parts of a skill's instructions and re-running shows which parts earn their context cost and which are inert or harmful. A skill that cannot survive ablation of its decorative parts is carrying noise; a rule whose removal changes nothing on representative tasks — including targeted cases where its failure is expected — should be retired, however plausible it sounds. An A/B without those targeted cases is inconclusive, not evidence for retirement.
- **Trajectory, not only outcome.** Comparing final answers does not show whether the agent followed the intended procedure. Check which skills and tools were invoked, in what order, alongside answer quality.
- **Rules vs skills, and preprocessing.** A Korean harness-engineering account (우아한테크, 2026-12-31) separates always-on Rules from on-demand Skills and reports metadata pre-processing reducing data volume by roughly 96.5% (their measurement). The distinction matters for context budgeting: always-on context must justify itself on every task, while a skill pays only when invoked.
- **Retirement is part of the design.** Models change; a skill that helped a weaker model can constrain a stronger one. Re-run the A/B on model or harness changes, and retire what no longer wins. This is the measurement side of [Synthetic Scars for Agent Rules](../patterns/synthetic-scars-agent-rules.md): a scar states its wound and review trigger, an A/B states whether the reflex still pays.

## Confusing Points

- When is it good to end a session and start with fresh context?
- How much minimal information does a checkpoint need for the next session to resume?
- Which metric would show decision quality degrading — retry rate, fallback rate, decision reversal — before users report failures?
- Which skills and rules in the current harness have ever won a blind with/without comparison, and which are kept on plausibility?
- How can we measure the problem of automatic retrieval re-injecting too much information?
- What are the quality/cost differences between one agent's long session and splitting small tasks across multiple agents?

## Recall

Q. If the context window is large, is it good to put in as much as possible?  
A. No. As irrelevant/stale context grows, the signal of important constraints and current state can be diluted.

Q. Should long-term knowledge be discarded too?  
A. No. The key is to keep it in long-term storage and retrieve only the part needed for the current task.

Q. How do small work units relate to context engineering?  
A. They reduce the code, decisions, and verification scope needed at one time, raising the signal-to-noise ratio of the active context.

Q. Why does a worktree help?  
A. It isolates parallel agents' filesystem state, reducing the problem of misreading each other's unfinished changes as context.

Q. A new skill reads well and the team likes it. What evidence should decide whether it stays always-on?
A. A blind with/without A/B on representative prompts (outcome plus trajectory and tool errors), ablation to find the load-bearing parts, and re-measurement on model/harness change. Plausibility is not evidence; always-on context pays on every task.

## Related

- [An Agent's Tool Registry Is an Authority Surface](../patterns/agent-tool-authority-surface.md)
- [Synthetic Scars for Agent Rules](../patterns/synthetic-scars-agent-rules.md)
- Working Memory
- Retrieval
- Agent Memory
- Worktree Isolation
- Rolling Checkpoint
- AI-Assisted Engineering

## Sources

- InfoQ / QCon London, *The Right 300 Tokens Beat 100k Noisy Ones: The Architecture of Context Engineering*  
  https://www.infoq.com/presentations/architecture-context-engineering/
- Educative newsletter, *Why your coding agent breaks at turn 50* (2026-08-29)
- Anthropic Engineering, *Effective harnesses for long-running agents*  
  https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- Shopify Engineering, *Gisting: Compressing LLM Agent context to ↑ throughput and ↓ cost*  
  https://shopify.engineering/gisting
- InfoQ, *Study Finds AI-generated Code Fails to Boost Productivity Due to Downstream Bottlenecks*  
  https://www.infoq.com/news/2026/10/jellyfish-ai-productivity/
- InfoQ, *Google Finds That Technical Debt Can Derail Coding Agents through "Agent Distraction"*  
  https://www.infoq.com/news/2026/11/google-agent-distraction/
- Adi Polak, *Systemic Approach to Memory, Knowledge, and Context in Agentic AI Architectures*, InfoQ, 2026-11-02.
  https://www.infoq.com/articles/agentic-ai-context-memory-knowledge/
- InfoQ, "How Uber Tests Whether Agent Skills Improve Results", 2026-12-09. https://www.infoq.com/news/2026/12/uber-agent-skills/ — blind with/without A/B, ablation, 87% win and six times fewer tool errors for one skill; company-reported.
- 우아한테크, harness engineering account, 2026-12-31. https://techblog.woowahan.com/26177/ — Rules vs Skills; metadata pre-processing roughly 96.5% data reduction, their measurement.
