# Market research: similar products and how they earn

Status: first draft (Dec 15), written from general knowledge and chat discussion. **Nothing here is verified against current sources.** Figures (prices, dates, limits) must be checked before they are used in a decision or in public text. Companion to [release-and-distribution-plan.md](./release-and-distribution-plan.md) (section 5, community and commercial).

## 1. What iam is, for comparison

A browser-only app (PWA) with no server and no database. Data lives in the user's own GitHub repo: docs are issues, tags are labels, and a GitHub Action builds a prebuilt index. Works signed out for public repos (read only) and signed in for editing. Hosted instance or self-hosted template.

## 2. Similar products

| Group | Examples | Overlap with iam | Difference |
|---|---|---|---|
| Git-backed CMS | Decap CMS (ex Netlify CMS), TinaCMS, Sveltia CMS | GitHub login, content in your repo, no database, small OAuth proxy | Site content editors, not a personal or team knowledge base; no tags, search or issue model |
| Local-first notes | Obsidian (+ Obsidian Git), Logseq | Plain files, can sync through git | Desktop-first; no hosted browser app working straight from a repo |
| Docs sites | Docusaurus, MkDocs, VitePress, Docsify, GitBook | Readers browse without login; content from a repo | Built from files at build time; no in-app editor; GitBook hosts the content itself |
| Server wikis | Wiki.js, BookStack, Outline | Team knowledge base | Need a server and database, which iam avoids |
| GitHub as storage | Utterances, Giscus, GitHub Wiki | Same "GitHub is the backend" idea | Comments only, or weak search and structure |

**Gap iam can claim:** a personal or team knowledge base with tags and search that needs no server and no database, and whose data the user owns.

## 3. Decap CMS history (lessons)

- Started 2015-2016 as Netlify CMS: a React single-page app in `/admin`, content as Markdown/YAML/JSON in git, `config.yml` for content types, editorial workflow through pull requests.
- Popular with static site generators (Jekyll, Hugo, Gatsby, Eleventy).
- Slowed around 2021-2022 as Netlify's attention moved elsewhere; forks and alternatives appeared.
- Renamed Decap CMS and handed to community stewardship in early 2023 (maintained largely by an agency and volunteers).
- Netlify Identity and Git Gateway were later deprecated; GitHub OAuth with a self-hosted proxy is now the standard route.
- Revenue: none directly. Free, MIT licensed. It was an ecosystem and marketing cost for Netlify; no public financial figures known.

Lessons:
- The OAuth proxy is the main pain point. Ship a ready Worker and clear docs (already planned).
- Do not depend on one company's identity service; keep auth GitHub-only.
- Maintainer momentum matters; decide early how the project is sustained.

## 4. How note and docs apps earn money

| Revenue source | Examples | Why users pay |
|---|---|---|
| Sync and hosting | Obsidian Sync, Evernote | Works across devices with no setup, encrypted, backed up |
| Publishing | Obsidian Publish, Notion public pages, GitBook | Hosted public site, custom domain, search, no setup |
| Team collaboration | Notion, Confluence, Slite, Coda | Real-time editing, permissions, comments, SSO, audit logs |
| AI features | Notion AI, Mem, Reflect | Search, summaries, Q&A, charged per seat |
| Support and compliance | Enterprise plans | SLAs, security review, data residency |
| Lock-in and network effects | Notion, Roam | Templates, integrations, shared workspace |

Why it works for them: they run servers (recurring cost, subscription is natural), they hold the data or the collaboration layer, teams pay per seat, and a free tier converts a small share of users. Obsidian (free app, paid add-on services) is the closest model.

Why it is harder for iam: "your data stays in your repo, no database" removes much of what others charge for (hosting, sync, lock-in). GitHub already gives sync, history and backups for free.

## 5. Reference: Obsidian Publish

- Paid add-on that publishes selected notes as a site at `publish.obsidian.md/<site>` or a custom domain. Readers need no account.
- Features (to verify): wikilinks, backlinks, graph view, full-text search, custom domain with HTTPS, custom CSS and JS, password protection, analytics, several sites per subscription.
- Price (to verify): roughly $8-10 per site per month on annual billing.
- Complaints: content hosted on Obsidian's servers, limited customization, cost per site; free alternatives (Quartz, Digital Garden, MkDocs, Jekyll + Pages) need technical setup, which is the gap Publish sells.
- Relevance: a hosted iam with public profile pages, custom domain and white-label is close to Publish. Advantage: content stays in the user's repo, nothing is uploaded to us, and GitHub Pages is a free baseline.

## 6. Where iam can earn

Matches section 5 of the release plan.

- **Team layer:** permissions UI, private team wikis, org setup guidance (GitHub's access screens confuse non-technical users).
- **Hosted convenience:** managed instance, custom domain, white-label, support.
- **Publishing:** polished public site or profile page straight from the repo, no upload step.
- **AI:** search and summaries over the repo, per seat or by usage.
- **Services:** setup and support for companies.

Main risk (same as Decap): the free open core will not pay by itself. State early what is paid.

## 7. Risks to keep in view

- Legal and abuse handling for public pages (terms, report path, DMCA agent, blocklist): see the discussion in the release plan.
- Anonymous visitors hit GitHub's low unauthenticated limits; a CI-built index (including a search index) is needed for a good experience.
- Each team must install the GitHub App on its own org or repo (onboarding friction).

## 8. To verify and research next

- [ ] Current pricing and features: Obsidian Sync and Publish, GitBook, Notion, Outline.
- [ ] Decap, Tina and Sveltia: current activity, adoption (npm downloads, stars), sponsorship.
- [ ] Any direct competitor using GitHub issues as the document store.
- [ ] Target segments: personal users, small teams, open-source projects, companies. Pick one first.
- [ ] Willingness to pay: interviews or a waitlist before building paid features.
- [ ] Legal review (DMCA, EU DSA, GDPR) before launching public profile pages.
