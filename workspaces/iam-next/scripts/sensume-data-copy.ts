// Copies a data repository (files, history, labels, issues, comments) into another repo.
// Used once to create metasong/sensume from metasong/iam-data; reusable for any data repo.
//
//   node scripts/sensume-data-copy.ts <source owner/repo> <destination owner/repo> [--skip-git]
//
// Needs the `gh` CLI signed in with access to both repos. The destination repo must exist and
// have NO issues yet (issue numbers are kept: #1 stays #1, which the index and links rely on).
// What is not kept: original authors (all become you), timestamps (each comment gets a
// "copied from" line), reactions, and issue events. Closed issues are closed again.
// Pull requests are skipped (they are not data). Uses about 1.2 s per issue to stay polite.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [src, dst] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const skipGit = process.argv.includes('--skip-git')
if (!src || !dst) {
  console.error('usage: node scripts/sensume-data-copy.ts <source owner/repo> <destination owner/repo> [--skip-git]')
  process.exit(2)
}

const tmp = mkdtempSync(join(tmpdir(), 'sensume-copy-'))
const bodyFile = join(tmp, 'body.json')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function run(cmd: string, args: string[], cwd?: string): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, cwd })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr}`)
  return r.stdout
}

function gh(args: string[], body?: unknown): string {
  if (body !== undefined) writeFileSync(bodyFile, JSON.stringify(body))
  return run('gh', ['api', ...args, ...(body !== undefined ? ['--input', bodyFile] : [])])
}

// `--jq .[]` prints one JSON value per line across all pages (works without `--slurp`).
function list(path: string): any[] {
  return gh([path, '--paginate', '--jq', '.[]']).split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

try {
  const existing = JSON.parse(gh([`repos/${dst}`]))
  if (existing.open_issues_count > 0 || list(`repos/${dst}/issues?state=all&per_page=1`).length > 0) {
    throw new Error(`${dst} already has issues; refusing to copy (numbers would shift).`)
  }

  if (!skipGit) {
    console.log('git: mirror push')
    const mirror = join(tmp, 'mirror')
    run('git', ['clone', '--mirror', `https://github.com/${src}.git`, mirror])
    run('git', ['push', '--mirror', `https://github.com/${dst}.git`], mirror)
  }

  const labels = list(`repos/${src}/labels?per_page=100`)
  for (const l of labels) {
    const body = { name: l.name, color: l.color, description: l.description ?? '' }
    try {
      gh(['-X', 'POST', `repos/${dst}/labels`], body)
    } catch {
      gh(['-X', 'PATCH', `repos/${dst}/labels/${encodeURIComponent(l.name)}`], body)
    }
  }
  console.log('labels:', labels.length)

  const issues = list(`repos/${src}/issues?state=all&per_page=100&direction=asc&sort=created`)
    .filter((i) => !i.pull_request)
    .sort((a, b) => a.number - b.number)
  console.log('issues:', issues.length)

  let expected = 1
  for (const i of issues) {
    if (i.number !== expected) throw new Error(`gap in numbers at #${expected} (next is #${i.number}); stopping`)
    const made = JSON.parse(
      gh(['-X', 'POST', `repos/${dst}/issues`], {
        title: i.title,
        body: i.body ?? '',
        labels: i.labels.map((l: { name: string }) => l.name),
      }),
    )
    if (made.number !== i.number) throw new Error(`number mismatch: #${i.number} became #${made.number}`)
    if (i.state === 'closed') {
      gh(['-X', 'PATCH', `repos/${dst}/issues/${made.number}`], {
        state: 'closed',
        state_reason: i.state_reason ?? 'completed',
      })
    }
    if (i.comments > 0) {
      for (const c of list(`repos/${src}/issues/${i.number}/comments?per_page=100`)) {
        gh(['-X', 'POST', `repos/${dst}/issues/${made.number}/comments`], {
          body: `${c.body}\n\n_(copied from ${c.user.login}, ${c.created_at})_`,
        })
      }
    }
    expected++
    if (i.number % 20 === 0) console.log('done #' + i.number)
    await sleep(1200)
  }
  console.log('finished')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
