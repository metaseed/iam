# Plan: Rewrite IAM (Angular 17) on std-ui

Status: **Phase 0 complete** (see [phase-0-findings.md](./phase-0-findings.md)). Phases 1-7 are planned, not started.

## Decisions so far

| Topic | Decision |
|-------|----------|
| UI components (G1) | **Under review (Dec 7): replace Web Awesome with an in-house, framework-free layer** (CSS tokens + native HTML elements + a few `UIElement` pieces). Reason: Web Awesome depends on Lit; the pure-CSS libs checked were archived (Pico, Shoelace) or only style (Bulma has no behavior or design standard; Bootstrap overlays need its JS). Web Awesome stays until each piece is replaced, page by page. See "In-house UI layer" below. |
| New app location | `M:\Workspace\iam\workspaces\iam-next`, a member of the root workspaces list alongside `workspaces/iam` and `workspaces/server`. |
| std-ui consumption | **Relative path aliases** to the sibling checkout `M:\Workspace\std-ui\src\{core,ext,router}\src` (set in `iam-next/vite.config.ts` and `tsconfig.json`). Not published or linked for now. Revisit before cutover. |
| Toolchain | Vite + esbuild TS transform (stage-3 decorators), TypeScript 7 (needed for the Navigation API types in std-ui), vitest. |
| Install | Root monorepo uses yarn (`engines`, `yarn.lock`), so install from `M:\Workspace\iam` with yarn. Standalone fallback inside `iam-next` is `npm install --workspaces=false --include-workspace-root=false`. Plain `npm install` at the root fails on the Angular app's peer dependencies. |
| First slice | Read-only doc view `/doc?id=N&f=md`, done. |

## 1. Goal and scope

Rewrite the IAM app (Markdown doc editor/viewer backed by GitHub, PWA) on std-ui (`@std-ui/core`, `@std-ui/ext`, `@std-ui/router`): Web Components, signals, tagged templates, no Angular runtime.

Non-goals: changing features or the data model. The GitHub storage format and doc model stay the same.

## 2. Current state

IAM (Angular 17):
- About 250 TS files, 45 components, 48 services, 230 RxJS usages.
- Feature areas: `home` (doc list, tree, tags), `markdown` (viewer, editor), `search`, `me`, `net-storage/github`, `cache`, `database` (IndexedDB), `shared` (split-pane, bottom-nav, float-button, dialogs), `core` (services).
- Angular Material/CDK: dialog, snack-bar, bottom-sheet, input, chips, autocomplete, tabs, sidenav, menu, tree, drag-drop, layout.
- Routing: lazy modules, a preloading strategy, route reuse for home, `canDeactivate`.
- Local packages: `rx-store`, `lisp.js`, `angular-hotkey`, `spinner`.

std-ui provides: `UIElement`, templates and directives, signals/`state()`, `toSignal`, `@provide`/`@consume`, form state and validators, `virtualize`, and a Navigation API router. It has no component library, overlay layer, HTTP layer, async-resource primitive or PWA support.

## 3. Gap summary (updated after Phase 0)

| # | Gap | Severity | Status / resolution |
|---|-----|----------|---------------------|
| G1 | No UI component library | Blocking | **Decided:** Web Awesome. Remaining work: theming and IAM-specific components |
| G2 | No overlay primitive (dialog, bottom-sheet, snack-bar, menu, autocomplete, tooltip) | Blocking | Use Web Awesome dialog, drawer, dropdown, tooltip; add a thin service for snack-bar/toasts and bottom-sheet. Verify coverage in Phase 1 |
| G3 | No service layer/DI for 48 services | Blocking | Module singletons, `@provide` for context-scoped ones. Config already ported (`src/config.ts`) |
| G4 | No HTTP layer | Important | `fetch` wrapper with interceptors, retry/backoff, abort. Read path started (`src/github/client.ts`) |
| G5 | No async/effect primitive (`rx-store` effects) | Important | First cut done: `src/lib/resource.ts` (abort, loading, error). Needs timeout, retry, mutation support |
| G6a | Router: scroll restoration | n/a | **Not a gap.** The Navigation API handles it |
| G6b | Router: route reuse / keep-alive | Important | **Confirmed gap.** `<std-outlet>` reuses an element only while route and tag are unchanged. Needed for home. Upstream std-ui feature |
| G6c | Router: preloading | Medium | **Confirmed gap**, small: call `route.lazy()` on idle or hover |
| G7 | Template conditionals/lists | n/a | **Not a gap.** `t` handles `null`/`false`, arrays, nested templates; `mapByKey` for keyed lists |
| G8 | Gestures (HammerJS) and hotkeys (Mousetrap) | Medium | Custom attributes `gesture` and `hotkey` |
| G9 | PWA: service worker, update prompts, push | Medium | Hand-written SW or Workbox, manifest |
| G10 | Theming (Material provided it) | Medium | Web Awesome theme and CSS variable tokens, light/dark |
| G11 | Tooling | Low | **Done** in the spike: Vite, vitest, TS 7 |
| G12 | `@HostListener`/`@HostBinding` equivalents | Low | **Minor.** No decorators; use `connect()`/`disconnect()` or `addClassHooks` |
| G13 | `@searchParam`/`@routeParam` unavailable in `connect()` (new) | Low | **Fixed** in std-ui (`beforeConnect` hook + regression test) |

Reusable as-is (framework-independent): markdown-it and its plugins, mermaid, KaTeX, Prism, CodeMirror, Quill, Fuse.js, pica, `lisp.js`, the doc model, the IndexedDB layer.

**Needs a real port (corrected):** `net-storage/github` (built on `HttpClient`, `@Injectable` and RxJS) and the `rx-store` document store/effects.

The viewer elements (toc, tags, version, subpage, code-example) are already custom elements, which fits std-ui well.

## 4. Where the work lives

- **std-ui core/ext/router:** only generic, reusable pieces (G6b, G6c, G8, G13, possibly the async resource from G5).
- **IAM app (`iam-next`):** services, HTTP, PWA, features, IAM-specific components (G3, G4, G9).

## 5. Phases

### Phase 0: Spike and decisions: DONE
- G1 decided (Web Awesome). G6, G7, G12 verified.
- `iam-next` skeleton running with Vite, TS 7, vitest; std-ui via relative paths.
- Vertical slice: read-only doc view against the real `metasong/iam-data` repo (config, `fetch` client, head-meta parsing, markdown-it, router, resource helper, Web Awesome callout/spinner/badge, sub-page links).
- Result: `tsc` clean, 4 tests pass, production build about 83 kB gzip JS + 15 kB gzip CSS.

### In-house UI layer (proposed Dec 7, replaces G1/G2/G10 as "Web Awesome")
Principles: standard CSS only (custom properties, `light-dark()`, `@layer`, `@scope`), native elements first, a custom element only where CSS cannot do it. Material 3 roles are the visual reference; nothing is imported from it.
- **Tokens** (`ui/tokens.css`): color roles, space, radius, type, shadow, motion; dark mode through `color-scheme` set from `data-theme` on `<html>` (`theme.ts` now sets it next to `wa-dark`).
- **Native elements** (`ui/base.css`, opt-in under `.iam-ui` so it coexists with Web Awesome): button (`primary`, `danger`, `text`), text input/textarea/select with `:user-invalid`, chip, card, `<dialog>`.
- **Overlays on the platform:** dialog/confirm/alert = `<dialog>` + `showModal()` (`ui/native-dialog.ts`, same call shape as `dialogs.ts`); next: bottom sheet and drawer = `<dialog>`, snackbar and menu = `popover`, tooltip = `popover` (+ anchor positioning), tree = nested `<details>`, autocomplete = `<datalist>`.
- **Custom elements still needed:** split pane, tree keyboard behaviour, tabs, bottom nav, float button (the last two exist), `<iam-input>` (form binding).
- **Slice done:** `/ui-lab` page (`pages/ui-lab.ts`) shows tokens, buttons, input, chips, card and the native confirm; `tsc` clean, 249 tests pass. **Not browser-checked yet.**
- **Step 2 done (code only, not browser-checked):** `ui/native-snackbar.ts` (a manual `popover` stack, `role=status`/`alert`, action button, same call shape as `snackbar.ts`) and `panel()` / `bottomSheet()` in `ui/native-dialog.ts` (a `<dialog>` with `bottom` or `start` placement, backdrop click closes, slide animation off under `prefers-reduced-motion`). They are on `/ui-lab`. jsdom has no `showModal` or `popover`, so these need browser or Playwright checks, not vitest.
- **Colour theme: new, not the old Material one (Dec 7).** "Indigo ink and teal", in `ui/tokens.css`: primary indigo (light `#3949ab`, dark `#aab4f5`), accent teal (`#00695c` / `#4db6ac`), blue-tinted surfaces (page `#f7f8fc` / `#12141d`, cards `#fff` / `#1c1f2b`), text `#1a1c25` / `#e7e9f3`, muted `#575c70` / `#a4a9bf`, error `#b3261e` / `#f2b8b5`, one dark snackbar bar in both themes with a teal action. All 30 text/border/focus pairs pass WCAG AA (`node scripts/contrast.mjs`; text 4.5:1, borders and focus 3:1), so change a colour in the script and the tokens together. **Shape, type and elevation still follow the original app** (rule from the owner: for those, read the old `workspaces/iam/src/styles` and the matching `*.component.scss` first): 4px radius, round chips, the old font stacks, body 18px / 28px, Material elevations 2 and 24; layout facts such as the doc card (max 400px, title 22px x 3 lines, summary 16px x 6 lines) and bottom nav (label 12px, icon 28px) come from there too. Not copied: the old 62.5% root font size.- **Step 3 done (code and jsdom tests, not browser-checked):** `ui/iam-tabs.ts` (`<iam-tabs>`: tablist, roving tabindex, arrows/Home/End, `iam-tab-change`), `ui/iam-split.ts` (`<iam-split>`: window splitter, pointer drag, arrow/Home/End keys, `position` 10-90 %, `vertical`, `iam-split-change`), `ui/tree.ts` (`treeKeys`: Up/Down/Home/End/Left/Right over nested `<details>`; styles in `base.css`). All plain custom elements or functions, no std-ui or Web Awesome. 8 tests in `ui/native-ui.test.ts`; `tsc` clean. All three are on `/ui-lab`. Lazy-loaded tree children (the doc tree) are not wired yet.
- **Delete with countdown (Dec 7; 6 new tests in `ui/native-snackbar.test.ts`, `tsc` clean; not browser-checked):** `snackbar(message, { countdown: { seconds, onExpire, onCancel } })` shows a ring that empties, the seconds inside and a ✕ to cancel. The dangerous action runs only at 0 (`onExpire`); ✕ runs `onCancel` instead; exactly one of them, once. The timer pauses while the pointer or focus is on the bar and resumes with the time left, and `onExpire` runs at once on `pagehide` / `visibilitychange: hidden` so a delete the user asked for is not lost. The ring is `aria-hidden`; the ✕ has a name (`Cancel: <message>`); reduced motion drops the ring animation (the number stays). Home now deletes this way (no confirm dialog): the doc is hidden at once (`#pending`), really deleted after 6 s, and comes back on cancel or on a failed delete. Not for deleting a tag used by many docs: keep a confirm dialog there. Demo: `/ui-lab`, "Delete with countdown".
- **Home migrated (Dec 7; `tsc` clean, 263 tests pass; browser-checked in the dark theme: card grid, delete countdown with the doc hidden and the ring at 5, tags modal):** `pages/home.ts` has no Web Awesome left. Cards follow the old `doc-item.component.scss` (max 400px, title 22px x 3 lines, summary 16px x 6 lines, id small and grey top right, delete button shown on hover and always on touch screens). New shared pieces: `modal()` (a titled `<dialog>` with a close button) in `ui/native-dialog.ts`, `svgIcon()` in `ui/icons.ts`, and `.spinner`, `.callout` (`warning`, `danger`), `button.icon` in `base.css`; `--iam-warning` token (contrast checked). The tree opens in a side `panel()` and the tags cloud in a `modal()`; **their insides still use `wa-*`** (`doc-tree-view.ts`, `tags-cloud.ts`), which are the next pages to migrate. Not checked: light theme, the tree panel, keyboard use of the modal.
- **Tags cloud and doc tree migrated (Dec 7; `tsc` clean, 263 tests pass; browser-checked in the dark theme: tree panel with a node expanded and lazy children, tags modal with a tag selected; no write was run):** `pages/tags-cloud.ts` uses native `<label>`/`<input>`, `.chip`, `.callout`, `.spinner` and the native `confirm()`; `pages/doc-tree-view.ts` is nested `<details>` (`role=tree`, children read on first open, "Loading..." row, `treeKeys` for the arrow keys). **Home, tags cloud and doc tree no longer use `wa-*`.** Finding: Web Awesome's global stylesheet restyles every native `<details>`/`summary` (border, padding, its own chevron), so `base.css` overrides it for the tree; that clash disappears when Web Awesome is removed. Not checked: light theme, keyboard use of the tree in a real browser, the tag add/change/delete writes. Still on Web Awesome: app shell (`app.ts`), gallery, `iam-input`, `float-button`, `reading-progress`, `toc`, `version`, `tags`, `subpage` widgets, `dialogs.ts`/`snackbar.ts` (kept for the gallery).
- **App shell migrated (Dec 7; `tsc` clean, 263 tests pass; browser-checked in the light theme on `/ui-lab`: top bar, theme switch to light, side menu opens as a panel with the 7 links, bottom nav):** `app.ts` has no Web Awesome left: native icon buttons (`svgIcon`), the menu is a `panel(nav, 'Menu', 'start')` built on each open and closed by a link click; `iam-app` carries `.iam-ui`; `styles.css` body, `bottom-nav.ts` (label 12px as in the old app, icon 24px) and `reading-progress.ts` use the iam tokens. The menu also lists "UI lab". Not checked: keyboard focus return after the menu closes (native `<dialog>` does it), the dark theme of the shell after this change.
- **Order:** (1) check the slice in the browser in both themes, (2) snackbar + bottom sheet + drawer (done), (3) tabs, tree, split pane, (4) migrate pages one at a time and delete the matching `wa-*` imports, (5) drop `@awesome.me/webawesome` and `icons.ts` registration for `wa-icon`.
- **Risks:** accessibility of the custom parts (manual screen-reader pass), visual polish time (about 2-3 weeks for ~20 pieces), `popover`/anchor positioning browser support (check against the supported-browser question).

### Phase 1: Foundations (2-3 weeks): NEARLY DONE
Coverage check done: see [web-awesome-coverage.md](./web-awesome-coverage.md). Only autocomplete and drag-drop have no Web Awesome equivalent.

Done (`iam-next/src/ui`, `src/lib`; 26 unit tests; browser-verified on `/gallery`):
- [x] Theming: light/dark/system, persisted (`theme.ts`).
- [x] Overlay layer: `confirm`, `alert`, `bottomSheet`, `busy` (`dialogs.ts`), `snackbar` with action (`snackbar.ts`). Replaces `dialog.service`, `message-dialog`, `dialog-spinner`, `MatSnackBar`, `MatBottomSheet`.
- [x] `matchMedia` signals (`media.ts`), logger (`lib/logger.ts`), async resource (`lib/resource.ts`).
- [x] IAM components: `<iam-bottom-nav>`, `<iam-float-button>`; split pane replaced by `<wa-split-panel>`.
- [x] Component gallery at `/gallery`.
- [x] std-ui G13 fix: `@routeParam`/`@searchParam` readable in `connect()` (`beforeConnect` hook, regression test added in `std-ui/src/router`; all 59 router tests pass). The `firstRendered` workaround in `doc-view.ts` is removed.

- [x] `<iam-input>` (`ui/iam-input.ts`): `<wa-input>` as a `formBind` control. Verified: two-way value, `required`/`minLength` messages, touched, disabled, hint shows the error after touch. Needed because `formBind` reports validation only to native controls or elements with `setErrors()`.
- [x] Core services ported (`src/lib`): `commands.ts` (config hotkeys incl. sequences like `ctrl+m f`, replaces `CommandService` + `angular-hotkey`), `copier.ts`, `scroll.ts` (scroll helpers and scroll-spy with the old selection rule). Hotkeys verified in the browser.
- [x] `<iam-reading-progress>` (`ui/reading-progress.ts`): verified in the browser (41% at 700 of 1718 px).

Remaining:
- [ ] Copy-to-clipboard has unit tests for both paths, but it has not been seen to succeed in a real browser: the automation browser has no document focus, so the Clipboard API rejects. Check by hand in a normal browser.
- [ ] Wire `getCommands()` into the real features when they are ported (editor, viewer).
- [x] Icon assets: the free Web Awesome package ships no icon files, so `ui/icons.ts` bundles inline SVG icons and replaces the `default` icon library (no network fetch, works in production builds). Add icons to the map as features need them. Also fixed std-ui API renames (`firstRendered`/`rendered` are now `firstUpdated`/`updated`); `tsc` clean, 60 tests pass.
- [x] G6b keep-alive in std-ui (uncommitted, in `std-ui/src/router`): `keepAlive` on `RouteDef` / `keep-alive` attribute on `<std-route>`. `<std-outlet>` detaches the element when leaving the route (so `disconnect()` runs and effects stop) and re-attaches the same instance on return, with fresh `params`/`data`. Instance state (signals, fields, DOM) survives; `connect()` runs again, so keep one-time setup in the constructor or guard it. Limits: per outlet, unbounded cache, not for `errorElement`/`template` routes; scroll position inside the element is not restored by the router. 61 router tests pass, including a new one. Phase 3 should add an LRU cap if needed.
- [x] Code-level keyboard/ARIA pass on the gallery components (not yet a real screen-reader run): float button now has an accessible name via visually hidden text (an `aria-label` on the `<wa-button>` host does not reach its inner `<button>`), glyph is `aria-hidden`, and Escape returns focus to the toggle; gallery status text uses `role="status"`. Bottom nav (`nav` + `aria-current`) and reading progress (`progressbar`) were already fine. A manual check with NVDA/Narrator is still worth doing before cutover.
- **Exit:** a component gallery page in `iam-next` shows all of these with keyboard and ARIA behaviour.

> **std-ui API change (Nov 23):** core's `signal()`/`ReadonlySignal` are gone; the writable primitive is now `state()` (`ReadonlyState`, `State`), and the object tree that used to be `state({...}).with(...)` is `stateTree()` in `@std-ui/ext`. `iam-next` was migrated (117 tests, `tsc` and build pass against the new build).

> **std-ui API change (Dec 4):** signals are no longer callable: read with `.get()` (tracked) or `.peek()`, write with `.set()`/`.update()` (`state()` is a `Signal.State`, `computed()` a `Signal.Computed`). `template()` is now a setup function that runs once per connection and **returns the render function** (`template() { return () => t`...`; }`); per-connection setup that must not re-run stays in `connect()`. The signal types are now `SignalLike` (just `get()`, what std-ui accepts, incl. foreign standard signals), `ReadableSignal` (`get()` + `peek()`, what to expose; `state()`/`computed()`/`store()` nodes are one) and `WritableSignal`; `ReadonlyState` is gone, and `isReadableSignal()` is `isSignalLike()`. `stateTree()` is `store()` (`check`/`formUi` read as `node.check.valid.get()`). `iam-next` was migrated (`tsc`, 160 tests and build pass).

### Phase 2: Data layer (2 weeks): IN PROGRESS
Done (`iam-next/src/lib`, `src/github`; `data.test.ts`, 31 tests; `tsc` clean, 57 tests total):
- [x] `lib/retry.ts` (replaces `backoff`, `error-retry`, `timeout-monitor`): `retry`, `withTimeout`, `sleep`, interval shapes. Original error is rethrown instead of a generic "retried N times" error.
- [x] `lib/http.ts` (replaces `HttpClient` + interceptors): JSON, params, abort, timeout, retry on network/5xx/408/429 for idempotent methods only, interceptors, `HttpError`.
- [x] `lib/resource.ts` (G5): `resource` gains `retry`, `timeout`, `reload()`, keep-previous; new `mutation()` (no retry by default, newer run aborts older).
- [x] `github/repository.ts` (+ `model.ts`, `media.ts`): `getSha`, `getContents`, `getContentsRaw`, `getReadme`, `newFile`, `updateFile`, `newBinaryFile`, `file` (upsert, creates only on 404), `delFile`, `delFileViaSha`, `searchIssue`, `searchCode`, `listCommits`, `move`. Writes are never retried.
- [x] `github/auth.ts` (replaces `AuthService`/`UserInfo`): credentials signal in localStorage; signed out means read-only via the raw endpoint.
- Decisions and fixes found while porting:
  - The old bundle embedded an XOR-obfuscated GitHub token. It is **not** copied; sign-in with a token replaces it. Rotate that token, since it is in the old repo's history.
  - Old `move` read `response.data` and could never have worked with `HttpClient`; fixed, covered by a mocked test, but **not yet run against the real API**.
  - Old `generateSha` hashed the UTF-16 length for non-ASCII docs, so shas differed from GitHub's. The new `gitSha` uses the byte length (matches GitHub). Existing IndexedDB cache entries for non-ASCII docs will not match; the cache is rebuilt anyway.

Remaining:
- [ ] Issues API (`issues/issue.ts`, `labels.ts`) if the app still uses it.
- [x] IndexedDB layer: `lib/idb.ts` (promise based, replaces `database-engine`: lazy shared open, `get`/`getAll`/`getAllKeys`/`count`, atomic `putMany`/`put`/`add`/`delete`/`deleteMany`/`clear`, cursor `query` with range/direction/filter/skip/limit, `getByPage`, `modify` for read-decide-write) and `lib/schema.ts` (same three stores). Tested with `fake-indexeddb` (7 tests; 67 total, `tsc` clean). The old `changes` Subject is dropped; the cache layer will notify through signals.
- [x] `cache/db-cache.ts` + `cache/model.ts` (port of `DatabaseCache`, framework free; 11 tests, 78 total, `tsc` clean). Reads are async generators that yield the cached value first, then newer remote data (`readBulkMeta`, `readMeta`, `readContent`), with the same sync rules (remote delete wins, `updateDate` / `sha` comparison, dirty flag dropped on sha change). Also `add`, `update` (local save + dirty marker, optional `forceSave`), `syncToNext`, `dirtyIds`, `delete`. The next level is a small `NextCache` promise interface. Model is plain data (no classes). Not yet ported: the auto-saver (timer, online event, `BroadcastChannel`, store updates), `github-cache` (the `NextCache` implementation over `github/repository.ts`) and `store-cache`.
- [x] `github/issues.ts` (`IssuesApi`: list, get, create, edit; reachable as `repo.issue`), `cache/doc-meta.ts` (title/summary/picture extraction, meta <-> issue body, `issueToDocMeta`, `metaFromContent`) and `cache/github-cache.ts` (`GithubCache implements NextCache`: `create`, `readBulkMeta` with the old page heuristics extracted into `pagesFor`, `readMeta`, `readContent` with the 404 fallbacks, `update`, `delete`, `search`). 14 new tests, 92 total, `tsc` clean. All mocked: **not yet run against the real GitHub API**.
  - Fixed while porting: `create` never closed the issue after a failed create (its `id` variable was never assigned); `FileResult.commit` was typed as the list-commits shape, but the contents API returns the git commit object (`committer` directly on it).
  - Behaviour changes: `readBulkMeta` returns one deduplicated list instead of emitting page by page; the 5-minute first-page refresh is a staleness check instead of a one-shot timer; the legacy `<Title>_<id>` file name is sanitized like the read path. Old quirk kept: `create` reuses the *last* closed issue in the list (the old log message said first).
  - The tag cache and id range callbacks are injected (`onLabels`, `onIdRange`), so no store dependency.
- [x] `readBulkMeta` now returns the pages read so far when a later page fails (it still throws when nothing was read); logged as a warning.
- [x] Document store and store level (`src/store`; 15 new tests, 108 total, `tsc` clean):
  - `entities.ts`: `EntityMap` replaces `EntityCacheStore`/`MemEntityCache` (one signal holding an immutable `Map`, optional sort, `upsert`/`upsertMany`/`update`/`delete`/`deleteMany`).
  - `doc-store.ts`: `DocStore` replaces `DocumentStore` (metas sorted newest first, contents, statuses, in-store dirty list, tags, `currentId`, `idRangeHigh/Low`, `searchResult`, computed `currentMeta/Content/Status` and the dirty/editable/syncing flags, `upsertStatus`, `delete`). Effects (`rx-store`) are not needed: the reads are signals and the writes are plain async methods.
  - `store-cache.ts`: `StoreCache` replaces `StoreCache` + `StoreSaver`: `createDraft`, `create`, `readBulkMeta`/`readMeta`/`readContent` (apply what the db level yields to the store; sha check, remote deletes, tag line from labels via `withTags`), `update` (dirty marker, or write-through with `forceSave` that also clears `isStoreDirty`/`isDbDirty`/`isSyncing`), `delete`, `saveDirtyNow` and `startAutoSave` (10 s, rounds never overlap, 2 retries, failures stay dirty).
  - `NextCache.create` / `DbCache.create` added; the db copy is written with `put` (the old `add` failed when a reused issue id already had a stale local record).
  - Changed: the old `readDocContent` emitted the content once per meta emission; it now yields once, after the meta sync. Store search is left for Phase 6 (needs the local search service).
- [x] Data layer wired end to end (9 new tests, 117 total, `tsc` clean; all against a fake GitHub, fake IndexedDB):
  - `cache/db-auto-saver.ts` (`DbAutoSaver`, port of `DatabaseCacheSaver`): every 5 min (+ random 0-10 s so tabs differ) and 6 s after the browser goes online it pushes dirty docs to GitHub, one at a time with 2 retries; a failing doc stays dirty and the round goes on; rounds never overlap. A `BroadcastChannel` tells other tabs, which update meta, flags and content (a tab that saved to the db last keeps its editor text and takes only the new sha).
  - `github/storage.ts`: `openRepository` (looks the repo up, creates it on 404 when signed in) and `lazyRepository` (memoized, retried after failure). `GithubCache` now accepts a repository or a function that opens it, so the app starts offline from IndexedDB.
  - `cache/index.ts`: `createCaches({ github })` builds store -> db -> GitHub, feeds the tag store and id range, and returns `{ store, storeCache, dbCache, githubCache, dbSaver, start(), dispose() }`.
  - `StoreCache.readContent` re-flags `isDbDirty` after a reload when the db still holds unsynced edits (old `updateDbDirtyStatus`, minus its 1 s timer hack).
- [x] Checked against the real GitHub API with the live tests: reads against `metasong/iam-data` (first page of metas, one doc's content, search, an older page), and a write round trip in the scratch repo `metasong/iam-test` (create, read, edit, store -> db -> push, force save, delete) that only touches its own doc. `Repository` has a configurable `branch` (default `master`; `RepositoryConfig.branch`).
- [x] Reads without the API quota (211 tests, `tsc` clean; checked in the browser with the anonymous quota **used up**: doc 229 rendered with its 7 run buttons, no notice): the unauthenticated API allows 60 calls per hour per IP and a doc view had hit it (403 on the repository lookup). Now `openRepository` skips the lookup while signed out; `GithubCache.readContent` reads `documents/<id>.<fmt>` from `raw.githubusercontent.com` while signed out (`useRaw` option) and falls back to raw when the API answers 403/429 while signed in; `readMeta` builds a meta from the raw file when the API is rate limited (title, summary, picture, head meta; dates are epoch, so a cached meta with real dates wins). Limits: **meta lists (`readBulkMeta`, i.e. home and search) and the full meta (dates, label colours, sub page titles) still need the API**, there is no raw equivalent; raw can lag a few minutes behind a commit, which is why signed-in reads keep using the API first.
- [x] Store entities rebuilt on std-ui `store()` (216 tests, `tsc` clean; doc 128 re-checked in the browser). The old `EntityMap` held one signal with an immutable `Map`, so a reader of one doc re-ran on any change (the reason for the compare in `renderedDoc` and a `computed` per call in `doc-view.ts`). Now every entity is its own leaf signal (`depth: 1`, whole-record replace):
  - std-ui (uncommitted, `src/ext/src/reactive/store`): `StateObject.at(key)` (tracked member lookup, safe for keys that collide with API names; `at` is now a reserved object name, reach a member called `at` with `obj._.at`); keyed `stateArray` gets `byKey`, `peekByKey`, `upsert`, `upsertMany`, `removeKey`, `removeKeys` (throw without a `key` option). 24 new tests, docs in the array and object README/design files, `WithFeature` typing updated. The methods live on `KeyedStateArray`, which `stateArray(..., { key })` and `store(list, { depth, key })` return (a type error without a key; `KeyedOf` in `store/main.ts`, `WithFeature` updated). `store()` cannot resolve its return type for a generic `T` (its conditional types need the concrete shape), so `EntityList` and `EntityRecord` build their nodes with `stateArray` / `stateObject` and the now exported `stateLeaf`; one small cast remains (`stateObject` gives its member factory `unknown`).
  - IAM `store/entities.ts` is gone: `DocStore` exposes std-ui keyed arrays directly (`store<DocMeta[]>([], { depth: 1, key })` for `metas`, `contents`, `statuses`, `dirty`, `tags`; `metasByDate` is `metas.toSorted(...)`). Callers use the std-ui API: `getByKey`, `peekByKey`, `hasKey`, `upsert`, `upsertMany`, `removeKey(s)`, `get({ depth: 1 })`. Keyed arrays everywhere, so ids need no `String()`. std-ui gained `getByKey` (tracked value), `hasKey`, and `peekByKey` now returns the untracked value (not the node). A reactive single-doc signal is `computed(() => metas.getByKey(id))`.
  - Measured (2000 entities, jsdom): `upsertMany` about 4-6 ms, 2000 gets about 3 ms, `all()` about 0.4 ms each (sorted).
  - Behaviour changes: `dirty.all()` is now in ascending id order (was insertion order). `renderedDoc`'s compare is kept for now.
  - Open: `DocStatus` as an object-per-doc node (so `upsertStatus` becomes a `set(partial)`).
- [ ] Still open in Phase 2: sign-in UI (Phase 6 `me` page; the live tests sign in with the token from `.env.local`), a settings UI for user, repo and branch (the values already flow through `getCaches()` / `RepositoryConfig`), and a real-API check of `move`.

Original scope:
- Extend `src/github/client.ts` to authenticated calls (contents, issues, commits, search) with interceptor-style auth, retry/backoff (port `backoff`, `error-retry`, `timeout-monitor`) and abort. This is a real port of `net-storage/github`, not a copy.
- Extend the resource helper (G5): timeout, retry, mutations.
- Port the IndexedDB layer and entity cache. Replace the `rx-store` document store and effects with `state()` plus resources.
- Port `auth.service`.
- Tests: port the `rx-store` specs that remain relevant.
- **Exit:** the document store passes the ported tests against a mocked GitHub.

### Phase 3: App shell and routing (1-2 weeks): IN PROGRESS
Done (128 tests, `tsc` clean, build splits each page into its own chunk; verified in the browser):
- [x] `src/routes.ts`: route table `/` -> `/home`, `home` (keepAlive), `doc`, `explore`, `message`, `search`, `me`, `gallery`, `*` not-found; every page lazy with a title. Placeholder pages for explore, message, search, me, not-found, home.
- [x] Keep-alive (G6b) works in the real app: the home element is the same instance after visiting another page, its state survives and `connect()` runs again.
- [x] Preloading (G6c), `lib/preload.ts`: `preloadOnIdle` (routes with `meta.preload`, currently `doc`), `prefetchOnIntent` (hover, focus or touch of a link loads that route's chunk; honours the base path, ignores external links), failures are logged and retried later, never thrown.
- [x] `lib/leave.ts` `guardUnsaved(router, isDirty)` replaces `CanDeactivateGuard`: confirm dialog on in-app navigation, browser prompt on tab close, returns an unregister function. The editor (Phase 5) will use it.
- [x] App shell (`app.ts`): sticky top bar (menu, title, theme cycle system/light/dark), `wa-drawer` side menu that closes on link click, routed outlet, reading progress, bottom nav.
- Finding: `<std-router>` reads `routes` when it connects, before a template property binding can set them (the router started empty). The shell builds the router with `createRouter` and assigns it in `firstUpdated()`. Upstream option: let `std-router` pick up `routes` set shortly after connect, or document it.
- `@std-ui/router/testing` alias added for tests (`createMemoryNavigation`).

Remaining:
- [ ] Float button in the shell (needs the page actions from Phases 5-6, e.g. "new doc").
- [x] `src/caches.ts` (`getCaches()`: config from `config.json` incl. optional `branch`, created on first use, auto savers started). The doc view reads through it (store -> IndexedDB -> GitHub); checked in the browser against the real iam-data (doc 312 renders, `iam_db_cache` created).
- Live tests: `src/live.test.ts` (read-only, `iam-data`) and `src/live-write.test.ts` (creates, edits, pushes and deletes its own doc in `metasong/iam-test`, never touches existing docs). Token and repo come from the git-ignored `.env.local` (`IAM_LIVE_TOKEN`, `IAM_LIVE_REPO`, `IAM_LIVE_BRANCH`); `IAM_LIVE_WRITE=1` enables the write test.
- [ ] Keyboard check of the drawer and a view-transition decision.

Original scope:
- `<std-router>` routes: `home`, `doc`, `explore`, `message`, `search`, `me`, not-found.
- Route keep-alive for home (G6b, upstream), preloading (G6c).
- `beforeLeave` replaces `CanDeactivateGuard`.
- App shell: top bar, bottom nav, float button, sidenav.
- **Exit:** navigation works across all routes with placeholders in place.

### Phase 4: Viewer (3 weeks): IN PROGRESS
Done (154 tests, `tsc` clean; checked in the browser on real docs from `iam-data`):
- [x] Doc view (`pages/doc-view.ts`) reads through the caches (`src/caches.ts`) and renders once with `unsafeHtml`. `markdown/rendered.ts` `renderedDoc(content)` skips unchanged text (the store swaps its whole map on any change, so a plain computed on `contents.get(id)` would re-render for other docs' changes; the compare inside the computed stops that).
- [x] Head meta (`splitHeadMeta`) accepts blank lines before the title line (doc 312 starts with one; it showed the yaml as text before).
- [x] Heading ids: a markdown-it core rule gives every heading a unique, deep-link-safe `id` at render time (`slugify`, any script; duplicates get `-1`, `-2`).
- [x] Widgets are rendered *into* the rendered doc by `markdown/decorate.ts`, not by splitting the html (splitting re-rendered the article):
  - A decorator is `(article, { meta, tag }, before) => cleanup`. `decorate()` finds the insertion point once (right after the title `h1`, else the top) and every decorator renders before that same node, so widgets keep decorator order. The doc view re-decorates only when the rendered doc is a new object, and cleans up first (the nodes are not tracked by `unsafeHtml`).
  - `tocDecorator`: `<iam-toc>`, only for docs with `enable: [toc]`. Headings are read from the live DOM (`collectHeadings`, raw html headings count, `no-toc`/`notoc` skipped, `h1`-`h6`, ids added when missing). `ui/toc.ts` highlights the heading being read (last heading at or above the viewport top; the last one at the page end).
  - `tagsDecorator`: `<iam-tags>` (`ui/tags.ts`), chips from `meta.tag` colored from the store's labels (late-loading labels update the chips; the color is validated as 6 hex digits before it reaches a style), each a link to `/search?tag=<name>`. View only.
  - Note: the store rewrites the tag line from the issue labels (`withTags`), so the labels win over the file's own `tag:` line.
- [x] std-ui change for this (committed upstream, `metasong/std-ui` `d6c6396`): `render(result, container, { before })` renders at a position next to existing children, returns a `Rendered` handle (`update`, `dispose`); without `before` it behaves as before (takes the container over) and also returns the handle. One shared `Slot` class backs both modes; `update()` after `dispose()` throws (short message in release builds). Cost measured with esbuild on the whole core index: about +1.1 kB minified, +0.3 kB gzip; run `npm run size` for the official numbers.
- Findings about the old viewer (so the port matches it):
  - The head-meta markdown-it plugin (`meta.ts`) emitted the widgets, in this order: `i-version`, `i-toc` (only with `enable: [toc]`), `i-tag`, `i-subpage` (even when the list is empty, so pages can be added). `prepareTitleAndToc` (insert `<i-toc>` after the `h1`) is dead code: `config_addTocByDefault` is `false`.
  - The old `i-toc` has more modes than the port: embedded ("Contents" heading, collapsed after 4 entries), a floating panel with "TOC" and to-top buttons that show on scroll up, small-screen behaviour, and a scroll offset for the sticky top bar when jumping to a heading.
  - Old widgets were custom elements registered lazily (`ElementsLoader` loads the module when the tag is found in the doc). The port imports its widgets with the decorator module instead; a lazy `import()` per decorator is the option if the viewer bundle needs to shrink.
  - Old updates were debounced (content 500 ms, toc 2 s) because the editor preview re-renders on every keystroke. The viewer needs no debounce (it renders when the sha changes). In Phase 5 put one debounce on `source -> render -> decorate` in the preview, make heavy widgets lazy (IntersectionObserver, keyed by block hash) and cancel stale work with an `AbortSignal`.

Remaining:
- [x] `<iam-version>` (`ui/version.ts`: create/update dates from the store's meta) and `<iam-subpage>` (`ui/subpage.ts`: links titled from the store, `#id` until the title is known). Both are decorators in the old order version, toc, tags, subpage (`DecorateContext` gained `id`, `docMeta`, `format`); the inline sub page list in `doc-view.ts` is gone. 157 tests, `tsc` clean. Not browser-checked. Note: `updated` is a UIElement lifecycle hook, so the widget's props are `createdAt`/`updatedAt`.
- [x] Commit history in `<iam-version>` (`ui/version.ts`, `GithubCache.history`, 2 new tests; `tsc` clean; browser-checked on doc 128: 100+ commits listed, filter and "All commits" work). Lesson: widget props set by a `.prop=` binding after connect must be `state()` fields (plain fields are not tracked, so the widget never re-renders; `@attribute()` is not needed, a `.prop=` binding sets a state field). `<iam-version>` and `<iam-subpage>` used plain fields and rendered **empty** in the browser (they had only been unit tested); both are fixed now. A "History" button opens a bottom sheet with the doc's commits (message, date, author), filtered to saves with a change note (`, change:`) unless "All commits" is on, as in the old sheet. Plain DOM with `textContent`. Difference: each commit links to its GitHub page; opening an old version inside the app (the old `DOC_HISTORY_VERSION_ID` store trick) is not ported. Needs the API (anonymous quota applies).
- [ ] Still open for these two: an empty sub page list shown for editing (Phase 5), and in-app viewing of an old version if wanted.
- [x] Toc parity (`ui/toc.ts`): embedded "Contents" heading, collapsed to the first 4 entries with an expand button, floating "▲" and "TOC" buttons that show while scrolling up (TOC opens a panel with all headings, closed by an outside click), jumps leave room for the sticky top bar (measured, not the old fixed 80 px). 160 tests, `tsc` clean; not browser-checked. The old small-screen auto-hide is not ported (the panel is closed until opened).
- [ ] Tags: the "open tags cloud" link, then editing (Phase 5).
- [x] First batch of markdown-it plugins (`markdown/plugins.ts`, 9 new tests, 167 total, `tsc` clean; not browser-checked): npm plugins `sub`, `sup`, `ins`, `mark`, `abbr`, `deflist`, `footnote`, `emoji` (full set), and `container` for `::: warning Title`; ported `taskLists` (enabled checkboxes in a label). Types for the untyped plugins are in `plugin-types.d.ts`. Changes: task-list labels keep inline formatting (the old plugin re-inserted the raw source text) and ids are a counter instead of random; footnote links use the plain `#fn` form (the old copy had a `getUrl` option, needed only for the Angular base href). Installed with `npm install --workspaces=false --include-workspace-root=false` (yarn is not on this PATH).
- [x] Second batch (170 tests, `tsc` clean; not browser-checked): `markdown-it-imsize` (`=WxH`, autofill), `markdown-it-video` (youtube 640x390), and heading deep links (`<a class="deep-link" href="#id">#</a>` appended in the `heading_ids` rule, shown on hover via `styles.css`; the toc ignores the link text). Differences: the symbol is `#` instead of the Material icon, the href is relative (`#id`) instead of the full address, and h1 gets one too (as the old `level: 1`). Also added basic styles for images, task lists and the warning box.
- [x] Fix: the npm `markdown-it-imsize` needs node-only `image-size`, so importing `render.ts` failed in the browser (tests did not show it). Replaced by `markdown/imsize.ts`, a small rule for `=WxH` images only (plain images use markdown-it's own rule). Lesson: check a new dependency in the browser, not only in vitest.
- [x] Image sizes, corrected (`markdown/imsize.ts`, 11 tests; checked in the browser on doc 128): the real docs put the size in the **alt text** (`![Minion =400x](url "t")`, `![=*300 Minion]`, `![Minion  =10%*300](url )`, `![Alt =200*][id]`), not only after the link. The rule takes a size from the alt text (removed from the alt), after the link, or with a reference link; alt text wins. The size is set as attributes and as an inline `width`/`height` style, because the attributes alone lose against a stylesheet `height: auto`. Lesson: test against the real docs, not only the syntax in the plugin's readme. (Dev note: the embedded browser kept a stale module after a plain reload; navigating to a URL with a new query string picked up the change.)
- [x] Route load errors are visible: std-ui's built-in `<std-route-error>` (stack in dev, generic message in production; replaced the app's own `iam-route-error`) renders them; std-ui's pipeline now `console.error`s a load error that no `errorElement` can show (+ test, 62 router tests). A failed lazy import used to leave the outlet empty and silent.
- [x] Math (`markdown/math.ts`, 4 tests; checked in the browser on doc 128): `katex` for inline `` `$..$` `` and ```` ```math ````, `asciimath-to-latex` for `` `@..@` `` and ```` ```AsciiMath ````; bad input renders as text with a `math-error` class. KaTeX css is imported in `styles.css`. KaTeX is bundled statically (about 270 kB min); a lazy load is the option if the viewer bundle needs to shrink. After changing dependencies, restart `npm start`: Vite's dev optimizer kept the removed imsize package and failed every import until restarted.
- [x] Code blocks (`markdown/code.ts`, 7 new tests, 183 total; checked in the browser on doc 128): Prism highlighting to a string with the old language set (unknown languages fall back to js), a header with the language, `{2,4-5}` line highlight (overlay divs positioned from the line height, no Prism plugin), and wrap / copy / full screen buttons wired by one delegated listener (`codeActions`, run by `codeDecorator`) instead of the old fake `<img onerror>` event. Not ported: edit button and line numbers (Phase 5), run-code for js blocks (needs an isolation decision with `script-run.ts`). Prism token colours are plain CSS in `styles.css`; a themed palette is still open.
- [x] Mermaid (`markdown/mermaid.ts`, 3 new tests, 193 total, `tsc` clean; checked in the browser on doc 140: all 8 flowchart and sequence diagrams render in the dark theme, no errors): same detection as the old plugin (fence tagged `mermaid`, or untagged with first line `gantt`, `sequenceDiagram`, `graph TB|BT|RL|LR|TD`). The markdown-it rule emits a placeholder with the escaped source; `mermaidDecorator` loads mermaid with a dynamic `import()` only when the doc has a diagram and calls `mermaid.render` (old `init` flow dropped; its comment said 10.0 did not work). A failed diagram keeps its source and gets a `mermaid-error` class with the message as title. Theme follows `wa-dark` at load time only (no re-render on theme change yet).
- [x] Inline lisp (`markdown/lisp.ts` + `lib/littlelisp.ts`, 6 new tests, 199 total, `tsc` clean; checked in the browser on doc 274: `*(...)*` shows `6` and `true`, no raw markers, no errors). `littlelisp.ts` is a typed port of `packages/lisp.js` (same behaviour, `global` became `globalThis`). Changes in the plugin: only a `*(` that starts at the current position is accepted (the old global regex could match later text and still advance by its length), an error renders as a `lisp-error` span instead of `[object Object]`. Note for the sanitizing decision: unknown names in an expression resolve on `globalThis`, so a doc can call any browser global, as before.
- [ ] Still to port from the plugin folder: `source-line` (editor scroll sync, Phase 5); the code group is done.
- [x] Lazy images (`lazyImages` in `markdown/plugins.ts`, 1 new test, 200 total, `tsc` clean; not browser-checked): every image, plain or sized, gets `loading="lazy" decoding="async"`. Native lazy loading replaces the `lozad` observer, so no JS or dependency. Two older tests that expected a bare `<img>` were updated.
- [x] Script run (`markdown/script-run.ts`, 4 new tests, 204 total, `tsc` clean; the runner was checked in the browser, the run button in a rendered doc was **not** clicked): js blocks (`js`/`javascript` only; the old app also showed it for unknown languages that fall back to js) get a run button and a console area. **Decision: not "the same isolation".** The old app ran code with `new Function` in the app page, which could read the GitHub token in localStorage. Now all blocks of a doc run in one hidden `<iframe sandbox="allow-scripts">` (no same-origin), code and console lines travel by `postMessage`, output is added with `textContent`. Verified in the browser: blocks share `this` and `$share(...)` state across runs, `console.log/warn/error` come back, runtime errors are reported, and `localStorage` and `parent.document` throw `SecurityError`. Limits: a block cannot touch the doc's DOM; an endless loop can freeze the tab; the old `docScope`/`scope.set`/`$share` names are kept, and `let`/`const`/`var` are local to each block (strict function body, as before).
- [x] `code-example` / `iam-code`: **decision: not ported.** It is an angular.io leftover (`path`/`region` snippets, `linenums`, Prettify) that is only reachable by writing the tag in a doc. A GitHub code search of `metasong/iam-data` finds no doc using `code-example` or `iam-code` (checked Dec 6), and fenced blocks already cover highlighting, copy, wrap and full screen. Line numbers come with the Phase 5 code block work. Revisit if a doc turns up that uses it.
- [x] Doc view states (`pages/doc-view.ts`, `lib/online.ts`; `tsc` clean; offline notice checked in the browser by firing `offline`/`online` events, the others are **not** browser-checked and have no unit test): one notice above the doc, most important first: deleted, "Saving to GitHub...", "saved on this device, not yet on GitHub" (`isDbDirty`/`isStoreDirty`), offline, "could not check for a newer version" (refresh failed but a saved copy is shown). Scroll position restore is left to the Navigation API (not verified on this page).
- [x] **Sanitizing decision: trust the doc HTML** (same as the old app). The author controls the docs, and script run, the real token-theft path, is now isolated. Revisit if the app is ever pointed at repos the user does not control (`*( )*` lisp can also call any browser global, at the same trust level).
- [x] Corpus smoke test (`src/live-corpus.test.ts`, read-only, no token, skipped unless `IAM_LIVE_CORPUS=1`; `IAM_LIVE_CORPUS_MAX` sets the highest id probed): fetches `documents/<id>.md` through raw and runs `renderMarkdown` on each. Dec 7: all 116 docs in `iam-data` (ids up to 600 probed) render with no exception, no `math-error`/`lisp-error`/`mermaid-error` marker, no leftover `*( )*` and none above 500 ms. It covers the markdown-it step only (decorators, mermaid and run buttons need a browser).
- [x] Toc browser check (Dec 7, doc 128, real iam-data, scripted through the browser; no screenshots compared): embedded list shows 4 of 32 entries, the "Contents" button expands to all 32, a jump to `#code` lands at 60 px below the viewport top (top bar is 52 px), the floating "▲"/"TOC" buttons appear while scrolling up, TOC opens a panel with all 32 headings, an outside click closes it, "▲" returns to the top. The doc view notices other than offline are still unchecked.
- [ ] **Postponed (before cutover, Phase 7):** browser-check the doc view notices (deleted, saving, saved only on this device, failed refresh) and the visual comparison against the Angular viewer on a sample of real docs (manual; the automated check above cannot judge parity).

Original scope:
- Move the markdown-it pipeline into a `UIElement` viewer; port the ~20 plugins (`incremental-dom` is dropped, no morphing library either: the viewer sets HTML once through `unsafeHtml`; the Phase 5 editor preview renders the whole doc once, splits the output by markdown-it block `map`, and replaces only the blocks whose source hash changed, so widgets, mermaid output and scroll survive. Render the whole doc and then split, not block by block, so footnotes, reference links and definition lists keep working.)
- Port the viewer widgets: toc, tags, version/history, subpage (with titles), code-example/code, reading-position indicator.
- Mermaid, KaTeX, Prism and code-fence script run, with the same isolation.
- Decide HTML sanitizing (docs are rendered with raw HTML today).
- **Exit:** a visual and functional comparison against the Angular viewer on a corpus of real docs.

### Phase 5: Editor (3 weeks)
- CodeMirror element with form binding (replaces `ControlValueAccessor`).
- Editor toolbar, change-note input, file/image upload (shared component), keymap/hotkeys (G8), save service, split pane and view/editor swap gesture.
- Dirty-state guard with `beforeLeave({ unload })`.
- **Exit:** create, edit and save round-trip works against GitHub.

### Phase 6: Home, search, me (2-3 weeks)
- Doc list with `virtualize`, doc tree component, tag cloud, search (Fuse.js plus the store search service), user page.
- [x] Doc list, first cut (Dec 7; 5 new tests in `pages/doc-list.test.ts`, 220 total, `tsc` clean; browser-checked on the real repo: 37 cards at first, "Load more" / scrolling the end marker into view brought it to 71, images and summaries render):
  - `pages/doc-list.ts` (`createDocList`, no UI): `load` (cached list first, then newer), `refresh` (first page), `more` (page below `idRangeLow`; `exhausted` when a page adds nothing or the low id is 1), `remove` (through `StoreCache.delete`), `docs` (newest first, deleted skipped), `loading`/`loadingMore`/`error`/`loaded`. A failed read keeps the list and shows a warning.
  - `pages/home.ts`: card grid (`wa-card`: id, title, summary, image, delete with confirm and snackbar), Refresh button, an `IntersectionObserver` on the list end loads older pages (replaces the old scroll-margin check), still `keepAlive`; one-time setup guarded because `connect()` runs again on return. Broken images hide themselves.
  - **Not yet:** `virtualize` (about 120 docs render fine; add when the list grows), pull-to-refresh by touch (G8 `gesture`), the old top bar that hides on scroll, doc tree drawer, tags cloud, delete state while signed out is only an error snackbar, scroll position restore on return (not verified), and the signed-out `index.json` list below.
- [x] Styles moved out of `styles.css` into the elements (Dec 7; `tsc` clean, 220 tests; home and doc 128 checked in the browser): `styles.css` keeps only the two imports and the `body` rule. std-ui supports `static styles` in light DOM (adopted once per tag, wrapped in `@scope (tag)`, `:host` becomes `:scope`), so pages stay light DOM and no shadow root was needed (links, router interception and `document`-level code keep working). Shared pieces: `ui/page-styles.ts` (`pageStyles`: the page box, used by every page) and `markdown/styles.ts` (`markdownStyles`: code, math, mermaid, run console, deep links; the Phase 5 preview reuses it). App shell, home, gallery and doc view own the rest. Needs `@scope` (Chrome 118, Safari 17.4, Firefox 146): add to the browser support question. The home card's delete button now sits beside the title instead of in a footer.
- [x] Tags cloud (Dec 7; 9 new tests, 229 total, `tsc` clean; read side browser-checked on the real repo: 32 tags as colored chips, selecting one fills the form; **add, change and delete were not run against GitHub**, only mocked):
  - `github/labels.ts` (`LabelsApi`, `repo.label`): `list` (all pages), `get`, `create`, `edit` (`newName` renames, the label stays on its docs), `delete`; writes are not retried. `GithubCache` gained `listLabels`, `createLabel`, `editLabel`, `deleteLabel` (feed `onLabels`, so the tag store learns them) and `docsWithTag` (all pages of open issues with the label).
  - `pages/tag-cloud.ts` (`createTagCloud`, no UI): sorted tags, select or draft a new one (random color), `canApply` (valid change, name not taken), `canAdd` (free name, also as a copy of a selected tag), `apply`, `add`, `remove`; the docs of the selected tag load in the background and only the latest selection wins; a failed write keeps the state and sets `error`.
  - `pages/tags-cloud.ts` (`<iam-tags-cloud>`): chips, form (name, color with preview and "New color", description), Apply/Add/Delete (delete asks first), links to the tag's docs. The home page opens it in a `wa-dialog` from a "Tags" button, loaded on first use.
  - Differences: the chips are buttons (the old ones were links with `tabindex=-1`); a deleted tag is removed from the tag store, but the metas of docs that had it keep the name until they are read again; the chip colors are the labels' own, a few dark ones have low contrast on the dark theme (same as before). Writes need a signed-in user; otherwise a snackbar says so.
  - Still open from Phase 4: a tag chip on a doc links to `/search?tag=...`, which the search page (Phase 6) has to handle.
- [x] Doc tree (Dec 7; 5 new tests, `tsc` clean; browser-checked on the real repo: root "Workspace" with 12 sub pages, expanding "AI" lazily loaded its two children, nested nodes show their own chevron):
  - `pages/doc-tree.ts` (`createDocTree`, no UI): root and its children are read at start, a node's children when it is first expanded (`StoreCache.readMeta`); a doc that cannot be read is asked for once and counts as loaded (the error is kept). `childrenLoaded` is tracked, so a view updates when the metas arrive.
  - `pages/doc-tree-view.ts` (`<iam-doc-tree>`): `wa-tree` with `wa-tree-item` in lazy mode (`wa-lazy-load` reads the children, the `lazy` flag drops when they are in the store), each node a link to its doc. Home opens it in a `wa-drawer` from a "Tree" button, loaded on first use. Root doc id is `TREE_ROOT_ID = 1`, as the old app.
  - Lesson and std-ui change (uncommitted, `src/ext/src/reactive/store/array`): `hasKey` was untracked while `getByKey` is tracked, so the first `childrenLoaded` (and the tags cloud's `canAdd`/`canApply`) never re-ran when a key appeared and the nodes stayed in the loading state. `hasKey` is now tracked like `byKey` (re-runs only when that key appears or goes), and `peekHasKey` is the untracked form (used by `doc-tree.ts` `ensure`, a one-shot check). New std-ui test, README and types updated; 170 store tests and the std-ui typecheck pass, `iam-next` unchanged in behaviour (234 tests).
  - Not done: the old app showed the root as a button (now a link), no drag-drop to restructure (the old tree had none either), keyboard behaviour is whatever `wa-tree` gives (not checked).
- [x] Search (Dec 7; 14 new tests, 249 total, `tsc` clean; browser-checked signed out on the real repo: `/search?q=mermaid` found 3 GitHub issue hits with highlighted fragments; `/search?tag=iamMark` listed 3 docs from the store and showed the warning because the anonymous quota was used up (403)):
  - `search/search.ts`: `searchLocal` (Fuse.js 7 over the store's title, summary and content, replaces `StoreSearchService`), `fragmentsFor` (the old fragment cutting: matches closer than 30 characters share a fragment), `fromGithub`, `mergeResults` (one entry per doc). `search/search-state.ts` (`createSearch`, no UI): `text` (local hits at once, GitHub's added when they arrive), `tag`, `refreshLocal` (redo the local part when the doc list loads after the search started), latest search wins, a GitHub failure keeps the local hits and sets `error`.
  - `pages/search.ts`: input debounced 800 ms (Enter searches at once), `?q=` and `?tag=` (the link of a tag chip; the Phase 4 open item is done), result cards with score, source and highlighted fragments. Fragments are built as text plus `<em>` parts, not with `innerHTML` (the old card used `innerHTML` with doc text).
  - Behaviour changes: one card per doc (the old list showed a doc twice when the store and GitHub both found it); Fuse now uses `ignoreLocation: true`, `threshold: 0.3`, `minMatchCharLength: 2` (the old defaults hardly matched content past its first ~60 characters, and 0.6 was very loose); fragments come from content matches only (title and summary matches show in the card itself).
  - `GithubCache.search` fixes: the issue and code searches are independent (the code search needs a signed-in user and answered 401, which used to fail the whole search); signed out it is skipped, one failing part keeps the other, both failing throws.
  - Limits: local search covers only the docs read into the store this session (first page of metas, and contents of opened docs), as the old app did; searching the IndexedDB contents would be the next step. GitHub issue hits show the meta comment at the top of the issue body (`!-- type:iam {...}`) as a fragment when the query matches it; the old card did the same, filtering it out is a small follow-up. Search by tag needs the API (60 calls per hour signed out).
- **Signed-out doc list (`index.json`).** The meta list needs the issues API (60 calls per hour anonymous; one page is 50 issues), and raw has no directory listing. Plan: the data repo gets a generated `index.json` (one entry per doc: `id`, `title`, `summary`, `imageData`, `format`, `tag`, `createDate`, `updateDate`, `isDeleted`, plus the label list with colours), read through raw like any file.
  - **Who writes it:** the new app rewrites it after a successful save/create/delete when signed in (one more commit per save, so keep it to one file and skip it when nothing in the entry changed), or a GitHub Action regenerates it from the issues on push. The Action keeps the app simple and works for edits made elsewhere; the app-side write has no extra infrastructure. Decide before building.
  - **Who reads it:** `GithubCache.readBulkMeta` and `readMeta` when signed out or rate limited. It replaces the page heuristics in that mode (the whole list in one request, at most a few hundred kB; check the size with the real repo before committing to one file).
  - **Staleness:** raw can lag a few minutes, and an `index.json` can be older than the issues. Signed-in users keep reading the issues, which stay the source of truth; the index is read-only fallback data.
  - **Risks:** a second source of truth (index vs issue) that can drift, and commit noise in `iam-data`. A drift check (compare index and issue `updated_at` when signed in) would catch both.
  - **Exit for this item:** signed out, the home list and the sub page titles load with zero API calls.
- **Exit:** feature parity checklist on these pages.

### Phase 7: PWA, hardening, cutover (2 weeks)
- Service worker, update prompt, push (G9), manifest and offline behaviour.
- Accessibility pass, bundle-size budget, cross-browser check (Navigation API shim on Safari).
- Decide how std-ui is consumed for release (publish, link, or vendor); relative paths are for development.
- Run old and new in parallel under different base paths, then switch over, keeping the Angular app for a rollback window.

Estimated total remaining: about 14-17 weeks for one developer. Adopting Web Awesome removes most of the component work from Phase 1.

## 6. Risks

| Risk | Mitigation |
|------|-----------|
| Web Awesome lacks a widget IAM needs (bottom-sheet, autocomplete, tree behavior) | Check coverage at the start of Phase 1; build thin wrappers or IAM-specific components |
| Web Awesome licensing/version (it replaced Shoelace; the pro tier is paid) | Confirm which components and the version are in the free tier before widening use; pin the version |
| Relative-path std-ui coupling breaks if the sibling checkout moves or changes | Pin a known std-ui commit; revisit publishing before cutover |
| Router lacks route keep-alive | Design and contribute in Phase 1; fallback is caching list state in a signal store |
| std-ui is young, with API churn | Keep adapters thin; add tests in IAM for the contract used |
| TS 7 / esbuild toolchain differences | Match std-ui's versions; keep the typecheck in CI |
| Navigation API support on Safari | Rely on the built-in shim; test early |
| Feature regressions | Parity checklist per phase, comparison corpus of real docs |
| Raw HTML rendered from docs | Keep the data repo trusted, or sanitize in Phase 4 |
| Dev-notes features in flight (code playground, upload as link, etc.) | Freeze new features on Angular, or port after Phase 5 |

## 7. Open questions

1. Which parts of the work are contributed upstream to std-ui, and which stay in IAM? (Candidates: keep-alive, preloading, `beforeConnect` fix, the resource helper.)
2. Is a big-bang cutover acceptable, or must old and new coexist longer?
3. Do `rx-store` and `angular-hotkey`/`spinner` need to remain usable as standalone packages?
4. Which browsers must be supported (this affects the Navigation API requirement)?
5. Is the Web Awesome free tier sufficient for all needed components?

## 8. Next steps

1. Finish Phase 4: Phase 4 is done except the postponed browser check of the doc view notices and the manual visual comparison (both moved to before cutover). Start Phase 5 (editor), beginning with the preview block diff, or Phase 6 (home).
2. Finish the remaining Phase 1 items above (form input wrapper, remaining core services, a11y pass) when a page needs them.
3. Run `npm run size` in std-ui to get the official size numbers after the `render()` change.
4. Working agreement: do not commit or push without being asked; live tests never modify or delete existing docs (writes go to `iam-test`).
