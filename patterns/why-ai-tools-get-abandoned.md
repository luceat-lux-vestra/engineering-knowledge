---
title: "Why AI-Built Tools Get Abandoned"
date: "2027-01-02T11:34:00+09:00"
---

# Why AI-Built Tools Get Abandoned

- Status: seed
- Added: 2027-01-02
- Source month: 2026-11

## Summary

Whether an AI-built tool survives and whether it is worth keeping are different questions: survival turns on something other than memory bringing its owner back, while the balance between time saved and maintenance demanded decides its value — a tool can keep running long after upkeep exceeds its savings, and that still-running tool, not only the abandoned one, is what an audit has to catch.

## Why It Matters

Building a small automation is now cheap, so the decision that matters has moved: not "can this be built?" but "will this still be worth running in four months?" Creation cost is visible and one-time; maintenance cost is recurring and easy to leave out of the original calculation. The result is a growing inventory of scripts, bots, and scheduled jobs whose status nobody knows — some silently broken, some still holding credentials and write access long after their purpose ended. An abandoned tool with authority is also an unowned entry in the [tool authority surface](agent-tool-authority-surface.md).

## Core Concepts

- **Maintenance greater than saved time** — the classic abandonment cause: a dictionary, mapping table, or exception list the owner must keep updating by hand until tending the tool costs more than the task did.
- **Schedule-embedded survivor** — a tool attached to a fixed calendar rhythm (month-end close, weekly report) gets opened because the schedule arrives, not because the owner remembers it exists.
- **Workflow-embedded survivor** — a tool that shortens a process the owner already walks through survives; a tool that must be visited separately, or that adds a communication step, does not.
- **Exception growth** — normal cases run in minutes; each new exception returns work to the owner until the tool is extended. Tools grow by meeting exceptions, and the meeting days are when they cost time instead of saving it. Each absorbed exception is operational learning made concrete — the same dynamic as [Technical Debt as Learning Debt](../concepts/technical-debt-as-learning-debt.md), where learning makes the earlier implementation outdated.
- **Honourable retirement** — not every stopped tool failed. Some finished a one-time mission, and some were superseded by a better system. Classifying the reason matters more than counting survivors.
- **Never born** — a designed-but-unbuilt tool is also inventory: it records a need that was judged, correctly or not, not worth its upkeep.

## Situation Forms

- **The hand-tended dictionary:** a checker built around a list the owner must keep extending; use fades as soon as updating the list feels like the real job.
- **The calendar tool:** monthly or weekly jobs that survive for months because the deadline, not motivation, triggers them.
- **The exception ambush:** a tool that handles the normal path, stops on an unanticipated case, and hands the owner a longer manual session than doing it by hand would have taken.
- **The finished mission:** a bulk conversion that ran for days, completed its one-time purpose, and correctly never ran again.
- **The superseded tool:** a workaround replaced by a proper system; keeping it alive would be the failure, not retiring it.
- **The silent stop:** a scheduled job that broke without alerting anyone, discovered only when someone audits — the dangerous form, because downstream work assumed it ran.

## Identification Process

Audit the inventory instead of guessing. One practitioner audited sixteen inventory entries after four months — fifteen of them built, one designed and never built — and found twelve of the built tools still running; ten of the twelve were attached to calendar schedules. A usable audit table has one row per tool:

| Question | What it reveals |
| --- | --- |
| Did it actually run when it was due, judged against its expected cadence rather than a fixed month? | Alive versus assumed alive; an annual tool idle for two months may simply not be due yet |
| Did its recent runs produce valid output, and would a failure surface? | Running versus running correctly — a scheduled tool can run on time and silently produce wrong output |
| What triggers it — schedule, workflow step, or memory? | Whether survival depends on remembering |
| How much time does it save per run, and how often? | The benefit side, in numbers |
| What upkeep did it demand — dictionary edits, exception fixes, credential renewals? | The maintenance side, in numbers |
| What authority does it still hold? | Whether retirement must also revoke access |
| If stopped or producing invalid output: maintenance, mission complete, superseded, never born, or silently broken? | The retirement class, not just the fact; silently broken — stopped or wrong — is the urgent one |

Then decide per tool: keep, retire and revoke, or fold into the system that superseded it. Re-run the audit on a schedule; a one-time audit decays into the same unknown inventory.

## Preconditions to Determine

- What recurring upkeep does this tool require, and who pays it when the builder is busy or gone?
- What brings the owner back — a calendar deadline, an existing workflow, or only memory and goodwill?
- How are failures surfaced: an alert someone reads, or silence until the output is missed?
- What credentials, tokens, or write access does the tool hold, and what revokes them on retirement?
- Is the task one-time or recurring? A one-time tool should be built to be retired, with its completion recorded.
- What existing system might absorb this, making the tool a temporary bridge rather than a permanent fixture?

## Cases

- In the audit above, the clearest maintenance death was a proofreading checker carrying a hand-built dictionary of 94 common errors. The tool worked; updating the dictionary was the burden, and use faded once tending it outweighed the checking it saved. The builder's own verdict: creation cost was calculated, maintenance cost was not.
- Ten of the twelve survivors were attached to fixed schedules such as month-end closing and weekly reporting; the other two ran on demand inside an existing need. One calendar-attached checker still stopped, so a fixed schedule is a factor that can support survival — neither necessary, as the two on-demand survivors show, nor a guarantee.
- A bulk document converter looked dead in the audit but had completed a one-time conversion of fifteen years of documents over three days. Counting it as abandoned would have misread a finished mission as a failure.
- In a related time-diary account from the same series, exception days inverted the savings: a task normally handled in minutes took ninety minutes when a one-unit mismatch blocked the system, and an unanticipated missing document stopped another tool mid-run, returning an hour and a half of manual work. The tools later absorbed those exceptions — which is precisely the maintenance loop that decides survival.

## Confusing Points

- "Still running" is not the same as "still worth it." A tool can run on schedule while its upkeep quietly exceeds its savings; only the audit numbers separate the two.
- Stopped is not failed. Mission-complete and superseded tools are successes with an end date; treating every stop as failure keeps dead tools alive.
- Saved time disappears from view. Once a tool works, the task shrinks below notice, so the benefit is underestimated exactly when the maintenance bill arrives. Record before/after times while they are still known.
- Building more tools is not the same as automating more work. Each tool is a small liability with an owner, a trigger, and credentials; the inventory, not the count, is the asset.

## Recall

Q. Two tools save the same ten minutes a week. One is attached to the month-end close, the other runs when its owner remembers. Which is more likely alive in four months, and why?
A. The calendar-attached one. Survival depends on a trigger outside memory — a schedule or an existing workflow — not on the maintenance-versus-savings balance: a scheduled tool can keep running long after its maintenance exceeds what it saves, which is why that comparison decides whether it is worth keeping, not whether it survives.

Q. An audit finds a tool that has not run in two months. What must be determined before calling it abandoned?
A. First, whether it was due to run at all: check its expected cadence and continued need, since inactivity alone is not retirement — an annual tool may not have run for two months and still be needed for its next scheduled run. Then, only if it has stopped for some other reason or is silently broken, its retirement class: priced out by maintenance, mission complete, superseded by a better system, never built, or silently broken — an idle tool still needed for its next scheduled run gets no retirement class. Each class has a different action, and silent breakage is the urgent one.

## Related

- [An Agent's Tool Registry Is an Authority Surface](agent-tool-authority-surface.md)
- [Technical Debt as Learning Debt](../concepts/technical-debt-as-learning-debt.md)

## Sources

- "12개 넘게 만든 자동화 도구, 지금도 살아 있을까?" (Are the automation tools I built still alive?), 요즘IT, 2026-11. https://yozm.wishket.com/magazine/detail/3983/ — four-month audit of sixteen inventory entries, fifteen of them built: twelve of the built tools running, ten schedule-embedded, retirement classes including maintenance-priced-out and mission-complete. Practitioner account, one person's inventory.
- "업무 2주를 15분 단위로 쟀더니 AI 지분은 3.4%였다" (Two weeks of work in 15-minute units), 요즘IT, 2026-12-03. https://yozm.wishket.com/magazine/detail/4068/ — same series; exception days inverting tool savings, saved time disappearing from the record.
