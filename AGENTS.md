# AGENTS.md — kpx

Working agreements for every agent session in this repo. The design docs below
own the details; this file only routes you to them and states the delivery shape.

## Read before building
- `Design/plan/conventions.md` — the engineering contract: PR scope, use-case
  layering, transactions, determinism, money, error codes. Authoritative.
- `Design/plan/slice-plan.md` — the 21-slice build order; every PR is one slice
  (or a coherent part of one) with its demo gate.
- `Design/rule-catalogue.md` — all 139 catalogue rules; the API owns every one,
  no schema triggers.
- `Design/plan/decisions.md` — rulings in force (React+AntD stack, waitlist =
  request not booking, notifications recorded not delivered).

## PR instructions
- One vertical slice per PR: use cases + routes + UI increment + tests,
  demo-able end to end. PR size 100–300 lines (`conventions.md` §1); stop at a
  coherent reviewable increment rather than bloating.
- Branch `fm/<task>` off `main`. Never push `main`; never merge your own PR —
  merges are approved by the repo owner. Never `--force`.
- PR body opens with **About this slice**: slice id, one-line scope, pointer to
  `Design/plan/slice-plan.md`, then What changed, then numbered demo steps to
  reproduce. S2's PR (#19) is the format reference.
- Proof images are part of the PR: real output only — the running app, real
  test runs. Committed under `Design/proof/<slice>/`, embedded with raw URLs
  pinned to the pushed head SHA, one-line captions. Never fabricate or mock
  proof output.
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
