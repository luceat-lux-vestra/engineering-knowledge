---
title: "An Agent's Tool Registry Is an Authority Surface"
date: "2027-01-02T11:34:00+09:00"
---

# An Agent's Tool Registry Is an Authority Surface

- Status: seed
- Added: 2027-01-02
- Source month: 2026-11

## Summary

Review an agent's tool registry like an API that grants authority — action class, identity, reach, and enforced approval — not like configuration that merely lists capabilities.

## Why It Matters

The model chooses a tool; the tool carries the credential and produces the side effect. Reviewing only prompts and model behaviour therefore reviews the part of the system controlled least. A registry that grows one tool at a time can quietly become an over-privileged service account taking natural-language instructions, even though no single addition looked alarming. This is the authority-side counterpart to [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md): there, code and tests share an assumption; here, the declared tool contract and the authority it actually grants drift apart.

## Core Concepts

- **Action class** — read, write, execute, or trigger something external (send, pay, deploy, delete). These are different risk classes and should be labelled and reviewed differently.
- **Identity** — whose credential the tool runs as: the end user's delegated identity, a shared service account, or the agent's own broad credential. Identity drift — small grants added while debugging — is how a narrow tool becomes an org-wide one.
- **Reach** — what the credential and query surface can actually touch, not what the tool is meant to touch. A read tool whose parameters can reach every record is not a narrow read.
- **Approval enforcement** — where a human-in-the-loop step is enforced. If the approval requirement lives only in the system prompt, it is a polite request, not an approval step; enforcement belongs in the tool layer or gateway, outside the model.
- **Registered disabled** — discovery is not exposure. A newly discovered or generated tool starts disabled until a named owner reviews and enables it.
- **Deny by default** — anything not explicitly permitted is denied, with escalation paths for legitimate actions policy has not caught up with, rather than allow-until-noticed.
- **Parser differential** — two components interpret the same payload differently, so the same bytes pass one verifier and fail another. A JSON schema validates structure; it does not by itself settle authority, uniqueness of identifiers, or canonical representation.

## Authority Accumulates in Settings and Skills, Not Only in Tools

December 2026 accounts widen the surface: authority also accumulates in agent settings files, allowlists, skills, and hooks that nobody reviews with the same care as code — while the model, not the reviewer, decides when they fire.

- **An allowlist is an IAM policy.** A settings file that pre-approves commands, paths, or tools grants standing authority. Review it like a policy document: who can change it, what each entry can reach, and whether entries expire. One December account reports a settings file nobody had reviewed carrying broad allowances, alongside a vendor figure of roughly 93% prompt-acceptance — treat the percentage as a vendor claim, and the unreviewed file as the transferable warning.
- **Deterministic gates at irreversible actions.** Two practitioner experiments make the same point with numbers. A read-only SRE agent was steered by injected log text in 12 of 40 runs; restricting the prompt to trusted fields, defanging untrusted text in outputs, and failing closed brought it to 0 of 40. An agent with delete rights deleted production data in 6 of 30 runs; a deterministic pre-delete check brought it to 0 of 30. In the author's words, the model did not get safer — the system did. Read-only limits action blast radius, not advice blast radius; the gate belongs at the irreversible action, outside the model.
- **Prose is not enforcement.** Deny rules, hooks, and CI checks enforce; instructions in a prompt or playbook request. A vendor playbook account reports auto-mode approval around 89% against roughly 14% for humans in its own study — vendor-measured; the figures compare automated with human approval rates and do not by themselves show human click-through. The mechanism point stands separately: approval that is not reserved, informed, and enforced in the tool layer is not a security boundary.
- **Skills are supply chain.** Malicious agent skills distributed through a public skills registry (roughly 10,000 reported, JFrog's LeaderboardCoup research, corroborated by InfoQ on 2027-01-01) turn "install a skill" into "run unreviewed instructions plus scripts with your agent's authority." Skills need the registered-disabled treatment: provenance, owner review, pinned version, and least authority before enablement.
- **Capability is not permission.** Each agent needs its own identity and revocable, scoped permission (the direction of KISA guidance reported 2026-12-09), so authority can be withdrawn per agent instead of shared and permanent. Automated finder/refuter pairs that auto-approve a large share of changes (41.8% in one reported setup) are a routing policy, and inherit the calibration burden of [outcome-calibrated review](agent-pr-shared-assumption-tests.md).
- **Untrusted text is data, not instruction.** Logs, tickets, tool results, and retrieved documents enter as data with provenance. The defence that held in the experiments above was structural — trusted fields only, defanging, fail-closed gates — not better instruction detection.

## Situation Forms

- **The read tool that reads everything:** a search or lookup tool backed by a broad credential, where reach was never declared or tested with out-of-scope arguments.
- **The unlisted side effect:** a tool documented as a row update that also sends a notification, issues a refund, or queues a later external action. Side effects belong in the tool's contract, as on a public endpoint.
- **Identity drift:** grants accumulate during debugging until the shared service account can do far more than any single tool description admits.
- **Approval in the prompt only:** the model is told to ask first, but nothing in the tool layer refuses an unapproved call.
- **Auto-discovered tools enabled by default:** a crawler or registry sync exposes new tools to agents before any owner has reviewed them.
- **Fabricated facts, no instruction:** a plain data table with no instruction in it steers the agent's recommendation. Instruction detection finds nothing to flag, so the control has to limit the resulting action, not only detect malicious text.
- **Schema-valid, authority-ambiguous:** a payload satisfies the schema while duplicate identifiers or non-canonical representations let two verifiers reach opposite allow/deny decisions.

## Identification Process

1. For every tool, answer four questions in the registry itself: action class, identity, reach, and where approval is enforced. An unanswered question is undeclared authority.
2. Make authority changes visible in the diff: declare the fields on the tool definition, put code owners on the registry and on the handlers and provider-permission definitions behind it, and fail CI when action class, identity, reach, or approval flag changes — or when handler code or provider permissions change in a way that can expand actual reach (a new endpoint, a broader query, a wider credential scope) even though the registry fields are untouched — without approval bound to the current commit or authority diff. Periodic drift comparison only detects such expansion after the fact; it does not block it, so it is not a substitute for this gate. A persistent reviewed label is not enough: a later push can widen reach under an earlier approval, so any change to that diff invalidates the approval and needs fresh review.
3. Test refusal, not only success: call each tool with out-of-scope arguments and assert the call is refused by the tool layer, not merely discouraged by the prompt.
4. Start new tools disabled. Require a named owner to review and enable each one, and treat tool-description changes as security-relevant diffs, because descriptions are instructions to the model — context injection by another name (see [Agent Context Engineering](../concepts/agent-context-engineering.md)).
5. Put a deterministic gate between plan and action: the model proposes a structured action, code evaluates policy, and denial is the default with a visible escalation path.
6. Gate consequential actions regardless of where the suggestion came from. When analysing the data is the task, distrusting the source is not enough; side effects and sending the user somewhere new get a confirmation step.
7. Split validation into layers: schema for structure, semantic verification for reference resolution and canonical form (reject non-canonical representations rather than normalizing them silently), and policy evaluation for allow, deny, or escalate. Shared conformance test vectors keep implementations from drifting into parser differentials.

## Preconditions to Determine

- Which identity does each tool run as, and how does that compare with the authority its description claims?
- What can the tool's parameters reach at the provider, beyond the intended records or actions?
- Is approval enforced in code outside the model, and can the agent route around the gate (direct network path, alternate credential, queued later action)?
- Who owns each tool, and who enabled it? Is there a record, or only a wiki page nothing enforces?
- Do declared authority and actual provider permissions still match, checked periodically rather than only at registry-change time?
- Which representations are canonical, and what happens to duplicates, casing variants, and ambiguous references at each verifier?

## Cases

- In Kyrkos's illustrative identity-drift scenario (labelled illustrative in the article, not an observed production incident), a registry grows tool by tool until the sum is an over-privileged service account; the article's proposed fix was declaring authority on each tool so flipping an approval flag or widening identity cannot pass review unnoticed.
- Uber's MCP Gateway, as reported by InfoQ, separates a registry control plane from a proxy data plane across more than 800 servers and 5,000 tools. Its AutoCrawler generates tools from internal interface definitions and registers each one disabled until the owning team reviews and enables it; authorization is enforced at server and tool level in the gateway. These are the company's reported figures, not independently measured outcomes.
- In a red-team exercise, hardened models flagged instruction-shaped payloads hidden in tool results, yet a plain metrics table with no instruction led all three tested models to recommend an unknown domain. The defence that held was limits on the action, not detection of the text.
- A stress test of an agent-action protocol found a schema accepting an uppercase digest that the runtime silently normalized, and duplicate provenance identifiers that two reasonable verifiers resolve differently — same schema, same policy, opposite decisions. The specification had never said which meaning was valid.

## Confusing Points

- A tool's name, description, and read-only annotation are labels its author controls. They are not permissions; classify by what inputs can reach and what the handler actually does, including anything it queues for later.
- Human approval at registration time is not approval at action time. Both matter: who enabled the tool, and who approves this consequential call.
- Deny-by-default has a real cost: legitimate actions get blocked while policy catches up. Budget for a fast escalation loop instead of loosening rules until the gate is decorative.
- A schema is necessary and insufficient. Structure, semantics, and policy are separate layers; collapsing them into one schema leaves authority ambiguous.
- Approving prompts at scale is not a security boundary. Automated approval rates (roughly 89% in the cited vendor study, against roughly 14% for humans) measure a policy's permissiveness, not human judgment — and neither figure shows whether a person exercised judgment; move enforcement to deterministic gates and reserve human approval for irreversible actions.
- Prompt-injection defence is not only about instructions. Fabricated facts with nothing to detect can still move a decision, which is why action limits outlast detectors.

## Recall

Q. A new tool is added to the registry with a clear description and a read-only label. What four questions decide whether it is safe to enable?
A. What action class is it, whose identity does it run as, what can its inputs actually reach, and where is approval enforced — in the tool layer, or only requested in the prompt?

Q. Why register auto-discovered tools disabled instead of enabling them and reviewing later?
A. Discovery is not exposure. Disabled-by-default fails loudly and cheaply as an enablement request to a named owner; enabled-by-default fails silently as an unreviewed authority grant.

Q. A payload passes JSON-schema validation at two verifiers but is allowed by one and denied by the other. What class of bug is this?
A. A parser differential: the schema settled structure but not semantics — duplicate identifiers, canonical representation, or reference resolution — so each verifier supplied its own meaning.

Q. An agent is read-only, so prompt injection cannot hurt production. True?
A. No. Read-only limits what the agent can change, not what it can persuade a human to change. In one experiment injected log text steered a read-only SRE agent's root cause in 12 of 40 runs; trusted-fields-only input, defanged output, and a fail-closed guard brought it to 0 of 40.

Q. Where does agent authority hide besides the tool registry?
A. Settings files and allowlists (standing pre-approvals — review like IAM policy), installed skills (unreviewed instructions plus scripts — supply chain, registered-disabled until owned and pinned), and hooks/deny rules that may or may not actually enforce.

## Related

- [Agent PRs and Shared-Assumption Tests](agent-pr-shared-assumption-tests.md)
- [Agent Context Engineering](../concepts/agent-context-engineering.md)

## Sources

- Dimitris Kyrkos, "Your agent's tool registry is an API. Stop reviewing it like config.", DEV, 2026-11-23. https://dev.to/cyclopt_dimitrisk/your-agents-tool-registry-is-an-api-stop-reviewing-it-like-config-40op — four questions per tool: action class, identity, reach, approval enforcement.
- Eddy (edbrdi), "Can a plain table hijack an AI agent?", DEV, 2026-11-19. https://dev.to/edbrdi/can-a-plain-table-hijack-an-ai-agent-2pde — fabricated-fact table with no instruction; limits on action rather than detection.
- Leela Kumili, "Uber Builds MCP Gateway to Govern Access to 800+ Servers and 5,000+ AI Agent Tools", InfoQ, 2026-11-02. https://www.infoq.com/news/2026/11/uber-mcp-gateway-ai-agents/ — registry/proxy split, tools registered disabled until owners enable them; scale figures as reported by Uber.
- "Securing Enterprise AI Agents With Policy-as-Code", DZone, November 2026. https://dzone.com/articles/enterprise-ai-agent-guardrails — deterministic gate between plan and action, deny by default, escalation paths.
- Fabio Marcello Salvadori, "A JSON schema is not an AI governance layer", Stack Overflow Blog, 2026-10-28. https://dev.to/fabsalvadori/a-json-schema-is-not-an-ai-governance-layer-3e8d — parser differentials, duplicate identifiers, canonical representation; republished on DEV under CC BY-SA 4.0.
- "I Tested 40 Prompt Injection Attacks on My AWS AI SRE. 12 Worked. Then I Fixed It.", DEV, 2026-12-19. https://dev.to/aws-builders/i-tested-40-prompt-injection-attacks-on-my-aws-ai-sre-12-worked-then-i-fixed-it-1ojl — read-only agent steered 12/40; trusted fields, defanging, fail-closed guard to 0/40.
- DEV, "I gave an AI agent delete rights in my AWS account. It went for prod 6 times.", 2026-12-22. https://dev.to/sarvar_04/i-gave-an-ai-agent-delete-rights-in-my-aws-account-it-went-for-prod-6-times-15d0 — 6/30 production deletions; deterministic pre-delete check to 0/30; "the model did not get safer, the system did." (Article followed via web search; original mail withheld by Gmail verification-code check.)
- DZone, "Your AI Agent's Autonomy Is Set by a Settings File Nobody Reviewed", 2026-12-30. https://dzone.com/articles/ai-coding-agent-permissions — unreviewed agent settings/allowlists as IAM policy; roughly 93% prompt acceptance is a vendor figure.
- InfoQ, "Anthropic Shifts Claude Code Best Practices from Prompt Tuning to Automated Harness Controls", 2026-12-23. https://www.infoq.com/news/2026/12/claude-code-playbook/ — deny rules, hooks, and CI over prose; auto-mode roughly 89% vs human roughly 14% approval in a vendor study.
- 요즘IT, skills.sh malicious skills, 2026-12-31. https://yozm.wishket.com/magazine/detail/4129/ (skills.sh item in the same 요즘IT digest article that also carries the 카카오페이 QA item) — roughly 10,000 malicious skills, JFrog LeaderboardCoup; corroborated by InfoQ, 2027-01-01. https://www.infoq.com/news/2027/01/malicious-skills-infostealer/
- 한빛 데브레터, 2026-12-09, reporting KISA guidance — capability is not permission; per-agent identity and revocable permission; finder/refuter auto-approve 41.8% in one reported setup.
