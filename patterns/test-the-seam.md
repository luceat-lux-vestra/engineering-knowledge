---
title: "Test the Seam: Values Across Persistence and API Boundaries"
date: "2027-01-01T21:07:00+09:00"
---

# Test the Seam: Values Across Persistence and API Boundaries

- Status: seed
- Added: 2027-01-01

## Summary

Bugs concentrate at seams, where a value changes representation or a failure changes meaning; a test that stops before the seam cannot see them.

## Why It Matters

Unit tests usually verify logic inside one representation: a DTO in, a DTO out, a repository mocked to return what the test told it to return. Production failures often happen one step later, where the value is serialized, stored, constrained, or translated into an HTTP response. The logic can be correct and the system still wrong, because the contract that broke was the boundary's, not the function's. This is also where agent-written tests are weakest: the mock encodes the same assumption as the code, so the seam is never actually crossed in the test. See [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md).

## Core Concepts

- **Seam** — a boundary where representation, ownership, or failure semantics change: DTO to entity, entity to column, column to JSON, exception to HTTP status, schema version to backup manifest.
- **Representation change** — the same value in a new encoding: bytes become JSON, a timestamp gains or loses a timezone, a decimal becomes a float, an enum becomes a string another system parses.
- **Failure-semantics change** — the same failure in a new vocabulary: a constraint violation becomes an HTTP status, a timeout becomes [a retry](cancellation-propagation.md) (which can follow a committed write, so cancellation and retry safety meet at this seam), a missing row becomes either a 404 or a silent default. The mapping is a design decision, and it can be wrong independently of the code on either side.

## Situation Forms

- **Bytes into JSON:** binary data that is valid in memory fails, truncates, or silently changes when stored in a JSON column or returned in a JSON response.
- **Id versus uniqueness:** a primary key identifies a row, but the business rule is uniqueness of something else; the mismatches an id-only view misses are two different ids carrying the same business key, or the reverse — and a redelivery with the same id and the same business key collides too, on the uniqueness constraint. For repeated deliveries, identify the logical write with a stable key such as `customer_id + version` or `event_id`, so later updates to the same entity remain distinct; see [Idempotent Synchronization](idempotent-synchronization.md).
- **State versus record:** code treats a stored record as current state, while the record is actually history, a tombstone, or one entry in a sequence; reading the wrong one passes unit tests with a single fixture row.
- **Foreign-key violation as HTTP 500:** a referential conflict the caller can correct is a client-visible conflict, but an unmapped database exception surfaces as a generic server error, so callers cannot distinguish "retry later" from "fix your request". The reverse error also exists: an internal integrity defect dressed up as a client conflict conceals a server bug.
- **Backup and schema mismatch:** a backup manifest, snapshot, or export was produced under a different schema head than the code restoring it expects; each side is internally consistent and the pair is incompatible.

## Identification Process

1. Pick one value the change touches and trace it end to end: DTO, entity, column, stored form, JSON response. Note every place its representation or meaning changes.
2. For each seam on that path, ask what the other side guarantees and what it merely assumes: encoding, nullability, uniqueness, ordering, version.
3. Write at least one test that crosses the seam for real — a real database rather than a mocked repository, the real serializer rather than a hand-built map. A mock of the boundary tests your assumption about the boundary.
4. Map failures at the seam deliberately, by who can act on them and what the API contract promises: a genuine conflict with resource state that the caller can correct is 409; a missing or invalid reference is 404, 400, or 422 as the contract defines; a validation failure is 400 or 422; an unexpected internal constraint failure — a server-generated id colliding, application code supplying an invalid foreign key — is a 500, because the caller cannot fix it and a 409 would conceal the defect. A retry carrying the same idempotency key that collides with its own committed write is not a conflict at all: it is the expected duplicate path, answered by replaying the stored result. And do not hide a failure inside a 200 response with an error field where the contract promises HTTP failure semantics; that erases what every client, cache, and monitor relies on. Protocol-defined 200-with-error shapes, such as GraphQL execution results or documented batch responses, are a different contract — keep them only where they are explicitly the documented semantics, not as a default.
5. In review, ask of any change: which seam does this cross, and what test crosses it too?

## Preconditions to Determine

- Where does this value change representation, and who owns each side of that change?
- Which constraints exist only in the database (unique, foreign key, check) and are invisible to unit tests?
- What does the stored form mean over time: current state, history, or tombstone?
- Which schema or format version produced the data being read, and is that version recorded anywhere?
- How is each persistence failure translated into an API response, and is that mapping tested?

## Cases

- A value valid as bytes in application code failed when persisted into a JSON column; unit tests with a mocked repository never performed the encoding that broke.
- Two sources applying the same desired state collided on the same primary key: the id assumed one source, while uniqueness meant one row per source and workload.
- A foreign-key violation reached clients as HTTP 500 instead of a client-correctable response, so a fixable conflict looked like a server fault.
- A backup restore would have succeeded against the wrong schema: the manifest pinned an older schema head than the live database, and the restore verified the manifest's claim instead of the actual head.

## Confusing Points

- A seam test is not an end-to-end test of everything. Crossing one boundary for real, with the rest controlled, is usually the valuable unit.
- Mocking is not the enemy; mocking the exact boundary under change is. Mock collaborators, not the contract you are modifying.
- Passing a round-trip in one representation (object to object) says nothing about the stored or wire form. Round-trip through the actual column and the actual JSON.
- Error mapping feels like presentation, but it is semantics: 409, 400/422, and 500 tell the caller to fix, retry, or escalate. The mapping must follow who caused the failure: the same constraint type is a 409 when the caller's request genuinely conflicts with state, a 500 when it exposes an internal defect, and an expected duplicate when an idempotent retry meets its own committed write. A 200-with-error body tells the caller nothing unless that shape is the documented protocol contract.

## Recall

Q. Unit tests pass and the logic reads correctly, but production fails on stored data. Where do you look first?
A. At the seam: trace one value across DTO, entity, column, and JSON, and check where representation or failure semantics change without a test crossing that boundary.

Q. A database constraint violation reaches the API layer. What must be decided and tested?
A. Its translation, by who can act: a caller-correctable conflict as 409, a missing or invalid reference as the contract's 404/400/422, an internal constraint defect or unknown fault as 500, and an idempotent retry meeting its own write as the expected duplicate path. Do not hide the failure in a 200 response unless that shape is the documented protocol contract.

## Related

- [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md)
- [Idempotent Synchronization](idempotent-synchronization.md)

## Sources

- debashish_ghosal, "The Bug Lives at the Seam, Not in the Logic", DEV, 2026-10-16. https://dev.to/debashish_ghosal/the-bug-lives-at-the-seam-not-in-the-logic-48j4 — persistence-boundary failure shapes: bytes in JSON, id versus uniqueness, state versus record, foreign-key violation as 500, backup and schema mismatch.
