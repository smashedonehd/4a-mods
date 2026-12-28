# Next Step

After a piece of work Claude has to decide whether the change needs a simplify pass, a review (by which model), a second look, or nothing, and it guesses. Next Step works it out from the branch's diff and from the checks that really ran, and tells Claude at the moment the decision is due. It holds back `gh pr merge` until the checks are done or you let it through. It also has Claude name the model of each subagent by the kind of work, and, where the project has tests, start a fix of logic with one that stays (0.4.1). If you set them, it also runs your project's own tests when Claude is about to stop (0.4.0). It starts no simplify pass and no review itself, calls no model and never asks you.

```bash
claude plugin install next-step@4a-mods
```

## What is due

Against the merge base with `origin/dev`, or with the remote's default branch when there is no `dev`. Where the branch has no history in common with those: with its own upstream, else with that of the main checkout, also after that one has moved on to another branch, unless that has an upstream of its own that shares history with it. The first that fits:

1. **Nothing:** no commits ahead, the base branch itself, no remote base, or a head that was merged already.
2. **Fix:** the last review said NOT READY and nothing was committed since. The order also repeats the rule on [tests of fixes](#tests-of-fixes).
3. **Simplify:** over 400 lines of code that no simplify pass has seen; before the merge of a branch over 400 lines, over 200 of them. One agent on Sonnet, before the review, which commits its own changes. It compares what is new with the whole project, uses what is there already, edits only this branch's code and reports what older code would need.
4. **Review:** none yet that is strong enough. Up to 50 lines of code, or text only: Sonnet. More, or a sensitive file (login, payments, database, permissions, Claude's settings and hooks): Opus, security included, the files named. There a review on Haiku or Sonnet does not count, except for its NOT READY: it may object, not approve. On a branch with sensitive files a review without a verdict does not count either. The order also asks for tests that fail when the code is broken, for running it twice, interrupted, with a missing value and with a lot of data, and for trying real data; and Claude is to see the change running first.
5. **Re-review:** a NOT READY still stands, until a review that is strong enough says READY; or since the last review that counts a sensitive file of the branch changed, or more than 50 lines of its code did.
6. **Ship:** all done, or you let it through; fix the small findings that are left, again with the rule on tests, then push, PR and merge as your rules say. A fix of over 50 lines, tests included, or in a sensitive file, needs one more look by the same reviewer.

READY means that nothing of medium weight or worse is open. Small findings are listed and fixed before the merge without another round, also when the fixes take a branch that Sonnet reviewed over 50 lines.

**During the work or before the merge:** 400 lines are a piece of work. A simplify pass, a first review or a re-review that more than that waits for is due before Claude goes on. This holds for the step that is named when only one behind it is that large, too. Anything less is due when the work is finished. So 50 changes of 50 lines get five passes and five reviews on the way and one of each at the end.

**New since the last pass** is counted from the pass's own last commit, so what it rewrote asks for no other one. Neither do fixes after a review: the lines changed between a NOT READY and the next verdict are left out, unless one such round is over 400 lines itself.

**After a merge of the base or a rebase** a file does not count as changed when only the base changed it: the branch's own diff of it, with three lines around each change, is what it was.

Lines of code are added plus deleted ones. Text, data, lock files and generated files do not count; a file of an unknown kind does.

**On a long-lived branch the notes count only what is new.** Nobody goes over 30,000 lines at every turn. A branch that is over 5,000 when a chat here first works on it, with no simplify pass on record, gets a start: the time of that first work. So does one that can only be compared with an upstream, where work is collected and pushed. The notes count the commits written since, by their author date, so the start holds over `/clear`, new chats, restarts and a rebase; a merge by `gh pr merge` moves it on. New work gets its simplify pass and its review by whole pieces of 400 lines, and the order names the range. Less than a piece is worth no word there, since such a branch may never be merged, unless a sensitive file waits for its review or a review said NOT READY. The notes leave out what a merge brings in or changes itself, and a single commit of over 5,000 lines, except for its sensitive files; they name such a commit. What waited before it still waits. Only a look that goes on from a check of all of the branch is ordered with all that came since, merges too, and with the range that makes it count for all of it again. A branch that grows over 5,000 lines while chats here work on it gets no start; one that 0.3.0 watched does, as its record does not tell the two apart.

**A merge is judged by all of the branch,** a long-lived one too: where the count begins may keep a note back, but lets no merge through. A check that was asked about no more than what is new does not count there, except for its NOT READY. So the first merge of such a branch waits for one simplify pass and one review of all of it. The denial says so and gives what their prompts have to name: the range, as `origin/dev...feat/x`, and the folder of the checkout, since a branch called `master`, `main` or `dev` is known by nothing else. Whether a check is about all of the branch is told by that range alone. A prompt that names it but asks for less counts for all; one with `dev...feat/x` or `origin/dev..feat/x` counts for what is new only and costs one more round. A reviewer that went over all of it once may then look at a fix alone. One that saw only what was new may not: after its NOT READY the denial asks for the fix and for a review of all of it, or for a look at everything since such a review where there was one. When nobody is to go over that much, letting it through is up to you (below).

Checks of what is new are enough where there never was more to see. For that the branch must have been all new at its start: the start came with a merge by `gh pr merge`, or at a first look that had nothing but an upstream to compare it with and found no older work. And no look since may have found work from before the start (what was merged last aside), a merge, or a commit of over 5,000 lines, nor may a check of what was new have run over the merge it started with. Once one has, that holds until the next merge by `gh pr merge`: a squash, a rebase or new dates do not make the branch all new again. One that got its start for its length is not all new before such a merge, nor is one whose record does not say.

## When it speaks

A step is told in full once. After that this chat reads only what is still missing, and of a finished branch nothing more.

- **After a commit** by the main conversation: the step that is due, unless this chat was told the same last. A step that has grown over 400 lines is told again, as one to do before going on. In a checkout that cannot be compared, as there is no `origin/dev`, no default branch of `origin` and no upstream that shares history with the branch, that is said once in a chat for each repository; no check is asked for there and no merge held back. Without anything on a remote the mod is silent.
- **With a subagent's report**, if the agent is a check of a branch worked on here or worked on one itself: the step that is due, unless told already.
- **When Claude is about to stop:** once for a branch, head and step, a few words when the step was told before. What can wait for the merge, after an earlier pass or a review that did not refuse, is told once and not at every new commit; on a long-lived branch so is every step. Silent when the tree is not clean, the last commit starts with `wip`, a subagent runs, in plan mode, after a question to you, and in a headless `claude -p`. Red tests come first (0.4.0, below): the step is told once they are green.
- **Before `gh pr merge`** of a branch with a record, from any chat and folder, when a step is missing: denied, each time, with what is missing.
- **After a merge** by `gh pr merge`: once, to get the change to where it is really used and to check there that it works.

An error of the mod, of `git` or of `gh` never holds up a turn, a commit or a merge.

## Your tests at the end of a turn

New in 0.4.0, and off until you set it. A bug that was fixed with a test cannot come back unseen when all kept tests run after every piece of work, and in a project without CI nothing else runs them.

- **`/next-step tests npm test`**, typed in a chat of the project, sets the command for that repository and all its worktrees. `/next-step tests` shows it, `/next-step tests off` removes it. Only you can set or remove it, by the same rule as `/next-step skip` below. The mod never guesses a command and reads none from the repository: it runs outside Claude's permission prompts, so take one that touches no real data.
- **`{dir}` in the command** (`/next-step tests claude plugin test {dir}`) stands for the nearest folder above a changed file that holds `.claude-plugin/plugin.json`, `package.json` or `pyproject.toml`. The command then runs once for each such folder, still from the root of the checkout. A changed file in no such folder starts no run. Neither does a folder with a space in its name or in that of a folder above it in the checkout, or with anything else there but letters, digits and `_ . , + @ -`, as a shell could read a command in it: that counts as no result (below). A project folder without tests is red when its runner says so: `npm test` without a `test` script, pytest that finds none. Without `{dir}` it runs once.

**When:** Claude is about to end its turn, and since the last green run this chat or its subagents changed code: with Edit, Write or NotebookEdit, or in a commit of theirs. It does not matter whether that is committed, on which branch it is or whether there is a remote. The run happens in the checkout where the files are.

- **Green:** not a word to Claude.
- **Red:** the stop is held, and Claude reads the command, the names of the failed tests and the end of the output (up to 30 lines, for the first three folders), with the order to fix the cause and not the test, or to tell you when it fails without the change too. The same failure as last time in this chat is told in two lines; the same test failing with another output is not the same. While nothing changes in the checkout after that, the tests do not run again and Claude may end.
- **Two red runs in a row** hold the stop for one prompt of yours. After a third the turn ends, and a line in the chat tells you what is red.
- **No result:** a run over 3 minutes (all folders of one stop together) is killed with everything it started; a command may be missing, or the runner crash. That holds nothing up, a line in the chat says it once, and the tests run again after the next change or when you set another command.
- **Later, not never:** while a subagent, teammate or workflow runs, in plan mode, after a question to you, and while another chat runs tests, for which a stop waits 3 seconds. Only one chat of the computer runs tests at a time. A Claude Code that is killed meanwhile blocks the others for 190 seconds at most and leaves the runner behind, which no limit ends then; Escape and Ctrl+C leave nothing. What waits outlives `/clear`, and, up to a size (Limits, below), closing and resuming the chat; a rewind brings back what waited at that point.
- **Never:** in a headless `claude -p`, and in a session that is itself a check.

**What it costs:** the time of your tests at the end of every turn that changed code, up to 3 minutes, and their load on the computer. The line under the prompt says what is running. A process that the tests leave in the background holds the stop until it ends, though they are green. A stop with nothing changed since the last run costs next to nothing; what was green before it was committed runs once more after that. Set a fast command, or one with `{dir}`, where all tests take long.

**What it does not see:** files that a shell command wrote and nobody committed; files changed while the checkout is on no branch; a change of data, settings or text only, as these are no code here; a merge or a pull. Nor does it see red behind a pipe: `npm test | tail` counts as green whatever the tests say. After a red run it sees a change in an untracked file only for the first 300 of them, and no repair in files that git ignores, such as `npm install`. A merge is not held back by red tests. When Claude ran the same tests itself just before, they run once more.

## Letting a merge through

Type `/next-step skip` to have a branch merged although a check is missing. It is about the branch whose merge was denied last in this chat, else the one checked out here; name another one behind it (`/next-step skip feat/x`). It holds for that branch at the commit of the pull request that was denied, or at the one there now if more was committed since; the answer names it. A new commit or a merge ends it. It is kept with the branch, so you can type it in another chat or after `/clear`.

Only you can do this. The command counts when typed in a terminal, in the desktop app or through Remote Control. It does not count from a plugin, another session, a schedule, a `claude -p` or a session that Claude started, and no prompt is ever read for a yes. Claude is told not to ask for it only to save time.

**A check ran, but the merge is denied for it?** Then it was not recorded. This happens when

- the mod was reloaded or Claude Code restarted while it ran,
- it ran as an agent of a workflow, a teammate or a remote agent, or in another tool,
- neither its description nor its name said that it is a review (or a simplify pass),
- its prompt named no branch, only a file or a pull request's number, or several branches,
- on a long-lived branch its prompt did not name the range from the base, spelled as in the denial, so it counts for what was new only,
- the review ended without a clear verdict, or with a READY that has a condition behind it, while a NOT READY stands or sensitive files need a verdict,
- a skill did the review of a branch with sensitive files, or of one that was refused before,
- it committed on the branch itself, which no reviewer may.

The same agent, asked again with the branch (or that range and the folder) in the message, is recorded, unless it ran in a workflow or another tool, was not called a review or committed on the branch. So is a new one with "review" (or "simplify") first in its description and the branch in its prompt. The denial tells Claude so. After a review that was recorded but is not enough, as one by Sonnet on more than 50 lines, only a new one that is counts, and the denial names no other way. A finding that is wrong needs no fix: tell the reviewer that the denial names why, and its READY lifts the refusal. Where it names none, or that one cannot be reached, say why in a comment in the code, commit that and have a new reviewer look: on the very commit that was refused its READY would not count. A check is recorded for the commit that the branch is at here. When the pull request is at another one, the denial says so: pull or push first.

## Models of subagents

One sentence in the system prompt, about 60 tokens: Haiku for searches and mechanical edits, Sonnet for clear edits, Opus for building, reviews and judgement. A chat on Sonnet is told of nothing dearer than Sonnet, a chat on Haiku reads none of this. They are families, so there is no list to keep up to date.

When Claude names no model all the same, a `general-purpose` or `claude` agent gets Opus if the chat runs on none of the three families, so that a dearer one is not passed on. A model that is named always stays.

## Tests of fixes

One rule in the system prompt of every chat, about 70 tokens (0.4.1): if the project has tests, a fix of logic starts with a failing one there, not in a scratch script. Then the fix makes it pass. It stays in the project, and no test is deleted or weakened just to get green. Changes of look or text need none. An agent with a prompt of its own does not read it, so the rule also has Claude tell a subagent that fixes logic the same. Before, only the orders to fix after a review asked for a test, so a fix you asked for in the chat itself began without the rule.

It is a request: nothing checks that the test came first, or that there is one. The kept tests are run by you, by a CI, or by Next Step itself, once you set them with `/next-step tests`.

## What counts as a check

An agent whose description, name or type says simplify, review or audit (or `kontrola`, `revize`), unless the description starts with a builder's verb ("Fix review findings", "Add review page"), and the skills `simplify`, `code-review` and `security-review`, run by Claude or typed. The simplify skill's own helpers ("Reuse review", "Efficiency review", "Altitude review") count as simplify. A review by an agent that itself committed on the branch does not count.

**Verdict:** the last line that starts with `Verdict:` (`Final verdict:`, `Review-Verdict:` and `Verdikt:` too) or holds nothing but the verdict (`**NOT READY**`). Behind the label it says READY as its first word, or NOT READY ("not quite ready", "isn't ready", also with a line break behind the NOT); anything else there is no verdict. A READY in a code block does not lift such a NOT READY in front of it. Without such a line READY in capitals counts, but not beside a NOT READY, wherever that stands: "with that fixed it is READY" is a refusal. A READY with a condition in the same sentence ("once that is fixed") is none. A label of an older round (`Previous verdict:`, `Last round's verdict:`) does not count. A review with no verdict counts as done, but not on a branch with sensitive files, and it lifts no NOT READY. Neither does a READY that began before the NOT READY was reported, as when two reviewers work at the same time, or one on the very commit that was refused, unless it comes from the reviewer that refused.

**Branch:** the branch the prompt names, in any repository the mod knows (this chat's folder, the branches it worked on, the records it keeps); else the one whose checkout folder the prompt names; else the one checked out where the agent starts. What git ignores in a folder called `.claude` names nothing, since every brief and note lies there, unless it is under `agents`, `commands`, `hooks`, `rules` or `skills`; only a chat that works in that folder itself means it with a note there, when nothing else is named. A prompt that names several, one that is only on the remote, the base branch's folder, or only a pull request's number (`Review PR 12`) is about none, and the check is not recorded. A skill's arguments are read the same way; without a branch in them, a subagent's skill is about the checkout it worked in last, and `simplify` in the main conversation may be about the only branch this chat works on.

**Only reviewed:** a branch no chat here ever edited or committed on gets a record of its review and no more: no next step with the report, none at the end of the turn. The edits a reviewer makes to try things out do not count as work. A branch named by one plain word (`docs`) is recognised only as `origin/docs`, in quotes or after "branch".

**A session of its own:** a `claude` started with a name whose first word is `Review`, `Re-review` or `Simplify` (`claude -n 'Review feat/x' …`), in a terminal or with `-p`, in any folder. It records itself at the end of its turn, for the one branch that its name or its prompts name by the branch's own name. A path, a pull request's number, its commands and its folder name none; with no branch or with several nothing is recorded, and the check is asked for once more.

It must have run a command. A review also needs a verdict in its last message, a simplify pass must not end with a question. The record is for the commit the branch was at when the session got the last prompt it ran a command for. A later look in the same session replaces it, but its own NOT READY gives way to its READY only on another commit. It is told no next step, and its helpers and skills are part of it, not checks of their own.

Records are kept per repository and branch, so they outlive `/clear` and a handoff, for 30 days after the last change. A merge ends them: later work on the branch is reviewed anew.

## Limits

- A chat works on a branch once it edited a file in its checkout (Edit, Write, NotebookEdit; not one that git ignores), committed there, or started a check of one that an earlier chat worked on. `/clear` starts that over.
- When the mod reloads or Claude Code restarts while a reviewer runs, that review and its verdict are lost. A reviewing session continued with `--resume` is an ordinary chat.
- A reviewing session whose prompt names only a file (`Read brief.md and do what it says`) is not recorded, unless its name has the branch. Neither is one for a branch name that two known repositories share.
- Names are read, not understood: `Review PR 12` followed by "it goes after feat/x" counts for feat/x, and `PR-12` or `#12` within a sentence is not seen as a pull request.
- `READY (small findings, fix them after the merge)` and `Verdict: feat/x is READY` are no verdict. READY as the first word, with nothing conditional behind it, always is.
- A session counts as a check only by the name it was started with. One given a title later is none; one you start as `claude -n 'Review …'` and then build in gets no next steps.
- A reviewing session that still runs is not known, so a chat that waits for it may read once more that the review is missing.
- `git commit` and `gh pr merge` are found in Bash and PowerShell commands, behind a `cd`, a wrapper or an `if` too, but not in a script file, an alias or a quoted `bash -c "…"`. A folder in a variable is known when the same command sets it to a plain value (`W=/d/x; git -C "$W" commit`). Otherwise, and after `cd ~/…`, the commit is missed, as the folder can't be told.
- Agents of a workflow, teammates and remote agents hand in no report a mod can read, so their checks are not recorded. Neither is a skill's verdict: its review counts as done, except on a branch with sensitive files.
- A session counts as headless unless the engine says that somebody attends it (`CLAUDE_CODE_SESSION_ATTENDED` of `$.process.hookEnv()` is `1`). When the engine cannot say, the mod is silent at the end of a turn. A `claude -p` with the app's `CLAUDE_CODE_ENTRYPOINT=claude-desktop` in its environment but no `CLAUDE_CODE_CHILD_SESSION` counts as attended, so it is told too.
- A branch switched outside the chat's shell, in your own terminal, is known from the first commit on it or the next git command that touches branches.
- When the reviewed commit no longer exists in the repository, the mod says nothing about the branch and lets its merge through. A simplify pass whose commit is gone counts as done.
- What a simplify pass rewrote is known from the commits of its own agent or session. When another one commits it, as after the `simplify` skill in the main conversation, or the commit is missed (above), it counts as new code and may ask for one more pass. The other way round, what somebody else commits while the pass runs counts as seen by it once its agent has committed; the review still sees it.
- A check of a long-lived branch that ran before the first work of any chat there counts for all of it, whatever it was asked about.
- A merge is held back only in Claude's Bash and PowerShell commands that are found as above. A merge on the web, by `gh api`, in a script file or in your own terminal is not.
- `git push && gh pr merge` in one command is judged at the head before the push. A head that is only on the remote, as after "Update branch" on the web, is not judged until it is fetched.
- A chat still on 0.3.0 opens merges of a long-lived branch on checks of what is new there. Reload the plugins in every open chat after the update.
- A merge whose pull request number is a shell variable that the command does not set to a plain value, as when it comes out of brackets (`$n = (gh pr list …)`), or whose pull request is made in the same command, is not judged.
- Where a branch that was reviewed is merged into a long-lived one as a fast-forward, its lines count as new there: nothing tells them from commits made there.
- The notes of a long-lived branch miss what is amended into a commit older than its start, and a commit that was given an older date. The merge does not.
- When the old part of a long-lived branch was merged elsewhere, by squash or on the web, or the name is used again for a new branch, its next merge asks once more for a pass and a review, though all that is left was checked as new.
- Git gets 10 seconds for each answer, and 60 for the whole of a branch when a merge waits for it. After that the merge goes through.
- A terminal opened without Claude's environment, and started with the command (`claude "/next-step skip feat/x"`), looks like you typing. So does a program that types into a terminal, or that feeds the app's message format to a `claude` under the app's name. The lock is for a Claude that forgets, not for one that sets out to get around it.
- In a repository that belongs to another user of the computer and that git trusts by the checkout's folder only (`safe.directory`), git refuses to answer in its `.git` folder, so the mod is silent there.
- On Windows the test command runs in `cmd`, elsewhere in `sh`. Where `{dir}` begins the program's name in a command for `cmd`, put quotes around the whole word (`"{dir}\run"`), also behind `&&` or `call`. Inside `cmd /c` it takes two pairs (`cmd /c ""{dir}\run""`), as `cmd` drops the outer one. Without them `cmd` ends the word at a `/` or `,` in the folder's name. Mostly that is a missing command, but a folder `echo/x` or `path/x` then runs `cmd`'s own `echo` or `path`, and that is green. On Windows a `%NAME%` in it is not filled in, and `for %d in (a b) do …` ends after its first round; in parentheses all of them run, and the last one counts.
- The names of failed tests are read from the output of node (its own form and TAP), pytest, unittest and `claude plugin test`, tried on what they really write, and of vitest, jest, bun, go and cargo, by the form they are known for. Of any other runner Claude reads the end of the output only. Of an output over 4 MiB only the beginning is read, and Claude is told so.
- Tests are red when the command ends with an exit code other than 0. It counts as a missing command or a crash, and so as no result, only when no failed test is named and the code is 126, 127, on Windows 49 (what is left of `cmd`'s 9009), or that of a signal (over 128, but not 255), or `cmd` says in English that a command is not recognized. What arrives as another code is red: a runner that was ended by a signal itself (1), a crash on Windows, where Claude Code passes on only the low byte of a code, and a command that `npm` misses where `cmd` speaks another language.
- What waits for the tests and what failed last are kept with the chat's transcript, up to 100,000 characters. With more than that, as after a commit of 1,500 files, all of it is tested while the chat is open, but closing and resuming the chat brings nothing back.
- An agent that waits for its own background command is not known as running, so the tests may run on its half-done work.
- Built and tried on Claude Code 2.1.358, 0.2 on 2.1.357; the first version also on 2.1.355, older ones not.

MIT, by 4AM.
