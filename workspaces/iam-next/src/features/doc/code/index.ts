// Fenced code: highlighting and buttons, then the run button that builds on its markup.
import type { Feature } from '../feature.ts';
import { code } from './highlight/index.ts';
import { codeRun } from './run/index.ts';

export const codeFeatures: readonly Feature[] = [code, codeRun];