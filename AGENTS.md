# AGENTS.md

Read the repository-local authorities before working:

- [Portable AI-assisted execution governance](docs/engineering/agent-execution-policy.md): EG-AI-001 (v2) — 3-layer model, authorization, bounded work units, review isolation, replacement-first design, native CI observation, and anti-hardcoding.
- [Recovery and exact evidence](docs/engineering/agent-recovery.md)
- [Knowledge and promotion contract](README.md)
- [Publication and dependency ownership](site/README.md)

EG-AI-001 owns the shared execution lifecycle; recovery owns its durable
state protocol. Knowledge, publication and dependency contracts own their
specific desired state and evidence gates, not alternate execution procedures.
Resolve material conflicts with their owner before dependent work.
Existing policies, code, configuration and tests are audit inputs; replace
obsolete/conflicting structures directly within the authorized work item.
Meet actual correctness, security and explicit external obligations with
independent evidence. Do not invent knowledge relationships, broaden
publication scope, expose private material or infer downstream authorization.

The local policies are self-contained. Central EG-AI-001 provenance appears
in the execution policy; it is not a runtime dependency.
