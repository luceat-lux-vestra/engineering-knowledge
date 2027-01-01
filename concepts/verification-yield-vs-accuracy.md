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

## Falsify, Don't Confirm

Happy-path example tests confirm: they show the code can produce the expected result for the cases someone imagined. A counterexample-seeking example can falsify instead: a lost payment response, a retry, and two charges break the invariant in a single case. A counterexample falsifies: one case where the invariant breaks is enough to prove the claim wrong, however many examples pass. Verification effort should therefore be aimed at trying to break the invariant, not at accumulating confirmations of it.

The shape to attack is usually a partial failure, not a wrong input. A payment provider succeeds, the response is lost, and the client retries: every individual step behaved plausibly, yet the invariant "charged at most once per idempotency key" is exactly what is at risk. Example tests of the happy path and of a clean failure both confirm; interleavings of that kind — a lost response followed by a retry, a repeated idempotency key, a duplicated delivery — are what can falsify it.

Choose the falsifying tool by the invariant:

- **Property-based testing** — invariants over inputs and operation sequences: round-trips, ordering, idempotency under repetition.
- **Fuzzing** — invariants over untrusted or malformed input: parsers and decoders must never crash or accept what the format forbids.
- **Model checking** — invariants over interleavings: retries, crashes, and concurrent actors reaching a forbidden state.
- **Fault injection** — invariants over partial failure: timeouts after side effects, duplicated delivery, a dependency dying mid-operation.

Rule: every stated invariant gets at least one test designed to falsify it, not only examples that confirm it. The cost caveat is real: property, fuzz, and model-based checks take more setup than examples, and for simple deterministic transformations with a small input space, well-chosen examples plus boundary cases can be sufficient. Spend falsification effort where the invariant is expensive to break in production and hard to enumerate by hand — concurrency, retries, persistence, and money. This is the method half of the independence argument in [Agent PRs and Shared-Assumption Tests](../patterns/agent-pr-shared-assumption-tests.md): a falsifying test written from the same assumption still cannot break it.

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
- [Agent PRs and Shared-Assumption Tests](../patterns/agent-pr-shared-assumption-tests.md)
- Evaluation
- LLM-as-a-Judge
- Independent Evidence
- Abstention

## Sources

- InfoQ, *LLM Reliability Layers Under Test: Accuracy, Yield, and the Limits of Verification*  
  https://www.infoq.com/articles/llm-reliability-layers-limits-accuracy/
- sheraz4194, "The Frog That Lived: Let's learn about falsification", DEV, 2026-10-06.  
  https://dev.to/sheraz4194/the-frog-that-lived-lets-learn-about-falsification-4l7e
