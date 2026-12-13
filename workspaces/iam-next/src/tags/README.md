# Tags

Everything about tags (GitHub issue labels) that is not the doc page itself.

| File | What it is |
|---|---|
| `types.ts` | `TagManagerActions` (what the manager may do, one object) and `TagDoc` |
| `tag-actions.ts` | `createTagActions(caches)`: the real actions on one source (labels, and the head meta of docs). Failures show a snackbar and are thrown again |
| `tag-manager.ts` | `<iam-tag-manager>`: the chip list, the "Create" chip, apply / delete. Used by the editor page (`manage` off) and the dialog (`manage` on) |
| `tag-editor.ts` | `<iam-tag-editor>`: the one-line form. Edits what it is `seed`ed with; says `apply` / `cancel` / `delete` through events |
| `tag-docs.ts` | `<iam-tag-docs>`: the docs that have a tag; add a doc (shared doc search), remove one (undo countdown) |
| `tag-filter.ts` | `matchTags`: which tags the input shows, and whether a new one can be made (pure) |
| `tag-color.ts` | `labelColor`, `isColor`, `randomColor` |
| `tag-text.ts` | add / remove a tag in the `tag:` list of a doc's head meta |
| `tag-styles.ts` | chip and round icon-button styles shared by the shadow roots above and the doc widget |
| `tag-dialog.ts`, `tags-cloud.ts` | `openTagsDialog({ select })`: the manager in a modal, one per data source |

The doc widget (`<iam-tags>`: the doc's chips, the "+ Tag" box) stays in `features/doc/meta/tags/`.

## Flow

```
page / widget --actions--> <iam-tag-manager> --seed--> <iam-tag-editor>
                                   |                        events: apply, cancel, delete
                                   +--> <iam-tag-docs> --actions--> doc search, undo countdown
tag-actions.ts --> githubCache (labels, docsWithTag) + storeCache (save a doc with its tags)
```

- The manager and its parts get everything through `actions`; a missing member turns its feature off. A page that treats
  its own doc differently (the editor changes its text, not the saved doc) wraps the real actions.
- New feature on the manager: add it to `TagManagerActions`, to `createTagActions`, and use it where it is needed.
  Nothing has to be passed through the widget or the decorate context.
- Removing a tag from a doc, like deleting a doc, goes through `undoable` (`ui/overlay/native-snackbar.ts`).
