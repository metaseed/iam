# The index Action (iam-data)

A GitHub Action in `metasong/iam-data` rebuilds `index.json` and `index-<n>.json` from the issues, so signed-out readers
need no API quota (see [github-limits.md](./github-limits.md)). The files are read through `raw.githubusercontent.com`.

## Parts

| What | Where |
| --- | --- |
| Script | `workspaces/iam-next/scripts/build-index.ts` in `metaseed/iam` (branch `std-ui` for now) |
| Workflow source | `workspaces/iam-next/doc/iam-data-build-index.yml` (the copy to deploy) |
| Deployed workflow | `metasong/iam-data/.github/workflows/build-index.yml` (branch `master`) |
| Output | `index.json`, `index-0.json` .. at the root of `iam-data` |

The workflow checks out `iam-data` and the script (sparse, `workspaces/iam-next` only), runs the script with the
built-in `github.token` (no secret to create), and commits only the index files that changed. Needs Node 22.18+.

## Deploy (first time)

1. Push the script to `metaseed/iam`. The workflow's `ref:` must name a branch that has it (`std-ui` today; the default
   branch once iam-next is merged, then change `ref:`).
2. Copy the workflow to `iam-data`:

       gh api -X PUT repos/metasong/iam-data/contents/.github/workflows/build-index.yml \
         -f message='ci: build the index files from the issues' -f branch=master \
         -f content="$(base64 -w0 workspaces/iam-next/doc/iam-data-build-index.yml)"

   (PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes(...))`.) Or just add the file with git.
3. Run it once: `gh workflow run build-index.yml -R metasong/iam-data`, then `gh run watch`. The run commits
   `chore: rebuild index`.
4. Check: `https://raw.githubusercontent.com/metasong/iam-data/master/index.json` shows `"version": 1` and the shard count.

Repo requirements: `metaseed/iam` is public (the job checks it out with the default token); Actions are enabled on
`iam-data`; workflow permissions allow writing (the workflow asks for `contents: write` itself).

## When it runs

- Issue events (opened, edited, closed, reopened, deleted, labeled, unlabeled) and label events.
- Manually (`workflow_dispatch`).
- Nightly at 03:17 UTC, as a guard against missed events.

Runs are serialized (`concurrency: build-index`, no cancelling), and a run with no changes makes no commit. Commits made
with `github.token` do not trigger further runs.

## Updating

- Script changes: push to the branch named in `ref:`; the next run uses it. No redeploy.
- Workflow changes: edit `doc/iam-data-build-index.yml`, then repeat step 2 (the PUT needs the existing file's `sha`
  as `-f sha=...`, get it from `gh api repos/metasong/iam-data/contents/.github/workflows/build-index.yml -q .sha`).
- Shard size: add it as the third script argument (default 100). The app reads it from the manifest, so no app change.

## Safety

- The script only reads from GitHub (GET) and writes the `index*.json` files in its output folder; it removes only
  `index-<n>.json` files past the new shard count.
- Shrink guard: it exits with an error, changing nothing, when the new index has under half the docs of the current
  files. Accept a real large deletion with a manual run of the script using `--force`.
- Any GitHub error stops the run before anything is written.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Checkout of `metaseed/iam` fails | `ref:` names a branch that does not exist or is private |
| `refusing to shrink the index` | Many issues were closed or deleted; check, then run once with `--force` |
| Push rejected | A concurrent commit; the workflow rebases and retries once, rerun if it still fails |
| Signed-out list still calls the API | `index.json` missing or not version 1; open the raw URL above |
| Stale tags or titles | The index follows the issue events; run the workflow manually, or wait for the nightly run |

## Local run

    GITHUB_TOKEN=... node scripts/build-index.ts metasong/iam-data ./out [shard size] [--force]

Without a token it works for a small public repo (60 calls per hour: 1 per 100 issues, plus 1 for the labels).
