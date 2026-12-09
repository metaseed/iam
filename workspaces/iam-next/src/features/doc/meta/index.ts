// Widgets driven by the head meta, inserted after the title in this order (as in the old app).
import type { Feature } from '../feature.ts';
import { subpage } from './subpage/index.ts';
import { tags } from './tags/index.ts';
import { toc } from './toc/index.ts';
import { version } from './version/index.ts';

export const meta: readonly Feature[] = [version, toc, tags, subpage];