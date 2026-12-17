# TTW-338 — Give the API e2e jobs room again in CI

**Epic:** 0 — Delivery quality  
**Status:** Complete  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

`API Integration` (`.github/workflows/ci.yml`, `timeout-minutes: 15`) runs the whole API e2e suite twice on one database, each pass with its own `timeout-minutes: 8`. `API Open Handles` runs it a third time, with a 480 s budget. TTW-215 moved the proof to its own job; the suite has since outgrown that room.

Measured with `gh run view <id> --log` (all passes green):

| Run (date)               | Suites / tests | Pass 1 | Pass 2 | Job `API Integration` | Open-handle suite (budget 480 s) |
| ------------------------ | -------------- | ------ | ------ | --------------------- | -------------------------------- |
| 46517620599 (2026-11-30) | 83 / 655       | 268 s  | 252 s  | 9 min 41 s            | 351 s                            |
| 49985941066 (2026-12-17) | 103 / 1495     | 330 s  | 310 s  | 11 min 49 s           | 402 s                            |
| 50006252826 (2026-12-17) | 103 / 1495     | 411 s  | 405 s  | **14 min 50 s**       | 384 s                            |

On `main` after TTW-337 (run 50116852897, commit cac551c, 2026-12-17), job `API Open Handles` failed: `Open-handle proof timed out after 480000ms`, 93 of 103 spec files passed, none failed, tests still progressing. `API Integration` passed in 10 min 25 s. The limit is therefore already being hit, not only approached.

The last two differ mostly by the speed of the runner. On the slow one, 10 s were left on the job limit, about 1 minute on the pass 1 step limit (step 6 min 54 s of 8 min), and about 80 s on the open-handle budget.

Where the time goes in run 50006252826: about 45 s of setup, then two passes. In a pass, the three seed specs (`seed-e2e-fixture-owned-rows`, `dev-seed`, `seed-e2e-reused-database`, which start the real seed scripts) take about 70 s of 410 s. The rest is spread over about 100 specs (median about 3 s each). Pass 2 is no faster than pass 1.

The triggers of TTW-215 fire again (passes above 150 s, job above 10 minutes).

## Proposal

Owner's choice on 2026-12-17: **A**.

Options weighed:

- **A (recommended): split the suite in two with `jest --shard`.** A matrix of 2 for `API Integration` and for `API Open Handles`, each job with its own Postgres and Redis. Every spec still runs three times. Estimated from the per-file times of run 50006252826: passes of 198 to 209 s per half, so `API Integration` of about 8 minutes on a slow runner, about 7 minutes under the unchanged limit of 15.
- **B: raise the limits.** Job 25 min, pass steps 12 min, open-handle budget 720 s and its job 20 min. Nothing else changes; the wait stays at about 15 minutes and the ceiling will be reached again.
- Rejected: dropping pass 2 (it is the proof that the suite can run again on a used database, TTW-079), deleting or skipping specs.
- Not proposed here: making the seed specs lighter (at most about 1 minute per pass) and running specs in parallel inside one job (needs one database per worker).

Known limit of A: pass 2 replays each half on the rows left by that half only, not by the whole suite.

## Invariants

- No spec is deleted, skipped or weakened. Both halves together run every spec file.
- A hung suite or a leaked handle still fails CI.

## Implementation plan

1. Start `claude/ttw-338-give-the-api-e2e-jobs-room-again` from `main`, in its own worktree. TTW-337 was merged into `main` afterwards and the branch was fast-forwarded to `cac551c` before any commit.
2. A: add the matrix, pass `--shard` to `test:e2e` and to `scripts/quality/prove-e2e-open-handles.mjs` (with its test), give the log artefacts distinct names. B: change the five limits.
3. Push when asked; record durations and suite/test counts here.

## Test and observability plan

- `pnpm workflows:validate`, `pnpm e2e-open-handles:test`, `pnpm docs:validate`.
- On CI: the suite and test counts of the two halves add up to the counts of the whole suite (A), and each job keeps at least 3 minutes of margin.

## References

- `.github/workflows/ci.yml` — jobs `integration` and `integration-open-handles`.
- `scripts/quality/prove-e2e-open-handles.mjs` — command and budget of the proof.
- `docs/tickets/ttw-215-reduce-the-cost-of-the-api-e2e-suite-in-ci.md` — previous measure and split.

## Acceptance criteria

- [x] `API Integration` and `API Open Handles` keep a margin of at least 3 minutes under each of their limits on a green run.
- [x] No spec was removed, skipped or weakened.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Playwright jobs, changes to what the tests assert.

## Design review

Not required for a low-risk ticket.

## Implementation reviews

- 2026-12-17, `/code-review low` on the diff, in the implementing session (not a separate reviewer): no finding.

## Verification evidence

2026-12-17, in the worktree of `claude/ttw-338-…`.

- New test `arguments of the proof, such as a Jest shard, reach the test command`: failed before the script change (`[]` received), passes after.
- `pnpm e2e-open-handles:test`: 11 of 11. `pnpm workflows:validate`: passed; `pnpm workflows:validate:test`: 6 of 6. Prettier check of the touched files: passed.
- `pnpm --filter api test:e2e --shard=i/2 --listTests`: 103 files in total, 52 and 51 per half, union equal to the whole list, no file in both.
- Local runs, one throwaway database per series (created, migrated, dropped):

| Half | Runs on the same database | Result                                      |
| ---- | ------------------------- | ------------------------------------------- |
| 1    | 2                         | 52 suites, 748 tests, both green            |
| 2    | 2 (first series)          | run 1: 747 of 747; run 2: 745 of 747        |
| 2    | 3 (second series)         | runs 1 and 2: 747 of 747; run 3: 746 of 747 |

748 + 747 = 1495, the count of the whole suite.

The three local failures are in three different specs (`admin-platform-permissions`, `auth-session-renewal`, `product-option-variant-loss`), each a `404` where another status was expected, each passing in other runs. For the option-value and CSRF requests, the API under test logged no such `404`; for the notification route it logged as many as the passing run did. Inference: another program of the developer's Mac listening on `127.0.0.1` on a high port answered instead of the test server (several such listeners were present). Not reproduced on CI; not fixed here.

After the fast-forward to `cac551c`: `pnpm docs:validate`, `pnpm format:check`, `pnpm workflows:validate` and `pnpm e2e-open-handles:test` all pass.

Not run: the open-handle proof on a half, and any run on GitHub. The margins under the CI limits are therefore still estimates.

CI on the branch, run 50122433151 (commit 457d52f, 2026-12-17): success, all jobs.

| Job                      | Suites / tests | Suite time   | Job duration | Limit that applies |
| ------------------------ | -------------- | ------------ | ------------ | ------------------ |
| `API Integration (1/2)`  | 52 / 748       | 173 s, 167 s | 6 min 35 s   | job 15, pass 8     |
| `API Integration (2/2)`  | 51 / 747       | 184 s, 172 s | 7 min 4 s    | job 15, pass 8     |
| `API Open Handles (1/2)` | 52 / 748       | 157 s        | 3 min 26 s   | job 15, proof 8    |
| `API Open Handles (2/2)` | 51 / 747       | 219 s        | 4 min 48 s   | job 15, proof 8    |

The counts add up to 103 suites and 1495 tests. The smallest margin is about 4 min 20 s (the proof of half 2 against its 480 s budget). One run only: the speed of the runner varies.

On `main` (commit ee67646, 2026-12-17): run 50124374588 (`CI`) success. `API Integration` 5 min 17 s and 6 min 46 s, `API Open Handles` 4 min 28 s and 5 min 17 s. Run 50124374452 (`Playwright Comprehensive`) failed on three specs that also failed on the previous `main` commit cac551c (run 50116852972); this ticket touches none of them.

## Completion summary

`API Integration` and `API Open Handles` each run as two jobs, one per half of the suite. No spec, limit or assertion changed. Merged into `main`. No independent implementation review was made: the owner chose to merge without one (the review above was made in the implementing session).
