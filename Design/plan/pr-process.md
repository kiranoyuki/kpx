# KPX — From a task to merged pull requests

How work is delivered here, by people and by agents. `AGENTS.md` has the short
version; `conventions.md` says how the code itself is written.

---

## 1. Start in a worktree of your own

Several agents work in this repo at once, and the shared checkout can change branch
between two of your commands. So every task gets its own worktree, also for one branch:

```sh
git fetch origin
git worktree add ../kpx-<task> -b fm/<task> origin/main
cd ../kpx-<task>
for p in db src/api src/ui-clinic src/ui-patient; do npm ci --prefix $p & done; wait
db/build.sh && npm run build --prefix db
```

`db/build.sh` needs the `sqlite3` command.

Install in the worktree itself. `@kpx/db` is a relative link, so a copied or shared
`node_modules` points at another worktree's database package.

Things two sessions share without noticing:

| Shared | What goes wrong | Do this |
|---|---|---|
| `/tmp/kpx-templates` | API tests fail with "readonly database" or "disk I/O error" | `export TMPDIR=<a folder of your own>` before `npm test` |
| Ports 3000, 5173, 5174 | You test, or photograph, someone else's app | `PORT` for the API; `KPX_UI_PORT`, `KPX_PATIENT_PORT` and `KPX_API_URL` for the UIs; `KPX_API_PORT` for Playwright |
| Running dev servers | An old API keeps serving an old `kpx.db` | Stop the ones you started, and only those |

Remove the worktree after the merge: `git worktree remove ../kpx-<task>`.

## 2. Cut the task into a stack

One part is one thing to review, and works on its own. Aim for 100–300 changed lines and
split before 1,000. A common order is database, API, then screens.

```
main ← fm/labo-tables ← fm/labo-orders ← fm/labo-redo ← …
         PR 1/7            PR 2/7            PR 3/7
```

Each branch starts from the one before it: `git switch -c fm/<next> fm/<previous>`.

**Finish everything before opening anything.** All parts built, tested and with their proof,
then all PRs opened in one go, in merge order. Opened one by one, they mix with the PRs of
other tasks, and the merge order is no longer clear.

A later request by the owner is a task of its own. If it needs a stack that is still open,
say in the PR which one must be merged first.

## 3. Check before pushing

In every package you changed, the same steps as CI:

```sh
npm run typecheck && npm run lint && npm test && npm run build
```

In `src/ui-clinic`, use `npm run typecheck`. `tsc --noEmit -p .` checks nothing there and
always passes. Run the browser tests (`npm run e2e`) at least on the last branch, which has
all the parts together.

## 4. Proof

- Take it from the running app on a freshly built database (`db/build.sh`), with the
  sample patients only.
- Every screen that changed, and the phone width when the layout changed.
- No screen changed: a picture of the real test run, or of the real API answer.
- Only documents changed: say so. No picture is needed.
- Save as `Design/proof/<part>/1-<what>.png`, `2-…`, and commit it on that part's branch.
- Push, then pin the pictures to the commit just pushed, so they never change:

```sh
sha=$(git rev-parse HEAD)
# https://raw.githubusercontent.com/kiranoyuki/kpx/$sha/Design/proof/<part>/1-<what>.png
```

## 5. Title and description

```
[<task in plain words> <n>/<total>] <what this PR does>
[Bảng giá, Quản lý sets the price of each dịch vụ 1/6] Prices include VAT
```

The part in brackets is the same for the whole stack, so PRs of parallel tasks can be told
apart in the list. A task with one PR may leave out the number.

The description is for a person who has not seen the code. Fill in
`.github/pull_request_template.md`: the task, why, what changed, how to try it, proof,
checks. Use the words on the screens ("Bảng giá", "Hôm nay"), not names from the code. Say
what you decided yourself, so the owner can disagree.

Good examples: https://github.com/kiranoyuki/kpx/pull/175 (part of a stack),
https://github.com/kiranoyuki/kpx/pull/177 (one PR),
https://github.com/kiranoyuki/kpx/pull/169 (no screen).

## 6. Open the stack

GitHub fills in the template only in the browser. From the command line, copy it and pass
the file:

```sh
git push -u origin fm/<part-1> fm/<part-2>
gh-axi pr create --head fm/<part-1> --base main        --title "[… 1/2] …" --body-file 1.md
gh-axi pr create --head fm/<part-2> --base fm/<part-1> --title "[… 2/2] …" --body-file 2.md
```

Check that every PR shows only its own changes and that its checks are green.

**To change a part that is already open,** commit on its branch, then merge it into the next
branch, and so on to the top. No rebase and no force push: reviews and the pinned pictures
hang on those commits. Fetch first; the owner may have updated the branches on GitHub.

## 7. Merge

Only when the owner says so. One at a time, from the bottom:

1. The PR's base is `main`, its checks are green, and its head is the commit they ran on.
2. Merge it with a merge commit.
3. Wait for CI on `main` to pass. The next merge cancels a run that is still going.
4. Look at the next PR. GitHub usually points it at `main` by itself; if not, change its
   base. If it now shows the changes of the PRs below again, bring its branch up to date
   by merging `main` into it.

Deploying is a separate decision (`deploy/README.md`). A change to the tables needs an
upgrade in `db/upgrades/`, because the live database is never rebuilt.

## 8. Tools

| Tool | For |
|---|---|
| `gh-axi` | GitHub from the command line; needs `gh`, signed in |
| `lavish-axi` | mockups the owner can comment on; files stay in `.lavish/`, not in git |
| `chrome-devtools-axi`, Playwright | driving the app and taking the pictures |

The three `-axi` tools are npm packages: `npm install -g gh-axi lavish-axi chrome-devtools-axi`.
`<tool> setup hooks` makes an agent see each one at the start of a session.
