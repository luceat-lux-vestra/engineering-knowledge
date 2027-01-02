---
title: "Rebuild Cutover Correctness: The Watermark Is the Product"
date: "2027-01-02T11:34:00+09:00"
---

# Rebuild Cutover Correctness: The Watermark Is the Product

- Status: seed
- Added: 2027-01-02
- Source month: 2026-11

## Summary

A rebuild is correct only if the boundary between the bulk copy and the replay provably contains every committed change; a timestamp watermark can lose changes that commit late, and sampling can certify the result clean while it is wrong.

## Why It Matters

Rebuilding a search index, read model, or derived store from a source database looks like a copying problem. It is a boundary problem. While the copy runs, the source keeps changing, and every change must land in at least one of two places: inside the snapshot the copy read, or inside the replay applied afterwards — overlap is safe when replay is ordered and idempotent — ordered against the bulk-copied version as well as among replay events, guarded for records absent from the snapshot, or reconciled against current source state — as below. A change that falls between them produces a rebuilt store that finishes successfully, passes spot checks, and is quietly wrong — missing rows, resurrected deletes, stale content. The same shape appears wherever a snapshot meets a change stream: backfills, migrations, cache warm-ups, and disaster-recovery restores. It is the bulk-data form of [Test the Seam](test-the-seam.md): the contract that breaks is the handoff's, not either side's.

## Core Concepts

- **Watermark** — the recorded boundary that decides which changes the replay must apply. Its correctness depends on what it is measured in: wall-clock time, a sequence, or transaction identity.
- **Late-committing transaction** — a transaction that writes before the watermark but commits after it. Its rows carry pre-watermark timestamps, so a timestamp-based replay filter excludes them, while the snapshot — taken while the transaction was still open — never saw them either.
- **Transaction-aware replay window** — recording the snapshot's transaction horizon (in PostgreSQL, the snapshot `xmin`, the lowest still-active transaction ID) and replaying every outbox event from transactions at or after that horizon, so overlap is replayed rather than lost.
- **Transactional outbox** — change events written in the same transaction as the source change, carrying the top-level transaction ID (in PostgreSQL, `xid8` from `pg_current_xact_id()`), so the replay stream and the data commit or roll back together. Do not stamp events with a row's `xmin`: inside a savepoint that can be a subtransaction ID, and snapshot-visibility checks do not give correct answers for subtransaction IDs.
- **Digest verification** — comparing a hash or aggregate over the full rebuilt set against the source, instead of sampling documents and hoping defects are uniformly distributed.
- **Sampling blind spot** — defects concentrate in the small set of rows that changed during the rebuild, so a random sample of the whole store almost never contains one.

## Situation Forms

- **Timestamp watermark:** replay everything with `updated_at` after the rebuild start. Loses late-committing transactions and anything whose timestamp was set before commit.
- **Sequence watermark without transaction awareness:** replay events after a captured sequence value, while in-flight transactions later commit events below it.
- **Delete resurrection:** a row deleted during the rebuild reappears because the copy read it before the delete and the replay never carried the delete.
- **Predicate drift:** a row updated out of the search predicate during the rebuild stays indexed, because neither copy nor replay re-evaluates its membership.
- **Clean sample, dirty store:** thousands of sampled documents compare equal while the changed-during-rebuild minority holds every defect.

## Identification Process

1. Name the boundary precisely: what snapshot does the copy read, what stream does the replay apply, and in what units is the dividing line recorded?
2. Ask what a transaction that starts before the boundary and commits after it does to each side. If the answer is "neither side sees it," the watermark is unsafe.
3. Prefer overlap to loss: choose a replay window that may re-apply changes already in the copy, and make replay idempotent, rather than a window that may skip changes.
4. Capture changes transactionally — an outbox written with the source change, stamped with the top-level transaction ID (`xid8` from `pg_current_xact_id()` in PostgreSQL, never a row's `xmin`, which may be a subtransaction ID) — and record the snapshot's transaction horizon before the bulk scan begins. Retain captured events from that horizon until replay has applied them, or use a durable stream that can be re-read: routine outbox cleanup after publishing would otherwise silently delete changes inside the replay window.
5. Verify the whole set, not a sample, at a defined position: counts by class, digests over keys and content, and explicit checks for missing, extra, and stale rows, all compared against the source as of the same replay boundary. A digest against a moving source compares two different moments. Verification covers only the position it ran at, so changes replayed after that position need their own check before reads switch (step 6).
6. Define the final handoff before cutover, bound to a replay position, with a barrier that keeps the old store from exposing changes the new store has not applied. Writes continue while you verify, so either fence writes briefly — block new writes, wait for in-flight writers to commit or abort (a fence that only blocks new writes leaves an open transaction free to commit after the final position is recorded), then record the final committed position, drain replay through it into the new store, re-run the whole-set verification at that final position (at minimum, verifying the keys changed since the earlier verified position, deletions included), and switch live consumption and reads while the fence is still held, releasing it only after the switch is confirmed — or keep change capture running with live consumption applying to both stores (or replaying into the new store) until the new store's applied position reaches the switch point, verify at that switch position the keys changed since the earlier verified position, deletions included, and only then route reads through the alias. In the no-fence path the old store must not advance past the new one in between: reaching a fixed switch position is not enough if the old store has already exposed a later change — a deletion applied there while the new store is still processing it becomes visible again the moment reads switch — so hold the old store's consumption or visibility at the switch position while the new store catches up and is verified, or advance the switch position to the old store's exposed position and switch inside that barrier, with capture staying active until the position is applied and verified. The catch-up condition is a position the live consumer is bound to, not a moment when replay happened to stop. Stopping replay at a catch-up check and switching consumption afterwards reopens the gap: a delete committed in between, consumed only by the old store, is lost to the new one.
7. Drill it under load with synthetic concurrent writes, deletes, and predicate changes, and measure the defect count; a rebuild procedure that has never been drilled is a hypothesis.

## Preconditions to Determine

- Does the source expose a transaction horizon or change stream position that the snapshot and replay can share?
- Are deletes and predicate-membership changes captured as events, or only upserts?
- Is replay idempotent and version-ordered per record (tombstones included) against the bulk-copied version as well as among replay events — and guarded for records absent from the snapshot, where there is no copied version to compare against — so an overlapping window is safe?
- What verification runs before cutover, and does it cover the rows that changed during the rebuild specifically?
- How long is the old store kept after cutover, and what would rollback lose?

## Companion: Idempotency Under Concurrency

The replay side of a rebuild is a duplicate-delivery and ordering problem, and so is every concurrent consumer. Duplicate suppression alone is not enough: distinct events for versions 1 and 2 of one record can both pass an event-ID constraint and still leave version 1 overwriting version 2, or resurrect a deleted record. Replay therefore also needs per-record ordering or conditional writes against a monotonic source version, with deletion tombstones carrying that version, or reconciliation against current source state. That comparison must run against the version already in the target, including the version the bulk copy loaded, not only among replay events themselves: ordering replay events against each other does not order them against the snapshot, because transaction IDs are assigned on first write, not at commit, so a transaction below the snapshot horizon can commit a newer version that the copy contains while the replay window holds only an older one, and applying it regresses the copied record despite ordered, idempotent replay. Full-set verification can detect that regression afterwards; it does not make the replay itself safe. The absent-row case is sharper still: a record deleted before the snapshot by a transaction whose ID is below the horizon — so the delete falls outside the replay window — while the earlier upsert it superseded, carrying a transaction ID above the horizon, is still inside that window, leaves nothing copied for the version comparison to reject the upsert against, and replay resurrects it. Guard that path explicitly — record the full snapshot the bulk copy reads and skip events whose top-level transaction ID is already visible in it (visibility checks on subtransaction IDs can wrongly report an event visible while its parent transaction was still open, so the filter must use the top-level `xid8`, not row `xmin`), load versioned tombstones for deleted records into the target, or reconcile affected keys against the source. Reconciliation itself needs a guard against concurrent live consumption: serialize it per key across both the source read and the target write, or make the target write version-conditional with deletes retained as versioned tombstones, since an unconditional reconciliation write can restore a version that live consumption has already superseded or deleted. The common application-level check — look up the event ID, skip if present — is a check-then-act race: two concurrent deliveries can both observe absence and both proceed. The database unique constraint is the serialization point that actually decides; the application check is only an optimization that avoids the exception in the common case. Treating the constraint violation as a successful duplicate path, rather than an error, is part of what makes the design correct under load — with three caveats: in databases such as PostgreSQL a constraint violation aborts the surrounding transaction, so the duplicate path needs its own transaction or savepoint boundary; the constraint decides duplicates, not ordering between different updates; and the event marker and its effect must commit atomically, with the marker scoped to the destination target or rebuild generation: a marker shared with the old store lets an event the old store already applied be treated as a duplicate during replay, skipping its effect on the new store and leaving it stale even though marker and old-store effect were atomic together. With a separate target such as a search index, a marker that commits before the target write fails turns the retry into a discarded duplicate and leaves the target stale, so where atomicity is unavailable, keep the event retryable, make the target write idempotent and version-conditional, and record completion only after that write succeeds. Partial updates need one more guard: version-conditional application that rejects an out-of-order event can discard fields only that event changed, so either enforce gap-free per-record event ordering or have each event carry the complete record state. See [Idempotent Synchronization](idempotent-synchronization.md) for the general pattern; the rebuild-specific point is that an overlapping replay window is only safe because duplicate suppression plus per-record version ordering — against the bulk-copied version too, with the absent-row guard above — or guarded reconciliation against current source state, together make re-application harmless.

## Companion: Entity Pin as a Cutover Escape Hatch

A watermark decides correctness for the whole rebuilt set; live migration also needs a per-entity answer while both stores serve traffic. LinkedIn's Database Pin (reported December 2026) is that companion mechanism:

- **Per-entity, short-lived pin overrides the migration flag.** Before each read or write, routing checks a pin store; an unexpired pin for that entity wins over the global migration feature flag, and every write refreshes the pin. The flag ramps the population; the pin protects the individual entity that just wrote, preserving read-after-write consistency while replication lags.
- **TTL is sized to replication lag — and pins must drain.** The pin lives long enough for the write to replicate, then expires and routing returns to the flag; where possible, expire on confirmed replication rather than a fixed TTL alone, with a fail-closed path when confirmation is unavailable. Too short reopens the stale-read window; too long strands entities on the old store. An entity written more often than its TTL would refresh an old-store pin forever, so define the drain: at the final handoff barrier, fence old-store writes first — an active pin must not expire while it still routes writes whose replication is unconfirmed — then stop refreshing old-store pins and transfer or retire them only after their last write replicates; reaching flag 100% alone does not start the drain, and only then declare completion (flag at 100% and no active pins referencing the old store). Pin establishment itself must be atomic per entity before routing writes, including concurrent requests crossing a flag change, or one entity splits across stores.
- **Strict vs fail-open is an explicit choice.** In strict mode the pin must persist before the write proceeds, or the write is rejected; lenient/fail-open mode falls back to flag routing when the pin store is unavailable, accepting stale-read risk for availability. Name which failure you are buying, per entity class — payments and billing were the reported use case, where the strict end is easier to justify.
- **Cost is measured, not assumed.** LinkedIn reports the pin lookup added no more than 10 ms at p90 (company-reported). A pin on every operation is a new dependency in the hot path; budget and monitor it like one.
- **A pin is not a watermark.** Pinning routes an entity consistently; it does not prove the rebuilt set is complete. The snapshot/replay boundary above still has to contain every committed change, and full-set verification still decides cutover. Use the pin as the escape hatch for entities caught mid-migration, not as a substitute for boundary correctness.

## Cases

- In a controlled drill rebuilding an Elasticsearch index from PostgreSQL — 500,000 source rows with concurrent updates, deletes, and inserts during each run — a timestamp-watermark strategy produced the same 366 inconsistencies in every one of five runs: 3 documents missing, 228 deleted-but-still-indexed, 131 outside the predicate but still indexed, and 4 stale. A field-level comparison of 5,000 sampled documents reported no stale content in any defective run: the sample certified a wrong index clean.
- The corrected strategy recorded the snapshot `xmin` before the bulk scan and replayed outbox events stamped with their transaction IDs from that horizon, accepting overlap. Across 30 runs in several configurations, all passed the implemented pre-cutover checks. This is a synthetic-data drill by one practitioner, not a production incident report; the mechanism, not the exact counts, is the transferable part.
- Under concurrent Kafka delivery, an `existsByEventId` check passes in both consumers before either writes; the unique constraint rejects one, and catching that violation as the duplicate path is the safeguard that holds.

## Confusing Points

- A later watermark is not a safer watermark. Moving the timestamp forward widens the loss window for late commits; the fix is measuring the boundary in transaction terms, not tuning the clock value.
- Overlap is not waste. Replaying changes already in the snapshot costs idempotent re-application; skipping changes costs correctness. Choose the error you can afford.
- A clean sample proves the sample was clean. Defects from a bad boundary live in the changed-during-rebuild minority, which uniform sampling is designed to miss.
- An entity pin does not fix a bad watermark. It keeps one entity's reads and writes on one store during migration; completeness of the rebuilt set is still the boundary and verification problem above.
- The unique-constraint exception is not a failure to be retried blindly. In duplicate delivery it is the expected signal that another writer won; handling it as an error path can turn a correct outcome into a retry storm.

## Recall

Q. A rebuild finishes, counts look close, and a 5,000-document sample compares clean. What question decides whether the cutover is safe?
A. Can every transaction that committed during the rebuild be shown to be inside either the snapshot or the replay — in transaction terms, not timestamps — and was the full set verified, including deletes and predicate changes?

Q. Why is an overlapping replay window preferable to an exact one?
A. Overlap is absorbed by idempotent replay only when duplicate suppression (the unique constraint as serialization point) is combined with per-record version ordering and tombstones, checked against the version the bulk copy loaded as well as among replay events and guarded for records absent from the snapshot — or guarded reconciliation against current source state — so an older distinct version cannot overwrite a newer one or resurrect a delete. A gap loses committed changes silently, and sampling will probably not notice.

Q. During a live migration the feature flag has ramped an entity to the new store, but its last write has not replicated yet. What prevents a stale read, and what decides the trade-off when that mechanism is unavailable?
A. A per-entity short-lived pin, refreshed on write with TTL sized to replication lag, overriding the flag until it expires. When the pin store is unavailable, strict mode rejects the write and fail-open mode accepts stale-read risk — choose explicitly per entity class.

## Related

- [Test the Seam: Values Across Persistence and API Boundaries](test-the-seam.md)
- [Idempotent Synchronization](idempotent-synchronization.md)
- [Cancellation Must Be Propagated, Layer by Layer](cancellation-propagation.md)

## Sources

- Tarun Sharma, "Rebuilding Elasticsearch Under Load: Unsafe Watermarks and a Sampling Blind Spot", DZone, 2026-10-22. https://dzone.com/articles/rebuilding-elasticsearch-from-postgresql — synthetic drill: 366 inconsistencies under a timestamp watermark in five of five runs, 5,000-document sample clean, outbox plus snapshot-`xmin` replay passing 30 runs.
- Ramesh Yara, "Idempotency Under Concurrency: Why Your Application Check Isn't the Last Line of Defense", DZone, 2026-10-22. — check-then-act race under concurrent delivery; the database UNIQUE constraint as the real safeguard and the violation as a successful duplicate path. Surfaced in November 2026 digests.
- InfoQ, "LinkedIn Uses Database PIN to Preserve Consistency During Live Database Migrations", 2026-12-18. https://www.infoq.com/news/2026/12/linkedin-database-pin-migration/ — per-entity short-lived pin overrides migration flag, TTL sized to replication lag, strict vs fail-open, no more than 10 ms p90 added latency, company-reported.
