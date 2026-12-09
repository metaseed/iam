// Mermaid diagrams. Mermaid is loaded when a doc first has a diagram.
import type { Feature } from '../../feature.ts';
import { mermaid, mermaidDecorator } from './mermaid.ts';
import { styles } from './styles.ts';

export const mermaidFeature: Feature = { name: 'mermaid', markdown: mermaid, enhance: mermaidDecorator, styles };