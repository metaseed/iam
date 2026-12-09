// Placeholders in the html that are rendered after the doc is in the page (libraries load on first use).
import type { Feature } from '../feature.ts';
import { lispFeature } from './lisp/index.ts';
import { mathFeature } from './math/index.ts';
import { mermaidFeature } from './mermaid/index.ts';

export const embeds: readonly Feature[] = [lispFeature, mermaidFeature, mathFeature];