---
title: "Cancellation Must Be Propagated, Layer by Layer"
date: "2027-01-01T21:07:00+09:00"
---

# Cancellation Must Be Propagated, Layer by Layer

- Status: seed
- Added: 2027-01-01

## Summary

A client disconnect guarantees cancellation of nothing beyond, at most, the handler; each further layer — downstream call, database query, transaction — stops only if cancellation reaches it, whether propagated explicitly or automatically by the framework (gRPC Java, for example, can cancel outgoing RPCs when the incoming RPC is cancelled — verify that behaviour rather than assuming either way). The handler may still need to stop its own work.

## Why It Matters

When a client aborts a request, the intuitive picture is that the work stops. Some frameworks do signal cancellation to the handler automatically on disconnect — verify whether yours does, and whether the handler checks — but that signal does not necessarily travel further on its own — some frameworks propagate it downstream automatically, so verify what yours does instead of assuming explicit propagation is always required, or always present. In practice the downstream call keeps waiting and the database query keeps holding a connection and locks, and where no handler signal exists, the handler keeps running too. The cost is paid by everyone else: pool exhaustion, lock contention, and side effects completing for a caller who is already gone. Cancellation is therefore not a property of the entry point; it is a chain that must be built, and measured, layer by layer. Structured lifetimes help own that chain — see [Structured Concurrency](../concepts/structured-concurrency.md) — but ownership of a task tree does not automatically cancel a socket, a statement, or a transaction underneath it.

## Core Concepts

- **Cancellation propagation** — passing a cancellation signal across each boundary so that abandoning the outer operation actually stops the inner work.
- **Layer** — a place where work can outlive its caller: the HTTP client connection, the server handler or thread, a downstream service call, a database query, and the transaction around it.
- **Silent-ignore trap** — an API accepts a cancellation option that the underlying driver or version does not honour, so the code looks correct and does nothing. In the source case, the Node.js `pg` driver silently ignored a `{signal}` option in the version the author tested (`pg` 8.23.1, on Node 22.22.2 and 24.21.0 against PostgreSQL 18.4). That behaviour is version-specific and must be reproduced against the version in use, not assumed in either direction.
- **Cancelled is not never happened** — cancellation races with completion. Work may have committed before the signal arrived, so rollback and idempotency are still required; cancellation is a resource and latency control, not a correctness mechanism.

## Situation Forms

- **Client abort, handler continues:** the disconnect is never observed, or is observed but not wired to anything, so the handler runs to completion.
- **Handler stops, downstream continues:** the handler returns, but the outbound call it started has no cancellation token and keeps consuming the downstream service.
- **Downstream stops, query continues:** the application gives up, but the database statement keeps running, holding its connection and any locks until it finishes or times out.
- **Query stops, transaction lingers:** the statement is cancelled but the transaction, connection return to the pool, or rollback path is not handled, so the next borrower inherits the mess, and connections held by lingering transactions can exhaust the pool and contribute to [progressive collapse](../concepts/progressive-collapse.md): repetition grows the risk, but it is not required — a single cancelled query retaining the only available connection can block every subsequent borrower.
- **Option accepted, effect absent:** a signal or timeout option exists in the API surface and is silently ignored by the driver version in use.

## Identification Process

1. For each long operation, list the layers it spans: client, handler or thread, downstream calls, database query, transaction.
2. For each layer, name who can cancel it, by what mechanism, and how quickly the effect is observable. "The framework handles it" is a hypothesis to verify, not an answer.
3. Verify the mechanism against the actual driver and framework versions in use; an accepted-but-ignored option is indistinguishable from a working one until measured.
4. Measure it: abort the client mid-operation and observe whether the handler, the downstream call, and the database session actually stop, and what state remains.
5. Check the aftermath: is the transaction rolled back, the connection returned clean to the pool, and a retry safe under [idempotency](idempotent-synchronization.md) if the side effect may already have happened?

## Preconditions to Determine

- Does the server surface client disconnects to the handler — automatically, or not at all — and does the handler check?
- Do downstream clients accept a cancellation signal or deadline, and is one passed?
- Can the database statement be cancelled from another connection or thread, and who issues that cancel?
- What are the transaction timeout, statement timeout, and pool wait settings, and which fires first?
- If cancellation arrives after the side effect, what makes a retry safe?

## Cases

- In the source report, aborting a client fetch did not stop the Node.js handler, its downstream work, or the Postgres query; each layer needed explicit propagation, and cancelling the query required a separate mechanism (`pg_cancel_backend`) rather than the ignored driver option.
- The same shape in a Java stack is a mapping to verify, not a given: `Future.cancel` may only interrupt a thread that cooperates, JDBC `Statement.cancel` is the statement-level mechanism, a transaction timeout's enforcement depends on the transaction manager and on when it checks the deadline — expiry alone does not necessarily mark the transaction rollback-only, and if no later operation checks, the transaction can commit after it expires; nor does it by itself interrupt blocked application code or bound the whole unit's elapsed time, and pool behaviour decides what a cancelled borrower leaves behind. Relying on a transaction timeout alone can leave work running well past it. Each of those must be checked against the framework and driver versions actually deployed.

## Confusing Points

- A timeout is not cancellation propagation. A caller-side wait timeout bounds how long the caller waits; a timeout that only attempts cancellation — JDBC `Statement.setQueryTimeout`, for example, which in some drivers does not free the thread executing the statement — may not even do that. Either way, the work underneath may continue unless something stops it.
- Interrupting a thread is cooperative: code that never checks, or blocks in a call that ignores interruption, keeps running.
- Cancellation does not replace rollback or idempotency. Because cancel races with commit, "cancelled" can still mean "happened", and retries must be safe either way.
- Driver behaviour here is version-dated. An option ignored in one version may work in the next, and the reverse is also possible; record the version a claim was measured against.

## Recall

Q. A client aborts a request and server load does not drop. What is the first question?
A. Which layers actually received the cancellation — handler, downstream call, database query, transaction — and which kept running because propagation was never built or was silently ignored?

Q. Cancellation is wired through every layer. Can rollback and idempotency be dropped?
A. No. Cancellation races with completion, so the side effect may already have happened; cancelled is not the same as never happened.

## Related

- [Structured Concurrency](../concepts/structured-concurrency.md)

## Sources

- shubhradev, "Aborting a Fetch Doesn't Stop Your Node.js Server. Here's What Does.", DEV, 2026-10-06 (surfaced in the 2026-10-14 digest). https://dev.to/shubhradev/aborting-a-fetch-doesnt-stop-your-nodejs-server-heres-what-does-2fek — measured layer-by-layer cancellation failure, including a driver option silently ignored by `pg` 8.23.1 (Node 22.22.2 and 24.21.0, PostgreSQL 18.4).
