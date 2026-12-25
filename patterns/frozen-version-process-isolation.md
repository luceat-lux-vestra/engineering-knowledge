---
title: "Frozen Version Process Isolation"
date: "2026-12-25T16:27:48+09:00"
---

# Frozen Version Process Isolation

- Status: seed
- Added: 2026-12-25
- Source month: 2026-12

## Summary

When an older API spec must continue to be supported, the options divide into an adapter, a multi-module structure, a compatibility service, a separate deployment, a frozen process, and so on, and which one is appropriate is determined by **how preconditions such as version identification, artifact existence, deployment control, data sharing, lifetime, and operational responsibility differ from situation to situation**. This note is not the conclusion of a specific case; it organizes the concerns and decision points that must be determined first in order to choose an appropriate solution.

## Why It Matters

A backward-compatibility requirement usually arrives as a single sentence — "please support the old version too" — but in reality it is a set of options with different costs.

- Adapter layer: old-version translation logic lives permanently inside the current codebase. Changes are made in one place, but old-version behavior is re-verified with every release of the current code.
- Multi-module: module boundaries protect the old-version code inside a single artifact/runtime; modules rebuilt from source are recompiled and re-verified with current dependencies, while a pinned prebuilt artifact can be packaged unchanged (though shared runtime dependencies may still warrant re-verification). It is a freeze by agreement not to change it, not an artifact freeze.
- Separate deployment + gateway routing: isolation is the cleanest and independent deployment is possible, but who can create the port, route, and deployment target runs into organizational boundaries.
- Compatibility service: a small service that translates the old spec into the current spec is built once and frozen. This is one option when no usable old-version artifact exists and none can be reproducibly rebuilt, or when the difference is behavioral enough that translation is cheaper than isolation.
- Frozen process: the old-version artifact is run as a separate process; not rebuilding it preserves its bytes, and the separate process adds runtime/dependency isolation. In return, operational responsibilities such as supervision, resources, health, and logging move.

The core question is not "which architecture is best," but **"in this situation, which preconditions hold, who builds it, who operates it, and how long does the old version live?"** The same requirement has a different correct answer when the preconditions differ.

## Core Concepts

- frozen artifact vs frozen code agreement
- process isolation vs module isolation vs deployment isolation
- version routing identity
- mapping table and unknown-value policy
- expand-and-contract (parallel change)
- strangler fig
- contract test
- process supervision
- readiness vs liveness
- blast radius
- ownership boundary
- sunset condition
- unfreeze policy

## Situation Forms

Even for the same "support the old version" requirement, the solution changes when the form of the situation differs. A combination of the dimensions below makes up the situation.

### Forms of Version Structure

- Single old version: only the current version and the immediately previous version coexist. The simplest case.
- Multi-stage progressive versions: several generations of the spec are alive at the same time. Older ones tend to carry less traffic, and the removal order becomes part of the design.
- Version per tenant: the spec version differs by client/tenant. Version identification is coupled with tenant identification.
- Version per region/organization: the spec splits by region or organizational unit. The mapping follows the organizational structure.
- Version per environment: the number of environments on the client side and on our side differ. An environment correspondence table is needed.
- Indefinite coexistence: there is no plan for the old version to disappear. This is not temporary compatibility but a permanent API problem.

### Forms of Spec Difference

- Additive: field additions, optional extensions. Usually absorbable at the same endpoint; a compatible additive change may need no version identification or routing if one handler can honor both contracts.
- Format: differences in names, types, encoding, and date/amount representation. Often solved with a translation layer.
- Error semantics: differences in the error-code scheme and in how failures are expressed. Translatable, but if the client depends on errors, contract tests become important.
- Auth: differences in authentication method or authorization rules. Often not solvable by translation, and a security review is needed.
- Behavior: differences in business rules, state transitions, and calculation methods. This is where isolation earns its keep.
- Protocol: differences in synchronous/asynchronous interaction, streaming, and callback methods. The unit of routing itself changes.

### Operational Forms

- Artifact exists / does not exist; reproducible / not reproducible
- Deployment control: full / partial / none
- DB shared / separate; owner of schema changes and its lead time
- Scale and trend of old-version traffic (decreasing / steady / increasing)
- Old version reproducible / not reproducible in a test environment

## Identification Process

Version identification and lifetime cannot be decided by our side alone. The process of determining the following together with the client (and the decision-makers around it, such as its dev team and consultants) is itself part of the design.

### Stakeholders and the Decisions They Own

Both sides have PM/PMO and other roles, and the same job title on opposite sides does not own the same decision. Before discussing solutions, identify who is actually at the table on each side and which decision each stakeholder owns; an agreement reached with someone who does not own that decision is not yet an agreement.

Client side:

- **Client dev team** — which spec versions are actually in use, what identifier their requests can send, whether the old version can be reproduced in their test environment, and whether and when they can migrate. They own the technical feasibility of lifetime/migration on the client side.
- **Client PM/PMO** — the lifetime/migration commitment itself: how long each version must live, the migration schedule, priority against other work, and the client-side schedule/cost of upgrading. They own agreeing to a sunset condition.

Our side:

- **Backend** — version identification and routing design, the adapter or compatibility implementation, and contract tests. They own the technical feasibility of identifying and serving each version.
- **Infra/platform** — deployment control: the start script, deployment package contents, ports, gateway routes, process execution policy, and the lead time for each. They own whether a separate deployment, route, or process is possible at all.
- **DBA** — schema changes: who changes the schema, the expand-and-contract sequencing, and the lead time per step. They own whether a shared database can evolve without breaking the frozen version.
- **Security** — auth differences, whether an identifier can be trusted or used to impersonate another version or tenant, and the security patch policy, including the criteria and approval for unfreezing a frozen artifact.
- **Our PM/PMO** — schedule/cost on our side, scope, recording the lifetime/migration agreement, coordinating cross-team lead times, and enforcing the sunset once its condition is met.
- **Support/operations** — incident response: supervision, alerting, health reporting, log collection, runbooks, and rollback. They own whether the compatibility mechanism can be operated, not just built.

Consultants are classified not by title but by contract and decision authority:

- **Client-hired consultants** speak for the client only within the authority the client has delegated to them; verify whether they can commit the client to a lifetime, migration date, or cost.
- **Consultants hired by our side** advise our side; they cannot commit the client to anything, however senior their title.
- **Independent consultants** (jointly engaged or third-party) have exactly the authority their engagement defines — often to assess or recommend, not to decide for either side.

For every item below, record not only the answer but also which stakeholder owned that decision. If the owner is absent or the authority is unclear, record the item as undecided rather than treating an informal opinion as a commitment.

1. **Version inventory**: the list of live spec versions and the list of clients/groups using each version. Does spec documentation or real request/response examples exist for each version?
2. **Identifier agreement**: how a request announces its version. Can an already-existing identifier (header, client ID, etc.) be used, or must a new identifier be agreed on? Can the identifier be verified, or must it be trusted?
3. **Source of truth for the mapping**: who supplies and who maintains the mapping from identifier to spec version? If the existing mapping has no spec information, where is it added, and by whom?
4. **Unknown policy**: how an identifier not in the mapping is handled (rejection with an error contract, or a default version), and what action the client takes in that case.
5. **Asynchronous and stateful paths**: how version information is preserved across batch, callbacks, webhooks, sessions, and streaming.
6. **Test correspondence**: the correspondence between the client-side environments/groups and our test environments. Is there a path to verify old-version requests before production?
7. **Lifetime and migration**: when each version disappears, whether there is a convergence plan, and what the removal condition is and who the decision-maker is. If there is no plan, state explicitly that support is permanent.
8. **Recording the agreement**: record the results above as a version matrix (identifier × spec version × environment × lifetime) and have both sides confirm it. Without this matrix, there is no input for implementing routing.

Items that produce no answer in this process are recorded as undecided, not as assumptions. Distinguish whether an undecided item blocks choosing a solution, or whether it can still be determined after the solution is chosen.

## Preconditions to Determine

The items below are inputs to choosing a solution. Because the answer to each item differs by situation, choosing an architecture before determining the answers means the whole design collapses when a precondition changes.

### 1. How Is the Version Identified?

First ask whether processing must differ by version at all: a compatible additive change (for example, an optional field with a default) can be served by one handler with no version identification or routing. Identification is required only when handling or routing must differ, and routing is then possible only if the server can tell which spec version a request belongs to.

- Identifier candidates: URL path, header, client ID, tenant/group ID, certificate, source address, etc. Which identifiers already exist, and which must be newly agreed on?
- Can the identifier be verified, or must the value sent by the client be trusted? If it cannot be verified, how is the failure of a wrong identifier being routed to the wrong version detected?
- Is the identifier tied to authentication? If a client can impersonate another version or another tenant with a single identifier, routing becomes an authorization-bypass path.
- When a mapping is needed: where does the mapping from identifier to spec version live (configuration, DB, code)? If the existing mapping has no spec information, who supplies that value, and where is it added? Is a schema change needed, or can it be derived from existing fields?
- Unknown-value policy: when an identifier not in the mapping arrives, is it rejected or sent to a default version? If rejected, how are the error message and error code designed so the client can act on them? If sent to a default, how is the risk of a wrong request being silently processed incorrectly detected?
- Asynchronous paths (batch, callback, webhook, queue) can lose the request header. Does version information travel with the job/callback metadata?
- Stateful sessions, WebSockets, and streaming may not be served by request-level routing alone. Is connection-level stickiness needed?

### 2. Does an Artifact Supporting the Old Version Exist?

- It exists and is runnable: the ideal case for a frozen process.
- It exists but its runtime environment is gone: whether the old runtime, OS libraries, and configuration format work in the current environment must be verified. Freezing the artifact does not guarantee freezing the runtime.
- No usable stored artifact: before requiring a new implementation, check for a reproducible rebuild from a past commit, tag, or CI run (see below). Only if there is neither a usable stored artifact nor a usable rebuild that meets the chosen freeze criterion (bytes or verified behavior) must someone implement the old spec at least once, as a frozen compatibility service or an adapter. If the freeze criterion is byte identity, no behavioral replacement satisfies it unless a usable byte-identical artifact exists: recover the original bytes and, if they cannot run, restore their execution environment, or explicitly agree to change the criterion to verified behavior before recommending a compatibility implementation.
- Can the artifact be rebuilt? Is the build reproducible from a past commit, are build outputs archived, and who retrieves them by what path?
- Validity of internal configuration: if configuration is included inside the artifact, are those values (endpoints, credentials, logging paths, etc.) still valid today? Can they be overridden with external configuration or system properties, or not?
- Permitted scope of partial change: is it allowed to leave the application code untouched and change only non-functional configuration such as logging settings? If allowed, which approach preserves provenance: manually modifying the artifact, or branching from a past commit and rebuilding through CI?

#### Ways to Rebuild an Old-Version Artifact

Most teams can rebuild an old-version artifact from git history. There are several methods, each with different preconditions.

- **Use an archived artifact**: if a past build output remains in artifact storage, use it as is. This is the strongest freeze, but the retention period and integrity (checksum) verification are preconditions.
- **Branch from a past commit**: find the commit corresponding to the old spec in the git log, create a branch from that commit, and have CI build it. Layering only non-functional changes such as logging settings on this branch also leaves review and provenance.
- **Tag-based build**: if a release tag exists, check out that tag and build. The precondition is that the tag matches what was actually deployed.
- **Manual CI execution (workflow_dispatch, etc.)**: if CI supports manual execution specifying a branch/tag/commit ref, a specific commit can be built without a separate branch. However, the result differs depending on whether the workflow definition itself is the one from that commit or the current one.

Traps in rebuilding:

- **Era gap in the CI definition**: the workflow at a past commit may reference action versions, runner images, and secret names that are now end-of-life. Conversely, building past code with the current workflow changes the build method, so the output may differ from the original.
- **Dependency availability**: libraries at past versions may have disappeared from the repository, or internal repository policy may have changed.
- **Runtime version**: is the JDK/runtime version the past code requires present in the current build environment?
- **Artifact name collisions**: does the rebuilt old-version artifact get uploaded under the same name/path as the latest artifact and overwrite it? A version-distinguishing name and storage location are needed.
- **Reproducibility verification**: verify with contract tests that the rebuilt output behaves the same as the original. Byte-level identity usually cannot be expected, so state explicitly whether the freeze criterion is bytes or behavior. See [Reproducible Builds](../concepts/reproducible-builds.md) for the build inputs that can affect the result.
- **Configuration validity**: also check whether the configuration inside the artifact is still valid in the current environment and whether it can be overridden.

### 3. Who Controls Which Piece of Deployment?

Control is not one lump. The start script, the contents of the deployment package, the container manifest, the process execution policy, and the gateway route can each have a different owner. Which piece you control decides where isolation can live (see [Deployment Convergence and Isolation](deployment-convergence-and-isolation.md)), and state held by the infrastructure rather than the application bounds what the application can work around (see [Infrastructure State Boundaries](infrastructure-state-boundaries.md)).

- Can the start script be changed? If not, is a variant possible in which the main application spawns the child process and also takes on supervision?
- Can an artifact be added to the deployment package? If only a single artifact is allowed, is embedding the old-version artifact inside it and extracting it at runtime worth considering, and is that complexity worth bearing?
- Can a separate directory, a separate port (including localhost), or a separate deployment be created? Whose work is each, and what is the lead time?
- Is running a child process allowed? Do security policy, process-count limits, or execution permissions block it?
- Environment mapping: how do our environments (dev/stg/prd, etc.) correspond to the client-side groups/versions? In which environment should the old-version process run?
- Change frequency and procedure: when the old-version artifact must change (security patch, configuration fix), what procedure and lead time does it go through? If change is expensive, changes must be batched.

Organizational boundaries often determine the answer before technical superiority does. If the technically best design is blocked by another team's schedule, a second-best option under our control may be better. Conversely, if the complexity of a workaround design is large, attempting organizational coordination first may be the cheaper solution.

### 4. Is Data Shared?

- Shared DB: regardless of the routing method, expand-and-contract migration is essential. The combination of frozen code and an evolving schema is the most common breakage path. Column renames/drops are not done in one step; they go through the stages of add → transition → remove, with both representations kept synchronized during transition, including writes from the frozen process (dual-write, trigger, view, or another compatibility layer). Contraction is gated on the frozen consumers: retain the old column/interface until every dependent frozen reader/writer has retired, migrated, or gained a compatibility layer — removing it earlier breaks unchanged frozen SQL, and an unsynchronized frozen writer leaves the new representation stale.
- Owner of schema changes and lead time: who changes the schema, and how many days does one change take? A migration with several stages must be calculated by multiplying that lead time accordingly.
- Separate DB: schema coupling disappears; the easiest case.
- Shared cache, queue, and file storage receive the same question. If the key format or message format the old version uses changes, the frozen process breaks.
- If both sides write the same data, concurrency rules are also needed. The old version's transaction boundaries can conflict with the current version's invariants.
- If logs are written to a DB, check whether the log table schema has changed since the old version's era. The old version inserts with the old column set.

### 5. Scale and Lifetime

- Number of live versions: if few, process-per-version is simple. If many, supervision, memory, and patch costs grow linearly, and an adapter + contract tests + sunset program may be better.
- Scale of old-version traffic: small, shrinking traffic and large, permanent traffic call for different designs. If it is permanent, treat it not as "temporary compatibility" but as a permanent second API, with its own SLO and budget.
- Lifetime and sunset: do all clients eventually converge on the latest spec, or does the old version remain permanently? Were the removal condition (a sustained period of zero traffic, migration completion, etc.) and the removal decision-maker agreed on at the start? Without them, compatibility mechanisms accumulate forever.
- Depth of the spec difference: if it is at the level of field additions/renames/defaults, an adapter or content negotiation may suffice. If it is at the behavior level (business rules, authentication method, error semantics, state transitions), isolation earns its keep.
- Decision-maker: with whom must the lifetime and migration schedule be agreed (client, consultant, internal organization)? Without that agreement, no solution can be known to be temporary or permanent.

### 6. To Whom Does Operational Responsibility Move?

Building a compatibility mechanism and operating it are different costs.

- Supervision: if the old-version process dies, who restarts it and who receives the alert? The state where main health is green but only the old version is dead is the worst failure mode. Does health reporting include the old version's state? Waiting on or health-coupling to the frozen process couples the two versions' availability, the failure-coupling side of [Deployment Convergence and Isolation](deployment-convergence-and-isolation.md).
- Resource budget: several processes share the existing memory/CPU limits. Has the combined usage been measured under load? When a limit is hit, which process dies first (the scope of an OOM kill), and does CPU throttling slow everything down together?
- Graceful shutdown: on deployment/shutdown, do all processes drain in-flight requests? To whom is the termination signal delivered, and what is the grace period? Does an orphan process remain holding a port and block the next deployment?
- Rollback: can only one side be rolled back? Is version pairing (the combination of main and old version) managed explicitly?
- Artifact provenance: can the frozen artifact's checksum be recorded so that "it has not changed" can be verified?

### 7. Logging

In multi-process setups, logging is not a side matter but a design item. In particular, a frozen old version may not allow even its logging configuration to be changed.

- Collection path: what does the log collector collect (stdout, a specific file, journald, etc.)? A log written to a location that is not collected is the same as no log.
- Risk of sharing the same file: if two processes write to the same log file, line interleaving occurs. Small events usually interleave as complete lines, but this is not guaranteed, and another process's lines can be inserted into the middle of a large stack trace.
- Rolling appender race: if two processes share daily/size rolling, they compete over rename/compress/delete at rollover time. Size-based rolling is also hard to predict in timing. This is not a rare edge case but a scheduled race that happens at every rollover.
- Separation methods: a separate directory, a separate file path override, specifying external logging configuration, rebuilding the old-version artifact with only its logging configuration changed — the possible method differs by situation. Hard-coded configuration can block overrides.
- Pipe deadlock: if child output is received through a pipe and not drained, the pipe buffer fills and the child blocks.
- Correlation: common fields such as timestamp (including timezone), level, service/version, pid, trace ID, and request ID, plus trace/request ID propagation between processes, are needed to follow a single request.
- Duplication and sensitive information: if the proxy and the child each log the same error, it is counted twice. Check that old-spec payloads or credentials are not left in logs under old masking rules.
- Supervision events: who logs child start/exit/restart/readiness failure? Without this log, tracing the cause of an old-version incident is impossible.
- Changing levels: during an incident, can the old version's log level be raised, and does it require a restart?

### 8. The Conflict Between Security Patches and Freezing

A frozen artifact will someday contain a vulnerable library. "Never change it" and "patch it" conflict, so the policy is decided before an incident.

- At what severity is it unfrozen?
- Who approves it?
- After patching, how is preservation of old-version behavior proven with contract tests?
- How is the patched artifact re-frozen as the new frozen version?
- Who bears the cost of the patch work itself (the chore)?

### 9. Verification and Test Environments

- Contract tests: are old-spec request/response pairs pinned as golden tests to verify that behavior is the same even when routed through the mechanism?
- Traffic replay/shadow: can real old-version requests be replayed for comparison? Sanitizing personal data is not enough: replay must not repeat real side effects. Against shared production dependencies, allow only operations verified to have no relevant side effects; run every mutating request — idempotent or not, since replaying a historical write can overwrite a newer legitimate update — only against an isolated data store with external effects (notifications, queue publications, downstream calls) stubbed or suppressed.
- Kill test: has the old-version process been killed to verify that restart/alert/health reporting works?
- Test environment correspondence: is the old-version mechanism needed in each of the internal test, client test, and production environments? A compatibility mechanism that works only in production is an unverified mechanism.
- Load measurement: have combined resources, startup time, and proxy latency overhead been recorded?

## Cases

- Usable old-version artifact exists (or a usable reproducible rebuild meeting the freeze criterion) + version identifiable + few versions: a frozen process is simple. If the DB is shared, expand-and-contract is also needed.
- Usable old-version artifact exists (or a usable reproducible rebuild meeting the freeze criterion) + separate DB: frozen process; the easiest case.
- A separate deployment is organizationally possible: gateway routing gives the cleanest isolation.
- A separate old-version implementation is needed and no usable old-version artifact and no usable reproducible rebuild meeting the freeze criterion: build a compatibility service and freeze it, or use an adapter. The old version must be implemented once. A release commit whose rebuild is usable in the target environment and meets the freeze criterion needs no new implementation; a rebuild that merely compiles but cannot run does not qualify. Exception: if byte identity is the criterion, a behavioral replacement does not satisfy it without a usable byte-identical artifact — recover the bytes and restore their execution environment if needed, or explicitly change the criterion first.
- Spec difference at field level: adapter or content negotiation. A second process may be overkill.
- Spec difference at behavior level: frozen process or compatibility service. Behavior branching inside the current code becomes permanent complexity.
- Many versions: adapter + contract tests + a migration/sunset program. Process-per-version grows operationally in a linear fashion.
- Old-version traffic is permanent: treat it as a permanent second API. Its own deployment, SLO, and budget.
- The client can upgrade within a deadline: parallel change (expand-migrate-contract) and a sunset with a date. Compatibility is a bridge, not a residence.
- Version not identifiable and handling must differ by version: stop. Agreeing on an identifier precedes routing design. A compatible additive change that one handler can serve needs neither an identifier nor routing.
- No deployment control: an application-internal solution (multi-module, adapter) is the only option. If control is partial, that piece determines the design.

Decision order:

1. Can one handler honor both contracts (for example, a compatible additive change)? If so, no version identification or routing is needed. If handling must differ, can the version be identified per request/job? If not, agree on that first.
2. If a separate old-version implementation is needed, is there a usable artifact supporting the old version, or a usable reproducible rebuild that both runs in the target environment and meets the freeze criterion? Byte identity alone does not satisfy the freeze requirement if the artifact or rebuild cannot run. If neither, build the compatibility once or use an adapter — unless byte identity is required without a usable byte-identical artifact, in which case recover the bytes and restore their execution environment if needed, or explicitly agree to change the freeze criterion before any behavioral replacement.
3. If distinct version handling is needed, what are the version count, traffic, and lifetime? If few and short, a frozen process; if many and permanent, an adapter or a permanent API.
4. Which piece of deployment is controlled? That answer determines the set of possible solutions.
5. Is the DB shared? If shared, expand-and-contract and schema-change lead time enter the design regardless of routing.
6. Who bears operational, logging, patch, and test responsibility? A solution without an answer to this is not a complete solution.

## Confusing Points

- "Frozen" conflates three separate properties. Artifact immutability means the bytes do not change; an unchanged published artifact can in principle run inside the current runtime if its dependencies allow, so byte stability alone does not require a separate process. Runtime/dependency isolation is what a separate process or deployment provides; shared dependencies affect runtime behavior, not the artifact bytes. Recompilation is a property of the build arrangement (for example, a multi-module build recompiles old code with current dependencies), not of freezing itself. State which of the three the requirement actually demands.
- A multi-module structure protects old-version code, but a dependency upgrade can break the old version, and there is a re-verification cost at every release.
- An adapter has a single point of change, but old-version behavior carries regression risk with every change to the current code.
- Freezing does not eliminate maintenance cost; it changes its form. Code-change cost moves to supervision, resource, logging, and patch-policy cost.
- A conclusion derived in one situation must not be carried over to another as is. If the answers to the preconditions differ, a different solution fits the same requirement.

## Recall

Q. What is the difference between multi-module and multi-process?
A. Multi-module protects with module boundaries inside a single artifact/runtime; modules rebuilt from source are recompiled and re-verified at every release, while a pinned prebuilt artifact packaged unchanged is not recompiled, though shared dependencies may still require re-verification. Multi-process runs the artifact as a separate process, giving runtime/dependency isolation; byte-level freezing comes from not rebuilding or replacing the artifact, which is a separate property.

Q. What must be determined first before choosing a solution?
A. Whether one handler can honor both contracts; if not, how a request identifies its version, and, when a separate old-version implementation is needed, whether a usable old-version artifact exists or can be reproducibly rebuilt. If identification or the artifact path has no answer, agreement comes before design.

Q. What is essential when sharing a DB?
A. Expand-and-contract migration and calculating schema-change lead time. A new schema change must not break old-version queries.

Q. What happens if two processes share the same rolling log file?
A. Line interleaving usually happens as complete lines but is not guaranteed, and the rename/compress competition at rollover is a race that occurs every time. Separating the files is the principle.

Q. Does no infra change mean no operational responsibility?
A. No. Supervision, resources, health, logging, and patch policy move to the application side.

## Related

- [Deployment Convergence and Isolation](deployment-convergence-and-isolation.md)
- [Infrastructure State Boundaries](infrastructure-state-boundaries.md)
- [Progressive Delivery for Foundational Platforms](progressive-delivery-for-foundational-platforms.md)

## Sources

- Martin Fowler, *Strangler Fig Application*
  <https://martinfowler.com/bliki/StranglerFigApplication.html>
- Danilo Sato / Martin Fowler, *Parallel Change*
  <https://www.martinfowler.com/bliki/ParallelChange.html>
- A pattern note derived from a generalized design discussion. It does not describe the case of a specific organization or system, and no actual prototype verification has been performed yet.
