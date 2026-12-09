// Inline lisp: `*( ... )*` in a paragraph is evaluated and its result put in the page.
import type { Feature } from '../../feature.ts';
import { lisp } from './lisp.ts';

export const lispFeature: Feature = { name: 'lisp', markdown: lisp };