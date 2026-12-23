# CLI Agents

Code Mode (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`) runs only in an interactive `claude` in a terminal: not in the Desktop app, not with `-p`, not in a subagent. CLI Agents lets a chat use such a terminal session as a worker and see it the way it sees a subagent: the worker's transcript in a pane, Code Mode REPL scripts included, and a box to message it.

- **`/cli-agents`** opens the pane on the list of this chat's CLI workers, under a count of how many work, sleep, are done or failed. Each worker is a card: an animated icon, its title, what it is doing, its project and its steps (`3 of 5`). Working ones come first, then those not heard from for a while (asleep), then the finished. Press a card to open that worker, `‹ All agents` to come back.
- **An opened worker** shows its icon large, with its plan beside it when it keeps one with the Desktop app's plan tool (`✓` done, `▸` in progress, `○` to come). Below it the transcript reads like a subagent's view: the prompts in a frame (a message from another chat is headed by that chat's name), Claude's text, each REPL script as code, the tool calls (`↳ Bash: ls -la`, `↳ SendMessage → …`) and their results, shortened to about 600 characters (text, prompts and scripts to about 4,000), errors in red. Left out are system reminders, slash command records, `(dispatched #n)` results, and the calls that only report: `Poll`, `ToolSearch`, the Desktop app's plan and wrap-up tools, and Savvy Progress's step and progress. In a long transcript the first prompt, the worker's brief, stays on top, a `⋯` line says that a part is left out, and the newest rows follow it, as many as the pane draws (about 80,000 characters, at most 2,000 rows).
- **Icons:** the icon fills with the worker's steps and shows whether it works, sleeps, is done or failed. Every worker of one project has the same icon, light orbs on a subject picked from the project's name until you choose. `Swap icon` in an opened worker offers four styles (light orbs, neon, building blocks, solid signs) and four subjects (cabin, van, document, terminal); the choice is the project's and is kept for later chats. A project is the name of the folder a worker began in, for a worktree the name of its repo; two folders of the same name share an icon. The terminal draws no icons: there the cards have `●`, `✓` or `✕` instead.
- **Language:** Czech when Claude Code's `language` setting is Czech, or when it is not set and the computer's locale is Czech; English otherwise.
- **Message this agent:** the box under the transcript sends the text to the worker's session (`$.session.send`), as a peer message, the way SendMessage does. The worker reads it as another chat's message, not as your prompt, so it acts on it within its own permission mode. A line under the transcript says whether it was delivered.
- **From Savvy Progress:** the workers are the CLI rows of [Savvy Progress](../savvy-progress/README.md) (1.9.0 or later), and each such row has a `Transcript ›` button that opens this pane on that worker. With 1.16.0 or later they include the sessions Claude started in the Desktop app with `start_session`. CLI Agents needs Savvy Progress installed.
- **The transcript** is read from the opened worker's own file, `~/.claude/projects/<folder>/<session id>.jsonl`, once a second while the pane is open, only what was added since the last read. Of the other workers only the first 64 KB are read, once, for the project. A worker in any folder is found; a transcript not there yet is looked for again every 10 seconds.

## Starting a worker

A worker is a `claude` in a terminal whose environment names this chat as its parent, as Savvy Progress counts CLI workers. Read this chat's id in its own shell (`echo $SAVVY_PROGRESS_PARENT`), then in a terminal (PowerShell):

```powershell
$env:SAVVY_PROGRESS_PARENT = '<the chat id>'; $env:SAVVY_PROGRESS_TASK = 'Count the files'; $env:CLAUDE_CODE_EXPERIMENTAL_CODE_MODE = '1'; claude -n 'Count the files' 'The task, and: reply to the parent chat with SendMessage when done.'
```

In the Desktop app Claude can start it in a tab of the Terminal panel. The worker shows in Savvy Progress within a few seconds and in `/cli-agents`.

A session that Claude starts in the Desktop app with `start_session` needs none of this: Savvy Progress links it to the chat by itself.

## Limits

- **Not a Background tasks row.** The Desktop app draws Background tasks and their view only for subagents of its own process; a mod can change those rows but not add one. The pane is the mod's own.
- **No launcher.** A mod starts processes with pipes, not a terminal, and Code Mode needs a terminal, so the worker is started as above.
- **Only workers Savvy Progress knows.** A `claude` started in a terminal without `SAVVY_PROGRESS_PARENT` (or with another chat's id) is not listed, nor is a Desktop app session you opened yourself or one in the cloud or on an SSH host.
- **VS Code and the phones** draw a card as one line of text, without its icon.
- A transcript backlog over 3 MB is read over several seconds. A line still being written shows once it is whole.

MIT, by 4AM.
