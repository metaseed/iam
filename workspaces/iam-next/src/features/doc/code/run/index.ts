// The run button of js code blocks; the code runs in a sandboxed iframe.
import type { Feature } from '../../feature.ts';
import { scriptDecorator } from './script-run.ts';
import { styles } from './styles.ts';

export const codeRun: Feature = {
	name: 'code-run',
	styles,
	attach: ({ host, doc }) => scriptDecorator(host, doc, null),
};