# Next Step

After a piece of work Claude has to decide whether the change needs a simplify pass, a review (by which model), a second look, or nothing, and it guesses. Next Step works it out from the branch's diff and from the checks that really ran, and tells Claude at the moment the decision is due. It starts no check itself, calls no model and never asks you.

```bash
claude plugin install next-step@4a-mods
```

## What is due

Against the merge base with `origin/dev`, or with the remote's default branch when there is no `dev`. The first that fits:

1. **Nothing:** no commits ahead, the base branch itself, no remote base, or a head that was merged already.
2. **Simplify:** over 400 lines of code and no simplify pass on the branch yet. One agent on Sonnet, before the review.
3. **Review:** none yet that is strong enough. Up to 50 lines of code, or text only: Sonnet. More, or a sensitive file (login, payments, database, permissions, Claude's settings and hooks): Opus with high effort, security included, the files named. There a review on Haiku or Sonnet, or one known to have run at low or medium effort, does not count, except for its NOT READY: it may object, not approve.
4. **Fix:** the last review said NOT READY and nothing was committed since.
5. **Re-review:** code or a sensitive file of the branch changed since the last review that counts, or a NOT READY still stands. A merge of the base branch or a change of text alone asks for none, but a NOT READY stands until a review that is strong enough says READY.
6. **Ship:** all done; push, PR and merge as your rules say.

Lines of code are added plus deleted ones. Text, data, lock files and generated files do not count; a file of an unknown kind does.

## When it speaks

- **After a commit** by the main conversation: all that is still ahead on the branch, only when that differs from what this chat was told last.
- **With a subagent's report**, if the agent is a check of a branch worked on here or worked on one itself: one line with the next step.
- **When Claude is about to stop:** once for a branch, head and step. Silent when the tree is not clean, the last commit starts with `wip`, a subagent runs, in plan mode, after a question to you, and in a headless `claude -p`.
- **Before `gh pr merge`** of a branch it knows, when a step is missing: denied once for a head, with what is missing. The same command again goes through.

An error of the mod, of `git` or of `gh` never holds up a turn, a commit or a merge.

## What counts as a check

An agent whose description, name or type says simplify, review or audit (or `kontrola`, `revize`), unless the description starts with a builder's verb ("Fix review findings", "Add review page"), and the skills `simplify`, `code-review` and `security-review`, run by Claude or typed. The simplify skill's own helpers ("Reuse review", "Efficiency review", "Altitude review") count as simplify. A review by an agent that itself committed on the branch does not count.

**Verdict:** what the last line that starts with `Verdict:` says first (`Final verdict:`, `Review-Verdict:` and `Verdikt:` too), else the last READY or NOT READY in capitals. A label of an older round (`Previous verdict:`, `Last round's verdict:`) does not count. A review with neither counts as done.

**Branch:** the branch the prompt names, in any repository the mod knows (this chat's folder, the branches it worked on, the records it keeps); else the one whose checkout folder the prompt names; else the one checked out where the agent starts. A prompt that names several, one that is only on the remote, or the base branch's folder is about none, and the check is not recorded. A skill's arguments are read the same way; without a branch in them, a subagent's skill is about the checkout it worked in last, and `simplify` in the main conversation may be about the only branch this chat works on.

**Only reviewed:** a branch no chat here ever edited or committed on gets a record of its review and no more: no next step with the report, none at the end of the turn. The edits a reviewer makes to try things out do not count as work. A branch named by one plain word (`docs`) is recognised only as `origin/docs`, in quotes or after "branch".

Records are kept per repository and branch, so they outlive `/clear` and a handoff, for 30 days after the last change. A merge ends them: later work on the branch is reviewed anew.

## Limits

- A chat works on a branch once it edited a file in its checkout (Edit, Write, NotebookEdit), committed there, or started a check of one that an earlier chat worked on. `/clear` starts that over.
- A prompt that names a pull request only by its number (`Review PR 12`) names no branch, so the check goes to the folder it starts in.
- When the mod reloads or Claude Code restarts while a reviewer runs, that review and its verdict are lost.
- `git commit` and `gh pr merge` are found in Bash and PowerShell commands, behind a `cd`, a wrapper or an `if` too, but not in a script file, an alias or a quoted `bash -c "…"`. A commit after `cd "$DIR"` or `cd ~/…` is missed, as the folder can't be told.
- Agents of a workflow, teammates and remote agents hand in no report a mod can read, so their checks are not recorded. Neither is a skill's verdict: its review counts as done.
- A session counts as headless when it draws nowhere (`$.session.surfaces()` is empty).
- A branch switched outside the chat's shell, in your own terminal, is known from the first commit on it or the next git command that touches branches.
- When the reviewed commit no longer exists in the repository, the mod says nothing about the branch.
- Built and tried on Claude Code 2.1.355; older versions were not tried.

MIT, by 4AM.
