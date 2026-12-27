import { expect, test } from 'claude-code/testing'

import { findWork } from './shell'

const bash = (s: string) => findWork(s, false)
const ps = (s: string) => findWork(s, true)

test('a merge in every form a shell runs it', () => {
  for (const c of [
    'M', 'cd x && M', 'git push; M', 'git fetch\nM', 'true || M', '(M)', '{ M; }', '{M}', 'if true; then M; fi', 'if x\nthen\n  M\nfi',
    'for i in 1; do M; done', 'if x; then y; else M; fi', 'if M; then y; fi', 'rtk M', 'rtk proxy M', 'GH_DEBUG=1 M', 'timeout 60 M', 'env A=b M', 'out=$(M)', 'echo "$(M)"', 'M 2>&1',
    'M > log.txt', 'M | tail -3', 'M # done', '# a note: don\'t\nM', 'cat <<EOF\nit\'s text\nEOF\nM', '/usr/bin/M', 'gh.exe pr merge 5 -R o/r --merge',
  ]) {
    const merges = bash(c.replace('M', 'gh pr merge 5 --repo o/r --merge')).merges
    expect(merges.map(m => [m.target, m.repo]), c).toEqual([['5', 'o/r']])
  }
  for (const c of [
    'M', 'Set-Location "C:\\my app"; M', 'git push; if ($?) { M }', 'if ($ok) {M}', '& "C:\\Program Files\\GitHub CLI\\gh.exe" pr merge 5 --repo o/r', '& gh pr merge 5 --repo=o/r',
    '$out = M', '$out = & M', '$m = @\'\nit\'s\n\'@\nM', 'try { M } catch { }', 'M *> log.txt',
  ]) {
    const merges = ps(c.replace('M', 'gh pr merge 5 --repo o/r --merge')).merges
    expect(merges.map(m => [m.target, m.repo]), c).toEqual([['5', 'o/r']])
  }
})

test('a merge that is only mentioned, or is none, does not count', () => {
  for (const c of [
    'git status', 'gh pr view 5', 'echo gh pr merge 5', "git commit -m 'then gh pr merge 5'", 'git commit -m "a; gh pr merge 5"', 'git commit -m "a\ngh pr merge 5"',
    'git commit -m "$(cat <<\'EOF\'\nfix: it\'s "b"\n\ngh pr merge 5\nEOF\n)"', 'cat > n.md <<EOF\ngh pr merge 5\nEOF', 'cat <<-\'E\'\n\tgh pr merge 5\n\tE', '# gh pr merge 5',
    'gh pr merge --help', 'gh pr merge 5 --disable-auto', 'grep -rn "gh pr merge" .', 'git merge dev', 'rtk grep gh pr merge',
  ]) {
    expect(bash(c).merges, c).toEqual([])
  }
  for (const c of ["git commit -m @'\nfix\n\ngh pr merge 5\n'@", 'git commit -m @"\ngh pr merge 5\n"@', "Write-Output 'x; gh pr merge 5'", 'Write-Output "a`"; gh pr merge 5"']) {
    expect(ps(c).merges, c).toEqual([])
  }
})

test('the target of a merge: none, a branch, not the value of another option', () => {
  const target = (c: string) => bash(c).merges[0]?.target
  expect(bash('gh pr merge').merges.length).toBe(1)
  expect(target('gh pr merge')).toBeUndefined()
  expect(target('gh pr merge 2>&1')).toBeUndefined()
  expect(target('gh pr merge > out.txt')).toBeUndefined()
  expect(target('gh pr merge --subject "Merge 7" -b text feat/x --squash')).toBe('feat/x')
  expect(target('gh pr -R o/r merge 5')).toBe('5')
})

test('commits, with the folder they are made in', () => {
  const dirs = (c: string, isPowerShell = false) => findWork(c, isPowerShell).commits
  expect(dirs('git commit -m x')).toEqual([[]])
  expect(dirs('rtk git commit -m x')).toEqual([[]])
  expect(dirs('git add a && git commit -m "$(cat <<\'EOF\'\nfix: "x"\nEOF\n)"')).toEqual([[]])
  expect(dirs('cd /d/app && git commit -m x')).toEqual([['/d/app']])
  expect(dirs('cd "/d/my app"\ngit commit -m x')).toEqual([['/d/my app']])
  expect(dirs('cd a && cd b && git -C c commit -m x')).toEqual([['a', 'b', 'c']])
  expect(dirs('git -c user.name=x -C /d/app commit')).toEqual([['/d/app']])
  expect(dirs('(cd a && ls); git commit -m x'), 'a subshell keeps its cd').toEqual([[]])
  expect(dirs('git commit -m a; cd b; git commit -m c')).toEqual([[], ['b']])
  expect(dirs('Set-Location "C:\\my app"; git commit -m x', true)).toEqual([['C:\\my app']])
  expect(dirs('Set-Location -LiteralPath C:\\app; git add .; if ($?) { git commit -m "x" }', true)).toEqual([['C:\\app']])
  for (const c of ['cd "$DIR" && git commit', 'cd ~/app && git commit', 'cd - && git commit', 'cd "$(git rev-parse --show-toplevel)" && git commit']) {
    expect(dirs(c), `${c}: a folder nobody can tell`).toEqual([undefined])
  }
  for (const c of ['git log --grep commit', 'git status', 'echo "git commit"', 'git commit-tree x', 'npm run commit']) expect(dirs(c), c).toEqual([])
})

test('a folder in a variable that the same command sets to a plain value', () => {
  const dirs = (c: string, isPowerShell = false) => findWork(c, isPowerShell).commits
  for (const c of ['W=/d/app; git -C $W commit -m x', 'W="/d/app"\ncd "$W" && git commit -m x', "set -e; export W='/d/app'; git -C \"${W}\" commit", 'R=/d; W=$R/app; (cd "$W" && git commit)']) {
    expect(dirs(c), c).toEqual([['/d/app']])
  }
  expect(dirs("$w = 'D:\\my app'\ngit -C $w commit -m x", true)).toEqual([['D:\\my app']])
  expect(dirs('$out = git commit -m x', true), 'what a commit prints is no value').toEqual([[]])
  expect(dirs('W=/d/app; cd "$W/api" && git commit')).toEqual([['/d/app/api']])
  for (const c of ['W=$(pwd); git -C $W commit', 'W=~/app; git -C $W commit', 'W=/d/app; W=$OTHER; git -C $W commit', 'for W in a b; do git -C $W commit; done', "echo 'x W=/d/app'; git -C $W commit"]) {
    expect(dirs(c), `${c}: still a folder nobody can tell`).toEqual([undefined])
  }
  expect(dirs('$w = (Get-Item x)\ngit -C $w commit', true)).toEqual([undefined])
  expect(bash('N=5; gh pr merge $N').merges[0]?.target).toBe('5')
  const merged = (c: string) => findWork(c, true).merges.map(m => m.target)
  expect(merged('$n = 5; gh pr merge $n --merge')).toEqual(['5'])
  expect(merged('gh pr merge $n --merge'), 'set nowhere').toEqual(['$n'])
  for (const c of ['$n = (gh pr list --json number)', '$n=(gh pr list)', '$n = 5; $n = (gh pr list)', '$n = $(gh pr list)']) {
    expect(merged(`${c}; gh pr merge $n --merge`), `${c}: a number nobody can tell, not the pull request at hand`).toEqual(['$'])
  }
})
