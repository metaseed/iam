// The registry of the doc features: everything that changes how a doc is rendered and enhanced, in the doc viewer and in
// the editor's preview. Groups apply in this order (widgets are inserted after the title in this order, and markdown
// plugins wrap each other's fence rules in this order); `edit-it` is last so it wraps the others. The pages and the
// renderer only loop over this list; see `feature.ts`. A group may use `feature.ts` and shared code, not another
// group's files. Features of other kinds (not about rendering a doc) get their own folder next to `doc/`.
import type { Feature } from './feature.ts';
import { codeFeatures } from './code/index.ts';
import { editIt } from './edit-it/index.ts';
import { embeds } from './embeds/index.ts';
import { meta } from './meta/index.ts';
import { scrollSync } from './scroll-sync/index.ts';

export const features: readonly Feature[] = [...meta, ...codeFeatures, ...embeds, editIt, scrollSync];