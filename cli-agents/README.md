# CLI Agents

Code Mode (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`) runs only in an interactive `claude` in a terminal: not in the Desktop app, not with `-p`, not in a subagent. CLI Agents lets a chat use such a terminal session as a worker and see it the way it sees a subagent: the worker's chat in a pane, its tool calls and Code Mode REPL scripts included, and a box to message it.

- **`/cli-agents`** opens the pane on the list of this chat's CLI workers, under a count of how many work, sleep, are done or failed. Each worker is a card: an animated icon, its title, what it is doing, its project and its steps (`3 of 5`). Working ones come first, then those not heard from for a while (asleep), then the finished. Press a card to open that worker, `‹ All agents` to come back.
- **An opened worker** is a chat, opened at its end:
  - **Bubbles.** On the left what the worker says, with the time; on the right what was sent to it, headed by who sent it: the brief and messages from other chats in a quiet colour, what you sent, from the pane or in the worker itself, in a strong one, headed `You`. A message of yours that the worker has not read yet says `sent`; one that was not delivered says `not delivered` and stands after the newest messages. Its own subagents' reports, other mods' prompts and scheduled tasks stand on the right under their names. A slash command with words after it shows as you typed it, a message that is only pictures as `Picture`. The worker's newest four answers (each the last one before something was sent) have the small icon beside them in a pane of 48 columns or more. A brief or another long message shows three lines and a button for the rest.
  - **Tool calls** between two messages are one line, `▸ 2 commands`, with the number of errors in red. Press it for the calls (`Bash: ls -la`, `SendMessage → …`, REPL scripts) with their results. A script's result is what it printed and returned, or its error.
  - **At the end** a card says what the worker is doing, `3 of 8`, with a bar of the steps. `Steps` opens its plan when it keeps one with the Desktop app's plan tool (`✓` done, `▸` in progress, `○` to come). A worker reads as done after each turn, also when it only paused: its steps then stand as it reported them, and only a last one still in progress counts as made. The field under it writes to the worker.
  - **Older messages.** The pane draws the newest 40 messages and pieces of work, and up to 40 more as new ones come; `Older messages` adds 40 with each press. The first prompt, the worker's brief, always stays on top.
  - **Shortened or left out.** Results are cut to about 600 characters, texts, prompts and scripts to about 4,000. System reminders, slash commands with no words after them, `(dispatched #n)` results and the calls that only report (`Poll`, `ToolSearch`, the Desktop app's plan and wrap-up tools, Savvy Progress's step and progress) are left out. A hook's feedback, an interruption and a compaction are one dim line. Of a long transcript the pane keeps about 80,000 characters, at most 2,000 entries, and draws about 230,000 at most, icons and markup included, because the Desktop app does not draw a tree that is too large. That is stricter than the app's own limits: by its code, read and not tried, it counts only text, 262,144 characters in each top-level part, an icon by its description alone, with separate limits for nodes, depth and all data together. Of a very large opened line of calls only the newest show. A `⋯` line says that a part is left out.
  - **The terminal** draws the same chat as text: `▶` heads what was sent to the worker, `●` what it says. In a pane of 20 rows or more the title and the field stay in place while the messages scroll. A worker opened from the list with the keys has the keyboard in its field at once.
- **Icons:** the icon fills with the worker's steps and shows whether it works, sleeps, is done or failed. Every worker of one project has the same icon, light orbs on a subject picked from the project's name until you choose. `Swap icon` in an opened worker offers four styles (light orbs, neon, building blocks, solid signs) and four subjects (cabin, van, document, terminal); the choice is the project's and is kept for later chats. A project is the name of the folder a worker began in, for a worktree the name of its repo; two folders of the same name share an icon. The terminal draws no icons: there the cards have `●`, `✓` or `✕` instead.
- **Language:** Czech when Claude Code's `language` setting is Czech, or when it is not set and the computer's locale is Czech; English otherwise.
- **Message this agent:** the field at the end of the chat sends the text to the worker's session (`$.session.send`), as a peer message, the way SendMessage does. The worker reads it as another chat's message, not as your prompt, so it acts on it within its own permission mode. The pane knows your message again by its text or by this mod's name on it; where neither is there, it is headed by the chat it was sent from. A message that is not delivered has the reason and `Send again` under it, which sends the whole text again; it stays there until that succeeds, or until a `/clear` or a restart of this chat. A worker that hung may read it after all once it goes on: then it is a message like the others. Each worker has a field of its own, so a text you have not sent never stands in another one's.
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
- **The same text sent twice** within a second or two: the worker's `claude` drops the second one, which then stays `sent`.
- **In a terminal** a table in an answer that is wider than the pane breaks. `Transcript ›` may not bring a pane that is open behind another tab to the front: when the keyboard was last in a pane, when there is text in the prompt, or when you press it with the keys. `/cli-agents` does.
- **VS Code and the phones** draw a card, a fold and a button as one line of text, without icons.
- A transcript backlog over 3 MB is read over several seconds. A line still being written shows once it is whole.

MIT, by 4AM.
