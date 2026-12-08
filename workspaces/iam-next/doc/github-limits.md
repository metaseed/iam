# GitHub limits and how IAM stays under them

Checked on Dec 8, 2026 against the GitHub docs ([Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [Search](https://docs.github.com/en/rest/search/search)) and with one live unauthenticated call. GitHub changes these numbers, so recheck before relying on them.

## The limits

| Who | Core REST API | Search API | Code search | GraphQL |
|-----|---------------|-----------|-------------|---------|
| No token | **60 per hour per IP address** | **10 per minute** | not allowed | not allowed |
| Personal access token | 5,000 per hour (shared by all of the user's tokens) | 30 per minute | 10 per minute | 5,000 points per hour |

- Without a token the limit belongs to the **IP address**, not to the browser or the user: an office, a school or a mobile carrier behind one address shares the 60.
- The search API has its **own** budget, separate from the core one. Verified: an unauthenticated `GET /search/issues` answered with `x-ratelimit-limit: 10` and `x-ratelimit-resource: search`.
- The search API returns at most **1000** results per query (pages of up to 100).
- Secondary limits apply to everyone: no more than 100 concurrent requests, and bursts of writes can be refused. Writes should not be retried blindly (the app does not retry them).
- Every response carries `x-ratelimit-limit`, `-remaining`, `-used`, `-reset` (epoch seconds) and `-resource` (`core` or `search`). `GET /rate_limit` does not count against the limit.
- When a limit is used up GitHub answers **403** (sometimes 429). The app treats both as "rate limited" (`isRateLimited` in `cache/github-cache.ts`).
- `raw.githubusercontent.com` (file contents) has **no documented API limit**. It is not a guaranteed service: under heavy use it can answer 429, and it can lag a few minutes behind a commit. Not tested under load.

## What costs what in the app

| Feature | Signed out | Signed in |
|---------|-----------|-----------|
| Read a doc's content | raw file, no API call | contents API (core), falls back to raw on 403/429 |
| Home list, doc metas, sub page titles, tree | `index.json` + `index-<n>.json` through raw; without an index the issues API (core) | issues API (core); index only when the quota is gone |
| Tag list (tags cloud, chip colours) | manifest `index.json`; without it the labels API (core) | labels API (core); index when the quota is gone |
| Docs with a tag (search by tag, tags cloud list) | all index shards; without them the label **search** (search budget), then the issue list (core) | issue list (core); then index; then label search |
| Text search | local search over docs already read, plus GitHub issue search (search budget) | the same, plus code search (needs the token, 10 per minute) |
| A doc's commit history | commits API (core) | commits API (core) |
| Create, edit, delete, upload, tag changes | not possible | contents / issues / labels APIs (core) |
| Sign in check (`/me`) | n/a | `GET /user` (core), once |

Raw has no limit to count, the index files turn the common reads into raw reads, and the search budget carries what is left. So a signed-out visitor spends the 60 per hour only on the commit history and on the fallbacks when no index exists.

## Where the code decides

- `github/repository.ts`: `searchIssue` (free text), `searchIssuesByLabel` (`label:"name"`, open issues, `sort: updated`), `searchCode`, `getContentsRaw`.
- `cache/github-cache.ts`: the order of the ways to read (`#usesRaw()` is "signed out"), `isRateLimited`, the fallbacks in `readBulkMeta`, `readMeta`, `listLabels`, `docsWithTag`, `readContent`.
- `cache/index-file.ts` and `cache/index-reader.ts`: the sharded index (format and reader, see the plan, Phase 6).
- `github/storage.ts`: signed out, the repository lookup is skipped (it would cost one of the 60).

## Search qualifiers worth knowing

- Tags are issue labels. Free text does **not** match label names; use the qualifier: `label:"markdown"`. Several labels in one query mean all of them; `label:"a,b"` means either.
- `state:open` leaves out closed issues, and a closed issue is a deleted doc.
- The search index can lag behind a new label or edit by a short time.

## Not done / open

- **Nobody writes the index yet.** Until `iam-data` has `index.json`, signed-out lists use the core API (60 per hour per IP). Who writes it (a GitHub Action or the app) is open.
- **Commit history** has no quota-free source. A generated history file would be needed.
- A message in the UI when a limit is hit (the app logs it and falls back silently). Possible: show "GitHub request limit reached, try again at HH:MM" from `x-ratelimit-reset`.
- Raw behaviour under load is untested; jsDelivr (`cdn.jsdelivr.net/gh/<user>/<repo>@<branch>/<file>`) or GitHub Pages could serve the same files as a fallback if raw ever throttles (they cache for a while, so they suit old shards better than the newest one).

## Building the index (Action)

`scripts/build-index.ts` writes `index.json` and `index-<n>.json` from the issues (closed issues kept, marked deleted).
It only rewrites files whose content changed, so a run with no changes makes no commit.

    GITHUB_TOKEN=... node scripts/build-index.ts metasong/iam-data ./out

Not added to `iam-data` yet. The ready workflow is `doc/iam-data-build-index.yml` (copy it to `iam-data/.github/workflows/`).
It needs the script on the default branch of `metaseed/iam`, so push iam-next first. Triggers: issue and label events,
`workflow_dispatch` and a nightly run as a drift guard.

