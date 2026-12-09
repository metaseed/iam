// Formulas: KaTeX and AsciiMath, inline and as blocks. KaTeX is loaded when a doc first has a formula.
import type { Feature } from '../../feature.ts';
import { math, mathDecorator } from './math.ts';
import { styles } from './styles.ts';

export const mathFeature: Feature = { name: 'math', markdown: math, enhance: mathDecorator, styles };