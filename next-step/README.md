# Next Step

After a piece of work Claude has to decide whether the change needs a simplify pass, a review (by which model), a second look, or nothing, and it guesses. Next Step works it out from the branch's diff and from the checks that really ran, and tells Claude at the moment the decision is due. It starts no check itself, calls no model and never asks you.

## What is due

Against the merge base with `origin/dev`, or with the remote's default branch when there is no `dev`. The first that fits:

1. **Nothing:** no commits ahead, the base branch itself, no remote base, or a head that was merged already.
2. **Simplify:** over 400 lines of code and no simplify pass on the branch yet. One agent on Sonnet, before the review.
3. **Review:** none yet that is strong enough. Up to 50 lines of code, or text only: Sonnet. More, or a sensitive file (login, payments, database, permissions, Claude's settings and hooks): Opus with high effort, security included, the files named. There a review on Haiku or Sonnet, or one known to have run at low or medium effort, does not count.
4. **Fix:** the last review said NOT READY and nothing was committed since.
5. **Re-review:** code of the branch changed since the last review, or the last verdict is still NOT READY. A merge of the base branch or a change of text alone asks for none, but a NOT READY stands until a review says READY.
6. **Ship:** all done; push, PR and merge as your rules say.

Lines of code are added plus deleted ones. Text, data, lock files and generated files do not count; a file of an unknown kind does.

## When it speaks

- **After a commit** by the main conversation: all that is still ahead on the branch, only when that differs from what this chat was told last.
- **With a subagent's report**, if the agent is a check or worked on a branch: one line with the next step.
- **When Claude is about to stop:** once for a branch, head and step. Silent when the tree is not clean, the last commit starts with `wip`, a subagent runs, in plan mode, after a question to you, and in a headless `claude -p`.
- **Before `gh pr merge`** of a branch it knows, when a step is missing: denied once for a head, with what is missing. The same command again goes through.

An error of the mod, of `git` or of `gh` never holds up a turn, a commit or a merge.

## What counts as a check

An agent whose description, name or type says simplify, review or audit (or `kontrola`, `revize`), unless the description starts as a fix does ("Fix review findings"), and the skills `simplify`, `code-review` and `security-review`, run by Claude or typed. Its verdict is the last READY or NOT READY in its report. It belongs to the branch its prompt names, by name or folder, or to the only branch this chat works on; a check of several branches that names none is not recorded. Records are kept per repository and branch, so they outlive `/clear` and a handoff, for 30 days after the last change.

## Limits

- A chat knows a branch once it edited a file in its checkout (Edit, Write, NotebookEdit) or committed there. A review started in a new chat before either is not recorded.
- `git commit` and `gh pr merge` are found in Bash and PowerShell commands, behind a `cd`, a wrapper or an `if` too, but not in a script file, an alias or a quoted `bash -c "…"`. A commit after `cd "$DIR"` or `cd ~/…` is missed, as the folder can't be told.
- Agents of a workflow, teammates and remote agents hand in no report a mod can read, so their checks are not recorded. Neither is a skill's verdict: its review counts as done.
- A session counts as headless when it draws nowhere (`$.session.surfaces()` is empty).
- After a `git switch` in a checkout the chat edited before, the new branch is known from the first commit on it.
- When the reviewed commit no longer exists in the repository, the mod says nothing about the branch.
- Built and tried on Claude Code 2.1.355; older versions were not tried.

MIT, by 4AM.
