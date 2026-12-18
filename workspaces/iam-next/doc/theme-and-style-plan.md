# Theme and style plan

Status: proposal (Dec 17). Nothing here is built yet. It starts from the home page and grows into the themes planned as paid plugins in `release-and-distribution-plan.md` (sections 5 and 5b).

## 1. Where we are

- Tokens: `@std-ui/components` gives the `--ui-*` design tokens (colour roles, space, radius, type, shadow, motion). `src/ui/app-tokens.css` adds the app's own `--iam-*` tokens (syntax colours, top bar blur and opacity) in `@layer iam-tokens`. Colours use `light-dark(light, dark)` pairs and are checked by `node scripts/contrast.mjs` (WCAG AA).
- Theme: light, dark or system, saved by `theme.ts`, applied with `data-theme` on `<html>` and `color-scheme`.
- Colour theme "Indigo ink and teal" is decided (see `rewrite-with-std-ui-plan.md`). Shape, type and elevation follow the old app: 4px radius, body 18px / 28px, Material elevations.
- Home (`src/pages/home.ts`): a "Home" heading and a grid of `<iam-doc-card>` (`src/ui/doc-card.ts`). A card shows title (22px, 3 lines), summary (16px, 6 lines), an optional picture, the id in the top right, and delete on hover.
- No Web Awesome any more; the UI layer is in-house (native elements, CSS tokens, a few custom elements).

## 2. Problems seen on the home page (screenshot, dark theme, Dec 17)

1. Cards are uneven: no summary makes a short card, a long summary makes a tall one, so the grid looks ragged.
2. A card shows no date and no tags. A life-log needs "when" and "what about".
3. The list is flat. There is no grouping by time.
4. The page has no filter of its own. Tags, tree and search are only in the top bar.
5. No hierarchy: every title has the same weight, and the picture size and position vary.
6. Nothing says "today", and there is no quick way to add a note.

## 3. Goals

- A home page that is quick to scan with ten notes and with ten thousand.
- A life-log feel: dates, recency and memory come first.
- A single token layer, so a theme is data (a small file), not code. This is what makes premium and per-page themes possible later.
- Keep what already works: tokens, contrast checks, dark mode, keep-alive of the home page, the delete countdown.
- No new dependency. Stay framework-free.

## 4. Home page layout

Top to bottom:

1. **Quick capture strip** (signed in only): one input, "Write something", plus today's date. Opens the editor with the text. Later (see section 8) it is the entry point for templates.
2. **Tag chip row**: the most used tags as filter chips, taken from the labels we already load. A tap filters the list in place; a second tap clears it. A last chip opens the full tags cloud.
3. **View toggle** (saved in `localStorage`): Cards, Compact, Timeline.
4. **The list**, by the chosen view.
5. **"On this day"** row (later): docs created on today's date in earlier years.

### Views

| View | What it is | Best for |
|---|---|---|
| Cards | The current grid, but with a fixed card height and a clamped summary (2 lines). Title, summary, up to 3 tag chips, a relative date, the picture on a fixed side. | Browsing, pictures |
| Compact | One line per doc: title, tags, date. About 2.5rem high. | Hundreds of notes, scanning |
| Timeline | Compact or card rows grouped under sticky month and day headings. | Life-log reading order |

### Card content rules

- Title: 600 weight, 1.25rem, 2 lines.
- Summary: muted, 2 lines.
- Tags: chips from `meta.tag`, coloured from the labels (the 6-hex check already exists in `<iam-tags>`), at most 3, then "+n".
- Date: relative ("3 days ago"), the full date in a tooltip; the id goes to the tooltip too.
- Picture: always on the right, 4.5rem square, hidden on the narrowest width.
- Delete stays on hover and always on touch; the 6 second countdown stays.

## 5. Style system

### Tokens we add (all in `@layer iam-tokens`)

```
--iam-card-min-height      /* even cards */
--iam-card-gap
--iam-density              /* comfortable | compact: scales padding and row height */
--iam-title-weight         /* 600 */
--iam-date-color           /* muted, contrast checked */
--iam-chip-*               /* chip radius, padding, font size */
--iam-heading-sticky-bg    /* timeline headings */
```

Rules:
- Every new colour is a `light-dark()` pair and is added to `scripts/contrast.mjs` (text 4.5:1, borders and focus 3:1).
- No raw colours in components; only tokens.
- Components read tokens only, so a theme never touches component code.

### Density

`data-density="comfortable|compact"` on `<html>`, next to `data-theme`. Compact is also what the Compact view uses.

## 6. Themes as data

A theme is a small file of token overrides:

```
{
  "name": "Paper",
  "tokens": {
    "--ui-primary": "light-dark(#7a4b00, #ffcc80)",
    "--ui-surface-1": "light-dark(#fbf7ef, #1d1a14)",
    "--iam-title-weight": "500"
  }
}
```

- Source of a theme: built in (the current Indigo and teal is the default), or a file in the user's repo, such as `.sensume/theme.json`.
- Loading: read the file, check every key and value, set the properties on `:root` (or on a page wrapper).
- **Validation (important):** only `--ui-*` and `--iam-*` names are accepted; values may not contain `url(`, `@import`, `expression`, `;` or `}`; a length limit. A theme can never inject CSS rules, scripts or external requests.
- Contrast: run the same AA check at load time for text pairs; if a theme fails, show a notice and keep the default text colours.
- Per-page theme: a page can name a theme in its front matter. A published page loads that theme, so a public page can look different from private notes.
- Free: default, a light and a dark variant, density. Paid plugin (later): theme packs, a theme editor with live preview, per-page themes.

## 6b. Installable templates (layout and style) (Dec 17, requirement from the owner)

A **template** is a package that changes how the app looks and how pages are laid out, and the user can install, switch and remove it. A theme (section 6) is the colour part only; a template is theme plus layout.

### What a template contains

```
my-template/
  template.json     name, version, author, description, preview image, min app version, what it changes
  tokens.json       token overrides (section 6)
  layout.json       declarative layout (below)
  style.css         optional, extra CSS (restricted, see below)
  assets/           fonts and images used by the template
```

`layout.json` is data, not code. It describes, for each page type, which parts show and in what order, for example:

```
{
  "home": {
    "view": "timeline",
    "sections": ["capture", "tags", "list", "onThisDay"],
    "card": { "show": ["title", "summary", "tags", "date"], "image": "right", "lines": 2 },
    "columns": { "wide": 3, "medium": 2, "narrow": 1 }
  },
  "doc": { "toc": "side", "width": "narrow", "numberedHeadings": false },
  "published": { "header": "none", "footer": "minimal" }
}
```

The app owns a fixed set of named sections and options. A template can choose among them, but it cannot add behaviour.

### Where it is stored and how it is installed

- Installed templates live in the user's own repo, for example `.sensume/templates/<name>/`, so they are versioned, backed up and portable with the notes.
- The active template is named in a settings file, `.sensume/settings.json` (`"template": "paper"`), so each repo (and each source) can have its own.
- Install sources, in this order of build:
  1. Built in (default, plus two or three examples).
  2. From a **URL or a GitHub repo** (`owner/repo`): the app downloads the files, shows what the template changes and which parts it wants, then writes them to the repo.
  3. From the **marketplace** (later): reviewed and signed templates, with the same flow.
- Remove = delete the folder; switch = change one line.
- Updating a template shows the diff, and the user confirms.

### Configurable and appliable, not only installable (Dec 17, owner)

Installing a package is one way in. The other is to **configure it in the app and apply it at once**. These are the same mechanism, so we build one:

- The app has a **Appearance** settings page. Each option edits the same data a template holds: theme colours, density, fonts, home view, which sections show, card fields, columns.
- Changes **apply live** (the page behind the settings updates as you change an option) and can be **reset** per option or to the default.
- The result is saved as the user's **own template** (`.sensume/templates/custom/`, active by default). Nothing else is needed to use the app: no install step.
- **Presets** are templates applied in one click (they fill in the same options). Applying a preset only changes the options, so the user can keep tweaking it afterwards.
- **Export and import**: "Save as template" turns the current options into a template folder that can be shared; installing someone else's template (above) just loads another set of options. A template can lock nothing: the user can always override an option.
- **Per page type or per page**: the same options can be set for home, doc view, published pages, or a single page (front matter names a template or overrides a few options).

So the order of build is: options and live apply first (steps 4 to 5b of the work plan), then save, export and install from a URL, then the gallery and marketplace.

Rules for the options UI:
- Every option has a default, a label, a short hint and a type (choice, number range, colour, toggle). The settings page is generated from this list, so adding an option adds its control.
- Colour options show the contrast result and refuse a text and background pair below AA.
- Options are validated by the same schema as `layout.json` and `tokens.json`.

### Three safety levels

| Level | What it can do | Who may publish it |
|---|---|---|
| 1. Data only (`tokens.json`, `layout.json`) | Colours, spacing, fonts, which sections and fields show | Anyone. Validated against a schema; unknown keys are rejected. |
| 2. Restricted CSS (`style.css`) | Extra styling for the app's documented classes and parts | Anyone, after a CSS check: no `@import`, no external `url()`, no `expression`, no rules that target elements outside the template's scope, size limit. Applied in a scoped layer. |
| 3. Code (JavaScript) | New widgets or behaviour | Only as a reviewed, signed plugin (release plan, section 5). Not part of a normal template. |

Free templates can be levels 1 and 2. Level 3 is the paid or reviewed plugin route.

### Published pages

A published page uses the owner's active template unless the page names another one in its front matter. Visitors never get the owner's settings or any code; only tokens, layout and the checked CSS are applied.

### Stable parts the template can rely on

To let templates survive app updates, the app must keep and document:
- the token names (`--ui-*`, `--iam-*`),
- the section names and layout options,
- a small set of CSS parts and classes (`::part(...)` on the card, title, summary, tags, date),
- a `templateApi` version number in `template.json`. A template for a newer version is refused with a clear message.

Everything else is private and may change.

### Why this fits the rest of the plan

- Free: any user can write and install a level 1 or 2 template. That keeps the app open and the data in their repo.
- Paid: a theme and template gallery, a visual template editor with live preview, per-page templates, and premium packs.
- Marketplace: review and signing from section 5 of the release plan apply unchanged.

## 6c. Technical design (Dec 17)

Facts from the code this design relies on: routed pages are light-DOM `UIElement`s styled with `@scope` (`ui/page-styles.ts`); small components such as `<iam-doc-card>` use an open shadow root; tokens are CSS custom properties, which inherit into shadow roots; `app-tokens.css` already uses `@layer iam-tokens` and `light-dark()`. Not checked: where the current theme switch (`theme.ts`) writes its attribute, and how `@std-ui/core` builds style sheets. Check both before step 4.

### Data flow

```
 defaults (code)
   + template (tokens.json, layout.json, style.css)      from .sensume/templates/<active>/
   + user options (Appearance page)                       from .sensume/settings.json
   + page options (front matter of one page)
        |
        v   resolve()  pure function, validated
   ResolvedConfig { tokens, layout, density, css }
        |
        +--> tokens  --> one constructable stylesheet in  @layer iam-theme   (document.adoptedStyleSheets)
        +--> density/theme --> attributes on <html>
        +--> layout  --> reactive state read by pages (home, doc, published)
        +--> css     --> sanitized sheet in @layer iam-template, scoped
```

### Modules (new, all under `src/appearance/`)

| File | Job |
|---|---|
| `options.ts` | The option registry: `{ id, type, default, label, hint, group, target }`. `target` is a token name or a layout key. The Appearance page is generated from it. |
| `schema.ts` | Hand-written validators for `template.json`, `tokens.json`, `layout.json`, `settings.json` (no new dependency). Unknown keys are errors. |
| `resolve.ts` | `resolve(defaults, template, user, page) -> ResolvedConfig`. Pure, tested. Later layers win key by key. |
| `apply.ts` | Writes the resolved tokens into one `CSSStyleSheet`, sets `data-theme` and `data-density`, publishes the layout state. Re-runs when anything changes (live apply). |
| `css-sanitize.ts` | Checks `style.css` (level 2) and returns a safe sheet or the list of problems. |
| `contrast.ts` | The check from `scripts/contrast.mjs` as a shared library (the script imports it too). |
| `store.ts` | Load and save `settings.json` and templates: cache in `localStorage` (instant), the repo is the truth. |
| `install.ts` | Download a template from a URL or `owner/repo`, validate, show the diff, write it to the repo. |
| `settings-page.ts` | The Appearance page (generated controls, live preview, reset, save as template). |

### How each part is applied

1. **Tokens.** One `CSSStyleSheet` holds `:root { --ui-primary: ...; }` for the resolved overrides, added to `document.adoptedStyleSheets` in a layer declared after `iam-tokens`:
   `@layer ui-tokens, iam-tokens, iam-template, iam-theme, iam-user;`
   Layers give a fixed order, so a template cannot beat a user option, and no `!important` is needed. Custom properties inherit through shadow roots, so `<iam-doc-card>` and the rest follow without changes.
2. **Light and dark.** Values are `light-dark(a, b)` pairs, as now, so a theme works in both modes with one file. A theme may give a single colour, which is used for both.
3. **Density and theme mode.** Attributes on `<html>` (`data-theme`, `data-density`), read by CSS (`:root[data-density="compact"] { --iam-card-min-height: ...}`).
4. **No flash.** The last resolved tokens are cached in `localStorage`, and a tiny inline script in `index.html` sets them before the first paint, the same way the theme mode must already be applied. The repo copy then replaces the cache when it has changed.
5. **Layout.** `resolve()` yields a `layout` object kept in a std-ui `state`. Pages read it in their `template()`, so a change re-renders. Home keeps a **registry** of named sections (`capture`, `tags`, `list`, `onThisDay`) and card fields (`title`, `summary`, `tags`, `date`, `image`); the layout only picks names and order. Unknown names are skipped. Column counts become `--iam-columns` plus container queries, so wide, medium and narrow follow the container, not the screen.
6. **Page scope.** For one page (front matter or a published page), the overrides are set as inline custom properties on a wrapper element, so they cannot leak to the rest of the app.
7. **Restricted CSS (level 2).** `new CSSStyleSheet().replaceSync(text)`, then walk `cssRules`:
   - allowed: style rules and `@media` / `@container` with allowed contents;
   - rejected: `@import`, `@font-face` with a remote `src`, `url()` to anything but the template's own `assets/`, `expression`, `behavior`, `-moz-binding`;
   - selectors must begin with an allowed target: the template root class, or an exposed part such as `iam-doc-card::part(title)`;
   - the sheet is wrapped in `@layer iam-template` and `@scope (.iam-ui)`;
   - size limit (for example 50 KB).
   Shadow DOM needs **parts**: the small components must add `part="title"`, `part="summary"`, `part="tags"`, `part="date"`. That list is the public styling contract, versioned by `templateApi`.
8. **Value checks.** Every token value is checked with `CSS.supports(property, value)` for the property type it belongs to, plus a deny list (`url(`, `@`, `;`, `{`, `}`), plus a length limit. Token names must match `^--(ui|iam)-[a-z0-9-]+$`.
9. **Contrast.** `settings-page.ts` and the loader run `contrast.ts` on the text and surface pairs. A pair below AA is refused in the UI; a template that fails is applied with the default text colours and a notice.
10. **Persistence.** `settings.json` is written through the contents API with the file `sha`; a conflict (changed elsewhere) asks before overwriting. Signed-out visitors of a published page get the owner's template through the raw file read, with no API call.
11. **Install.** `install.ts` reads `template.json` first, checks `templateApi`, size and file list, shows "this template changes: colours, home layout, extra CSS", then writes the files in one go. Download uses `raw.githubusercontent.com` (CORS allowed) or the contents API. A content hash is stored in `settings.json` so a later change in the source is noticed.

### Tests

- `resolve`: layer order, partial templates, missing keys, bad types.
- `schema`: a list of malformed and hostile files (extra keys, huge strings, wrong types).
- `css-sanitize`: every rejected construct above, plus accepted examples.
- value checks: `url(`, `;}`, custom property injection, names outside `--ui-*` and `--iam-*`.
- `contrast`: same fixtures as `scripts/contrast.mjs`.
- Browser: both themes, live apply, reset, a hostile template, a template with a newer `templateApi`.

### Risks and decisions to confirm

- **Parts are a public contract.** Once published, renaming a part breaks templates. Keep the list short and version it.
- **`@scope` and `adoptedStyleSheets` support** are fine in current Chromium, Firefox and Safari releases, but check the oldest browser we support before relying on `@scope` for templates.
- **Fonts.** Only fonts bundled in the template (`assets/`) or from a small allow list; no remote font hosts, for privacy.
- **Performance.** One sheet update per change; resolved config is cached; no per-component style recomputation.
- **Do not allow JavaScript in templates.** Behaviour comes only from reviewed plugins (release plan, section 5).

## 7. Work plan

Each step is small, keeps `npm run typecheck` and the tests green, and is checked in the browser in both themes.

1. **Cards, step A: even and informative.** Fixed height, summary clamped to 2 lines, date and tags in `<iam-doc-card>`, id into a tooltip. Add a `variant` attribute (`card`, `compact`). Tests for the date label and the tag overflow ("+n").
2. **View toggle and timeline.** `viewMode` state on home, saved in `localStorage`, month and day grouping helper (pure function with tests) and sticky headings.
3. **Tag chip row.** Use the labels already loaded; filter through the existing label search; keep the list in the keep-alive state.
4. **Tokens.** Add the new `--iam-*` tokens, update `scripts/contrast.mjs`, add `data-density`.
5. **Theme loader.** `theme-file.ts`: parse, validate (with a test list of bad inputs), apply. Default theme stays in CSS.
5a. **Appearance settings page (section 6b).** Generated from an option list (type, default, hint), live apply, reset, saved as the user's own template.
5b. **Template loader (section 6b).** Layout schema and validator, `.sensume/settings.json`, install from a URL or GitHub repo with a "what this changes" screen, restricted CSS check, `templateApi` version. Home reads its sections and card fields from the active layout instead of fixed code (do this refactor in steps 1 to 3 so the defaults are already a layout).
6. **Quick capture strip.**
7. **"On this day" row** (needs the index to look up by date).
8. **Per-page theme** and the theme editor (plugin work, see the release plan).

Steps 1 to 4 need no new data and no new permissions.

## 8. Open questions

- Is the timeline grouped by created date or updated date? (Life-log suggests created.)
- Should Compact be the default for signed-in users with many docs?
- Where does a user theme file live (`.sensume/theme.json` or a doc in `documents/`)?
- Do published pages use the owner's theme by default, or always the default theme?
- How many tags to show on a card (3?), and does the tag chip row use usage count or recent use?
- Templates: is level 2 (restricted CSS) worth the checking effort in the first version, or do we ship level 1 only?
- Templates: one active template per repo, or per page type (a different one for published pages)?
- Templates: what name and folder (`.sensume/`)? It must match the final product name.

## 9. Not checked yet

- The tree panel and the tags modal in the light theme (also listed in the rewrite plan).
- The exact token names in `@std-ui/components` beyond those used in `doc-card.ts` (`--ui-surface-2`, `--ui-radius-m`, `--ui-space-*`, `--ui-on-surface-muted`, `--ui-font-size*`, `--ui-shadow-2`, `--ui-primary`).
