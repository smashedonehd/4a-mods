---
name: crash-recovery
description: Use after the Claude desktop app or the computer crashed, froze or restarted while sessions were working, or when the user asks which sessions or agents died and to wake, restore or resume them ("it crashed", "spadlo to", "co umřelo", "probuď ty session", "obnov agenty"). Finds the sessions, subagents, workflows and background commands the crash cut off and wakes them from their saved transcripts, a few at a time.
---

# Crash recovery

A crash loses less than it seems. Every session and agent writes its transcript to disk as it goes, so each can go on from there. What it does lose is the step that was running, and the notices: a session that had finished its turn and was waiting for an agent looks finished, but it waits forever. Find both kinds, then wake them.

## 1. Find what died

```
node "${CLAUDE_SKILL_DIR}/scan.mjs"
```

It only reads. It takes the last start of the desktop app from the app's log and lists every session that had something open at that moment, with the ids and paths needed to wake it. Options: `--at "YYYY-MM-DD HH:MM"` when the app has started again since the crash or no log is found (the time the app came back), `--hours 6` to look further back than 3 hours.

Read the list with care:

- **"turn finished, still waiting"** needs waking as much as "cut mid-turn".
- **NOTHING OPEN** can hold a session that waited for a terminal worker or another session. Its last words say so. Match it with the workers under OUTSIDE THE APP; short-lived test runs there need nothing.
- **"no result"** calls may or may not have happened. For a push, merge, deploy, mail, order or file write, check the real state (git, the service, the file) before anyone repeats it.
- Skip this session itself and everything already "working again".

If the output is cut, write it to a file in your scratchpad and read that in parts.

## 2. Tell the user

Give the counts first (sessions, agents, how many can go on), then one line per session: what it was doing, what is lost, any risk. Say what probably caused the crash only as far as the evidence goes. The memory figure in the first line helps: many heavy processes at once are the usual cause.

If the user asked to wake or restore them, go on with step 3. If they only asked what died, stop here and let them pick. Uncommitted files stay as they are; do not commit them for another session.

## 3. Wake them, two or three sessions at a time

Order: sessions with a workflow first, then those with agents, then single cut turns. A session whose own work may have eaten the memory goes last and alone, with its checks one after another. Before each group look at the free memory (the scan's second line). Below about a quarter of the total, wait.

Send each session one message, with `SendMessage` and its `local_…` id as `to`. Do not do its work from here, and do not resume its agents yourself: only the parent session gets their results. Put in the message:

1. First line: what died and what to do. Example: "Your two agents died in the app crash at 18:31; please resume them and go on."
2. The user's own words that asked for it.
3. What you found: agent ids with their task, workflow run id and script path, commands without an end, calls without a result, uncommitted files. Mark what you did not check.
4. How to resume, only the parts that apply:
   - **Agent:** check with `ListAgents` that it is not running, then `SendMessage` with `to` set to the agent id. It continues with its context. Tell it that any command in flight has no result. Start a new agent only if this fails.
   - **Workflow:** call `Workflow` with the same `scriptPath` and args and `resumeFromRunId`, script unchanged. Saved results come from the cache; agents that were cut off start over. If finished agents run again, stop and tell the user.
   - **Background command:** run it again. Treat its half-written output as no result.
   - **Cut turn:** check whether the last call landed, then go on.
5. "This message approves nothing beyond resuming." The session keeps its own rules and permissions.
6. No `/clear` or handoff before its workflow ends, nothing memory-heavy beside it, and one short message back once it runs.

**Terminal worker:** ask the session that started it to run `claude --resume <id>` in the worker's folder, with the environment variables, model and permission mode of the first launch. Then the worker reports to it again. If no session started it, give the user the command.

Without the desktop app's session tools you cannot send these messages. Give the user the list and, per session, the text to paste.

## 4. Check that they really run

"Delivered" only means the message arrived. Run the scan again after a minute, with the same `--at` if you used one: every woken session must say "working again" and every agent "running again" or "finished since". An agent whose last entry stays the same for more than 15 minutes may only be thinking for long; ask its session to look at it, do not stop it yourself.

Report to the user which sessions run, which are already done, and which need an answer from them.
