# 4a-mods

- Tests of one mod: `claude plugin test <mod>`, for example `claude plugin test next-step`. `claude plugin validate <mod>` checks the manifest and that the modules parse and their imports are found; only the tests run them.
- Tests of all mods (bash): `for m in */.claude-plugin; do claude plugin test "${m%/*}" || echo "FAILED: ${m%/*}"; done`, then the plain `node` tests listed in `.github/workflows/ci.yml`. The CI runs both on every pull request into `dev` or `main`.
- A fix of logic brings a test that fails without the fix.
- A test's events are copied from a real event the host sent, then shortened and made anonymous, never made up. The reason: a hand-made event without `isMeta` kept a test green for six weeks while the bug it guarded was still there.
- This repo is public: no private names, paths, chat texts or session ids in code, tests, commits or pull requests.
