// Fenced code blocks: Prism highlighting, the header with the language, and the buttons (wrap, copy, full screen).
import type { Feature } from '../../feature.ts';
import { codeActions, codeBlocks } from './code.ts';
import { styles } from './styles.ts';

export const code: Feature = {
	name: 'code',
	markdown: codeBlocks,
	styles,
	attach: ({ host }) => codeActions(host),
};