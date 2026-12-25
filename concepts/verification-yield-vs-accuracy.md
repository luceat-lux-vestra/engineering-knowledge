---
title: "Verification Yield vs Accuracy"
date: "2026-11-18T09:24:34+09:00"
---

# Verification Yield vs Accuracy

- Status: seed
- Added: 2026-11-18
- Source month: 2026-11

## Summary

An LLM reliability layer should be evaluated by distinguishing between actually getting more answers right and **filtering out answers that are likely to be wrong**; looking only at accuracy can make excessive abstention look like a good system.

## Why It Matters

Adding a verification step often raises the accuracy of the final output.

But if accuracy rose because the verifier rejected or withheld many requests instead of fixing answers, the actual number of correct answers users receive may be smaller.

A reliability system should therefore look at **yield** alongside accuracy.

## Core Concepts

- accuracy
- yield
- abstention
- deterministic validation
- self-correction
- voting
- LLM judge
- human escalation
- correlated failure
- independent evidence

## Example

Before verification:

~~~text
100 inputs
30 correct
70 incorrect

accuracy = 30%
yield    = 30%
~~~

Suppose that after verification, only 10 answers are produced.

~~~text
10 outputs
8 correct
2 incorrect
90 abstain
~~~

The output accuracy is:

~~~text
8 / 10 = 80%
~~~

a large improvement.

But the actual yield of correct answers relative to all inputs is only:

~~~text
8 / 100 = 8%
~~~

In other words, it is necessary to distinguish whether the reliability layer **generated** better answers or **rejected** risky ones.

## Distinguishing the Roles of Verification Layers

The typical layers play different roles.

- deterministic check: strongly reject clear contract violations
- self-correction: the same model reviews its own answer again
- voting: use agreement among multiple samples
- second-model judge: evaluation by a separate model
- human review: expensive, but can provide a different evidence channel

The important point is that the number of reviewers is not the same as the number of pieces of independent evidence.

If they share the same model family, prompt, context, and training lineage, multiple reviewers can repeat the same error.

## Good Evaluation Questions

- What is the output accuracy?
- How many correct answers were actually provided out of all inputs?
- What is the abstention rate?
- What are the false acceptance and false rejection rates, respectively?
- Did the verification step actually fix errors, or merely reduce output?
- Did the reviewers use evidence independent of one another?

## Confusing Points

- Which business KPI should yield be connected to in a production task?
- How should the threshold be set when the cost of abstention and the cost of a wrong answer differ greatly?
- How is end-to-end yield calculated when human escalation is included?

## Recall

Q. If accuracy rises, has reliability necessarily improved?  
A. No. Rejecting many inputs can also raise the accuracy of the answers that are output.

Q. What does yield look at?  
A. The proportion of all inputs for which a correct result was actually provided.

Q. If multiple LLM reviewers agree, is that independent verification?  
A. No. Their model/context/failure modes can be correlated, so independence must be verified separately.

## Related

- [Agent Context Engineering](./agent-context-engineering.md)
- Evaluation
- LLM-as-a-Judge
- Independent Evidence
- Abstention

## Sources

- InfoQ, *LLM Reliability Layers Under Test: Accuracy, Yield, and the Limits of Verification*  
  <https://www.infoq.com/articles/llm-reliability-layers-limits-accuracy/>
