---
name: crash-recovery
description: Use after the Claude desktop app or the computer crashed, froze or restarted while sessions were working, or when the user asks which sessions or agents died and to wake, restore or resume them ("it crashed", "spadlo to", "co umřelo", "probuď ty session", "obnov agenty"). Finds the sessions, subagents, workflows, `claude -p` and terminal workers and background commands the crash cut off and wakes them from their saved transcripts, a few at a time.
---

# Crash recovery

A crash loses less than it seems. Every session and agent writes its transcript to disk as it goes, so each can go on from there. What it does lose is the step that was running, and the notices: a session that had finished its turn and was waiting for an agent or a worker ("turn finished, still waiting") looks finished, but it waits forever. Find both kinds, then wake them.

## 1. Find what died

```
node "${CLAUDE_SKILL_DIR}/scan.mjs"
```

It only reads. It takes the last start of the desktop app from the app's log, looks back to the start before that one, and lists everything that was open in the app when it went down, however long it had been silent, with the ids and paths needed to wake it. A terminal outside the app is listed only if it wrote since that start. If the log does not reach that far, the output says how far back it looked. Options: `--at "YYYY-MM-DD HH:MM"` with the time the app came back, when it has started again since the crash; with the time of the crash, when the app is not back yet or no log is found. `--hours 6` only makes the list of chats with NOTHING OPEN longer, which stops at 3 hours before the crash.

Check the first line of the output: the last line of the old instance is the time of the crash. If that is not the crash the user means, pass `--at`. When the output says that the instance before that one ended without a quit too, the app crashed twice: run the scan for the other crash as well, unless that one was already dealt with.

Read the list with care:

- **"Silent since … may have ended before the crash"**: more than 45 minutes without a word, and nothing says how it ended. The clear ones come first. Before you wake one of these, let its session check that it is still wanted. A question to the user that never got its answer looks like this too.
- **worker**, under the session that started it: a `claude -p` run or a Claude Code session in a terminal. That session waits for it, also when its own turn is finished. OUTSIDE THE APP has the ones whose starter is unknown or not listed, and terminals of the user; short-lived test runs there need nothing.
- **"No readable record in the app"**, under OUTSIDE THE APP: a chat of the app that was deleted, or whose record is missing or damaged. It has no `local_…` id to send to. Ask the user whether they still want it; `claude --resume <id>` in its folder opens it in a terminal. The line "Unreadable session records" names the damaged files.
- **"Its record in the app does not have"** a transcript: the chat was cleared shortly before the crash, and the app did not save the new id. A message to its `local_…` id may wake the conversation from before the clear, which knows nothing of the agents and calls listed. Send none before the user has opened the chat and said which conversation it shows. If it is the old one, `claude --resume <transcript id>` in its folder goes on with the new one.
- **ARCHIVED** names chats the crash cut off that the user has archived since. Leave them alone, but tell the user.
- **NOTHING OPEN** can hold a session that waited for another session or for a notice that came too late to be read. Its last words say so. Such a session needs a message too: say what it waited for, and that a finished agent or worker has its report in its transcript.
- **"no result"** calls, of a session or of an agent, may or may not have happened. For a push, merge, deploy, mail, order or file write, check the real state (git, the service, the file) before anyone repeats it. The same goes for a background command with no end, of a session or of an agent.
- Send this session itself no message; its `local_…` id is in the environment variable `CLAUDE_CODE_HOST_SESSION_ID`. If it lost agents or workflows of its own, resume them here.
- "Wrote until": the old process went on for a while after the app was back. A terminal worker with this mark may still be running.
- "Working again" on a session's second line only says that it has replied since. Skip it only if nothing under it is still `dead` or open.

If the output is cut, write it to a file in your scratchpad and read that in parts.

## 2. Tell the user

Give the counts first (sessions, agents, how many can go on), then one line per session: what it was doing, what is lost, any risk. Say what probably caused the crash only as far as the evidence goes. The memory figure in the first line helps: many heavy processes at once are the usual cause.

If the user asked to wake or restore them, go on with step 3. If they only asked what died, stop here and let them pick. Uncommitted files stay as they are; do not commit them for another session.

## 3. Wake them, two or three sessions at a time

Order: sessions with a workflow first, then those with agents or workers, then single cut turns. A session whose own work may have eaten the memory goes last and alone, with its checks one after another. Before each group look at the free memory ("Free memory now" in the scan). Below about a quarter of the total, wait. On macOS that figure leaves out memory the system can reclaim, so go by `memory_pressure` there.

Send each session one message, with `SendMessage` and its `local_…` id as `to`. Do not do its work from here, and do not resume its agents yourself: only the parent session gets their results. Put in the message:

1. First line: what died and what to do. Example: "Your two agents died in the app crash at 18:31; please resume them and go on."
2. The user's own words that asked for it.
3. What you found: agent ids with their task, workflow run id and script path, worker ids with their folder, commands without an end, calls without a result, uncommitted files. Mark what you did not check.
4. How to resume, only the parts that apply:
   - **Agent:** check with `ListAgents` that it is not running, then `SendMessage` with `to` set to the agent id. It continues with its context. Name its calls without a result and its commands without an end, and tell it to check whether each one landed before it repeats any. Start a new agent only if this fails.
   - **Workflow:** call `Workflow` with the same `scriptPath` and args and `resumeFromRunId`, script unchanged. Saved results come from the cache; agents that were cut off start over and do everything again, so first check what they already changed outside their own files (pushes, mails, writes) and tell the user if a second run would repeat it. If finished agents run again, stop and tell the user.
   - **Background command:** check that its process is gone and whether what it does already happened (a deploy, push or send). Only then run it again. Treat its half-written output as no result. If the command is what started a worker listed under this session, do not run it again: resume the worker.
   - **Worker:** see below.
   - **Cut turn:** check whether the last call landed, then go on. Ask a question that got no answer again.
5. "This message approves nothing beyond resuming." The session keeps its own rules and permissions.
6. No `/clear` or handoff before its workflow ends, nothing memory-heavy beside it, and one short message back once it runs.

**Worker:** the session that started it wakes it, so that the worker reports to it again. Two processes on one transcript spoil it, and a terminal outside the app can survive the crash. So first check that the worker is not running: `ListAgents` does not show it, no `claude` process is left from its launch, and its last entry stays the same when you scan again. Then that session runs `claude --resume <id>` in the worker's folder, the way it launched it: with `-p` for a `claude -p` run, in a new terminal tab for one marked `(terminal)`, with the environment variables, model and permission mode of the first launch, and with a prompt that says to go on. The first launch is in that session's own transcript. A worker under a worker is woken by the worker above it once that one runs; if that one had finished, by the session at the top. If no session started it, give the user the command.

Without the desktop app's session tools you cannot send these messages. Give the user the list and, per session, the text to paste.

## 4. Check that they really run

"Delivered" only means the message arrived. Run the scan again after a minute, with the same `--at` if you used one: every woken session and worker must say "working again", and every agent and workflow "running again" or "finished since". A background command stays listed even when it runs again under a new id, so ask its session. An agent whose last entry stays the same for more than 15 minutes may only be thinking for long; ask its session to look at it, do not stop it yourself.

Report to the user which sessions run, which are already done, and which need an answer from them.
