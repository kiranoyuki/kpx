# AGENTS.md — kpx

Working agreements for every agent session in this repo. The design docs below
own the details; this file only routes you to them and states the delivery shape.

## Read before building
- `Design/plan/conventions.md` — the engineering contract: PR scope, use-case
  layering, transactions, determinism, money, error codes. Authoritative.
- `Design/plan/pr-process.md` — how a task becomes pull requests: worktree,
  stack, title, description, proof, merging. Read it before the first branch.
- `Design/plan/slice-plan.md` — the 21 slices the app was built in. New work
  names the slice it extends.
- `Design/rule-catalogue.md` — all 139 catalogue rules; the API owns every one,
  no schema triggers.
- `Design/plan/decisions.md` — rulings in force, newest first. A new ruling by
  the owner gets an entry here, in the PR that builds it.
- `REMAINING_WORK.md` — what was left for later. Add what you leave out.

## How a task runs
1. **Mockup first** for a new screen or a changed flow. Build when the owner
   says so.
2. **A git worktree of its own**, also for a single branch. Other agents work
   in this repo at the same time and switch the branch of the shared checkout.
3. **Finish every part before opening any PR.** Then open all PRs of the task
   together, in merge order, so they do not mix with those of other tasks.
4. **The owner decides when to merge**, and separately when to deploy.

## PR instructions
- **Stacked.** A task of several parts is a stack: the first branch starts from
  `main`, each next one from the branch before, and each PR's base is that
  branch. One reviewable part per PR: aim for 100–300 changed lines, split
  before 1,000 (`conventions.md` §1).
- **Title names the task:** `[<task in plain words> <n>/<total>] <what this PR
  does>`. Example: `[Labo, work sent to outside labos 7/7] Say when a visit
  comes before its labo work`.
- **Description for a human.** Plain words, why before what, no file lists.
  Fill in `.github/pull_request_template.md`; the **Task** line comes first.
- **Proof in every PR.** Real screenshots of the running app for every screen
  that changed; real test output when none did; a PR of documents only says so.
  Commit under `Design/proof/<part>/` and embed with raw URLs pinned to the
  pushed head SHA, each with a one-line caption. Never fabricate or mock proof
  output.
- **Say what was tested, and what failed.** A flaky or skipped test is named.
- Branch `fm/<task>`. Never push `main`, never `--force`, never rebase a pushed
  branch: update a stack by merging downwards. Merge only when the owner says so.
- **This repo is public.** No real patient details, passwords, keys or
  live-server access in code, PR text or proof images.
- Use `gh-axi` for GitHub operations. Whenever a PR is mentioned anywhere,
  write its full `https://` URL exactly as the forge printed it, never a bare
  number.

## Best practices that keep reviews short
- Use cases import no Zod/Fastify; `.http.ts` adapters own parsing. One
  synchronous `write()` per command, no `await` inside; every multi-write
  command gets a rollback test.
- Error codes are the contract: tests assert `code`, never wording; refusals
  carry `code` + `field` through the shared error shape.
- Money is integer đồng; rates are basis points; event timestamps UTC,
  appointment times clinic wall time.
- History tables are append-only: no update/delete routes; correct by adding
  a new row.
- Bookable/availability rules land with their slice's tests, in numeric rule
  order, codes matching `rule-catalogue.md`.
