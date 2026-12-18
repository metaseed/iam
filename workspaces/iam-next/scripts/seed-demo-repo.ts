// Fills an EMPTY data repository with a demo tree of docs (sub pages on several levels, tags) that shows the markdown
// features. Made for sensume/sensume.
//
//   node scripts/seed-demo-repo.ts <owner/repo> [--origin http://localhost:5180/]
//
// Needs the `gh` CLI signed in with write access. It refuses to run when the repo already has issues (doc ids are issue
// numbers). For each doc it creates the issue, commits `documents/<id>.md` and writes the meta into the issue body, the
// same three things the app does when it saves a new doc. `--origin` only decides where the "please visit" link in the
// issue body points (the app does not use it).
//
// To change a demo doc afterwards, edit it in the app (or rerun on a fresh repo): the ids are not stable.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { metaFromContent } from '../src/cache/doc-meta.ts'

const repo = process.argv[2]
const originAt = process.argv.indexOf('--origin')
const origin = originAt > 0 ? process.argv[originAt + 1]! : 'http://localhost:5180/'
if (!repo || repo.startsWith('--')) {
	console.error('usage: node scripts/seed-demo-repo.ts <owner/repo> [--origin http://localhost:5180/]')
	process.exit(2)
}

const F = '```'
const AUTHOR = 'Sensume Demo <demo@sensume.com>'

interface Page {
	title: string
	tags: string[]
	/** the doc text after the title line and the head meta; its first `*italic*` becomes the summary */
	body: string
	children?: Page[]
}

const tour: Page = {
	title: 'Sensume Markdown Tour',
	tags: ['demo', 'markdown', 'tour'],
	body: `*A guided tour of what a Sensume doc can show. Every page below is a sub page of this one.*

Each doc is plain markdown in a GitHub repository, with a few extras. Open the pages in any order; the tags at the top
of each page lead to the others on the same topic.

[[toc]]

## How this demo is built

- The pages form a **tree**: this page has five sections, most sections have pages of their own, and a few go deeper.
- The sub pages are listed under the title of each page, as cards or as a tree (switch with the buttons there).
- The **tags** are GitHub labels on the doc's issue; click one to list every doc that has it.
- Open the **Doc tree** button in the top bar to see the whole structure at once.

::: warning This is a demo repository
The docs here are examples. Edit them freely in your own copy.
:::
`,
	children: [
		{
			title: 'Text and Typography',
			tags: ['markdown', 'text'],
			body: `*Inline formatting, lists and the small things around them.*

Text is written as in any markdown: headings with \`#\`, paragraphs separated by a blank line, and a line break by two
spaces at the end of a line.

## Typographic replacements

(c) (r) (tm) +- ... -- --- "smart quotes" and 'single quotes' become proper characters.

## Horizontal rule

---

The two pages below go into inline formatting and into lists.
`,
			children: [
				{
					title: 'Emphasis, Marks and Scripts',
					tags: ['markdown', 'text', 'inline'],
					body: `*Bold, italic, strike, underline, marks, sub and superscript, emoji.*

## Emphasis

**bold**, _italic_, **_both_**, ~~strikethrough~~

## Extra inline marks

- ++inserted text++ (underlined)
- ==marked text== (highlighted)
- Water is H~2~O and the 29^th^ day
- Keyboard keys: <kbd>Ctrl</kbd> + <kbd>S</kbd>
- Emoji: :smile: :rocket: :tada:

## Inline code and escaping

Use \`inline code\`; to show a tag instead of rendering it, escape it: \\<ins>not underlined\\</ins>.
`,
				},
				{
					title: 'Lists, Tasks and Definitions',
					tags: ['markdown', 'lists'],
					body: `*Bullets, numbers, task lists and definition lists.*

## Lists

- first item
- second item
  - nested item
  - another nested item
- third item

1. one
2. two
3. three

## Task list

- [x] Write the markdown
- [x] Save it to GitHub
- [ ] Share the link

## Definition list

Term
: The word being defined.

Sub page
: A doc that belongs to another doc and is listed on its page.

Tag
: A GitHub label on a doc's issue, used to group docs.

The next page goes deeper into nesting.
`,
					children: [
						{
							title: 'Nested Lists in Depth',
							tags: ['markdown', 'lists'],
							body: `*Four levels of the tree: this page is a sub page of a sub page of a sub page.*

1. Level one
   1. Level two
      - Level three bullet
        - Level four bullet
      - Back on level three
   2. Level two again
2. Level one again

> Quotes can nest too.
>
> > A quote inside a quote.
> > - with a list inside
`,
						},
					],
				},
			],
		},
		{
			title: 'Links, Images and Notes',
			tags: ['markdown', 'media'],
			body: `*Links, pictures, footnotes and abbreviations.*

## Links

- A plain address is linked by itself: https://github.com
- A named link: [Sensume on GitHub](https://github.com/sensume)
- A link with a hover title: [GitHub](https://github.com "The home of this data")

Pictures and notes have their own pages.
`,
			children: [
				{
					title: 'Images and Sizes',
					tags: ['markdown', 'media', 'images'],
					body: `*Pictures load lazily and can be sized in the link.*

## Default size

![Minion](https://octodex.github.com/images/minion.png)

## Sized with =WIDTHxHEIGHT

![Small minion](https://octodex.github.com/images/minion.png =120x)

The first picture of a doc becomes the picture on its card in the home list.
`,
				},
				{
					title: 'Footnotes and Abbreviations',
					tags: ['markdown', 'notes'],
					body: `*Notes at the bottom of the page and hover text for abbreviations.*

## Footnotes

Here is a sentence with a footnote.[^first] And another one.[^second]

[^first]: The first footnote. It **can have markup**.
[^second]: The second footnote.

## Abbreviations

The HTML specification is maintained by the W3C. Hover over the abbreviations to see their meaning.

*[HTML]: Hyper Text Markup Language
*[W3C]: World Wide Web Consortium
`,
				},
			],
		},
		{
			title: 'Code',
			tags: ['markdown', 'code'],
			body: `*Code blocks: highlighting, line marks and a Run button for JavaScript.*

A fenced block gets a toolbar to copy the code, wrap long lines and open it full screen.

${F}ts
function greet(name: string): string {
  return \`Hello, \${name}\`;
}
${F}

The next pages show highlighting in detail and how to run code.
`,
			children: [
				{
					title: 'Syntax Highlighting and Line Marks',
					tags: ['code', 'highlight'],
					body: `*Name the language after the fence; add line numbers in braces to mark lines.*

## TypeScript

${F}ts
interface Doc { id: number; title: string; tags: string[] }
const docs: Doc[] = [{ id: 1, title: 'Hello', tags: ['demo'] }];
${F}

## Marked lines: {2, 4-5}

${F}js {2, 4-5}
const a = 1;
const b = 2;   // marked
const c = 3;
const d = 4;   // marked
const e = 5;   // marked
${F}

## Other languages

${F}json
{ "name": "sensume", "demo": true }
${F}

${F}css
.card { display: grid; gap: 8px; }
${F}
`,
				},
				{
					title: 'Running JavaScript',
					tags: ['code', 'run'],
					body: `*A js block has a Run button; the output appears under it.*

The code runs in a sandboxed frame, so it cannot read the page or your sign-in. Press **Run** on each block.

${F}js
console.log('Hello from a doc');
console.log([1, 2, 3].map((n) => n * n));
${F}

${F}js
const sum = (...n) => n.reduce((a, b) => a + b, 0);
console.log('sum', sum(1, 2, 3, 4));
${F}
`,
					children: [
						{
							title: 'Sharing State Between Blocks',
							tags: ['code', 'run'],
							body: `*Blocks of one doc run in the same scope, so the second can use what the first stored.*

Run the first block, then the second, then the second again.

${F}js
this.count = 10;
console.log('count is', this.count);
${F}

${F}js
this.count = (this.count ?? 0) + 1;
console.log('count is now', this.count);
${F}
`,
						},
					],
				},
			],
		},
		{
			title: 'Diagrams and Math',
			tags: ['markdown', 'diagrams', 'math'],
			body: `*Formulas and diagrams written as text.*

Both are drawn in the page when the doc opens, and only load their code when a doc needs them. The two sub pages
below show math (KaTeX and AsciiMath) and Mermaid diagrams.
`,
			children: [
				{
					title: 'Math with KaTeX and AsciiMath',
					tags: ['math'],
					body: `*Inline and block formulas, in LaTeX or AsciiMath.*

## Inline

LaTeX in backticks between dollar signs: \`$E = mc^2$\`

AsciiMath between at signs: \`@sum_(i=1)^n i = (n(n+1))/2@\`

## Block

${F}math
\\int_0^1 x^2 \\, dx = \\frac{1}{3}
${F}

${F}AsciiMath
sqrt(a^2 + b^2)
${F}
`,
				},
				{
					title: 'Mermaid Diagrams',
					tags: ['diagrams', 'mermaid'],
					body: `*Flowcharts and sequence diagrams from a fenced block.*

## Flowchart

${F}mermaid
graph LR
  A[Write markdown] --> B[Save]
  B --> C{Signed in?}
  C -- yes --> D[Commit to GitHub]
  C -- no --> E[Sign in first]
${F}

## Sequence diagram

${F}mermaid
sequenceDiagram
  participant You
  participant App
  participant GitHub
  You->>App: Save doc
  App->>GitHub: Commit file and update issue
  GitHub-->>App: OK
  App-->>You: Saved
${F}
`,
				},
			],
		},
		{
			title: 'Callouts, Tables and Quotes',
			tags: ['markdown', 'layout'],
			body: `*Blocks that give a page structure.*

## Callout

::: warning Heads up
A callout is a fenced block with the name \`warning\` and an optional title.
:::

## Table

| Feature  | Where it shows        | Cost |
|----------|-----------------------|:----:|
| Tags     | Labels on the issue   | free |
| Sub page | List at page bottom   | free |
| Search   | Search page and index | free |

## Quote

> Plain text in a file, structure in the tree.

One more page: a little program that runs inside the text.
`,
			children: [
				{
					title: 'Live Lisp',
					tags: ['lisp', 'dynamic'],
					body: `*A small Lisp expression written in the text is evaluated when the page opens.*

## Arithmetic

The sum of 1, 2, 3 and 4 is *(+ 1 2 3 4)*.

## Conditions

*(if (< 1 2) 'one is smaller' 'two is smaller')*

## Make HTML

*(,b .: 'bold from Lisp')*
`,
				},
			],
		},
	],
}

// ---- GitHub access through the gh CLI ----

const tmp = mkdtempSync(join(tmpdir(), 'sensume-seed-'))
const bodyFile = join(tmp, 'body.json')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function gh(args: string[], body?: unknown): any {
	if (body !== undefined) writeFileSync(bodyFile, JSON.stringify(body))
	const r = spawnSync('gh', ['api', ...args, ...(body !== undefined ? ['--input', bodyFile] : [])], { encoding: 'utf8', maxBuffer: 1 << 28 })
	if (r.status !== 0) throw new Error(`gh api ${args.join(' ')}\n${r.stderr}`)
	return r.stdout ? JSON.parse(r.stdout) : undefined
}

interface Made {
	page: Page
	id: number
	kids: Made[]
}

/** Creates the issues first (the ids are the issue numbers, and a parent needs the ids of its children). */
async function createIssues(page: Page): Promise<Made> {
	const issue = gh(['-X', 'POST', `repos/${repo}/issues`], { title: page.title })
	console.log(`#${issue.number} ${page.title}`)
	await sleep(1000)
	const kids: Made[] = []
	for (const child of page.children ?? []) kids.push(await createIssues(child))
	return { page, id: issue.number, kids }
}

const docText = (m: Made): string => {
	const meta = [
		`author: ${AUTHOR}`,
		'version: 1.0.0',
		...(m.kids.length ? [`subPage: [${m.kids.map((k) => k.id).join(', ')}]`] : []),
		`tag: [${m.page.tags.join(', ')}]`,
		'enable: [toc]',
	].join('\n')
	return `# ${m.page.title}\n---\n${meta}\n---\n${m.page.body}`
}

async function writeDocs(m: Made): Promise<void> {
	const content = docText(m)
	const path = `documents/${m.id}.md`
	const file = gh(['-X', 'PUT', `repos/${repo}/contents/${path}`], {
		message: `${m.page.title}, ver: 1.0.0, change: create document`,
		content: Buffer.from(content, 'utf8').toString('base64'),
	})
	const issue = gh([`repos/${repo}/issues/${m.id}`])
	const url = `${origin}doc?id=${m.id}&f=md&src=${encodeURIComponent(repo.toLowerCase())}&title=${encodeURIComponent(m.page.title)}`
	const { metaStr } = metaFromContent(m.id, content, url, 'md', new Date(issue.created_at), new Date(file.commit.committer.date), {
		version: '1.0.0',
		subPage: m.kids.map((k) => k.id),
		enable: ['toc'],
		tag: m.page.tags,
	} as never)
	gh(['-X', 'PATCH', `repos/${repo}/issues/${m.id}`], { title: m.page.title, body: metaStr, labels: m.page.tags })
	console.log(`written ${path}`)
	await sleep(1000)
	for (const k of m.kids) await writeDocs(k)
}

try {
	const existing = gh([`repos/${repo}/issues?state=all&per_page=1`])
	if (existing.length > 0) throw new Error(`${repo} already has issues; refusing to seed it.`)
	const root = await createIssues(tour)
	await writeDocs(root)
	console.log(`finished: root doc is #${root.id}`)
} finally {
	rmSync(tmp, { recursive: true, force: true })
}
