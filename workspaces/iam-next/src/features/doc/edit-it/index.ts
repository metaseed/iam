// Edit pencils: hover (or tap) a paragraph, heading, list item or code block to get a pencil that opens the editor at
// that line; in the editor's preview it moves the editor cursor. Everything of the feature is in this folder.
import type { Feature } from '../feature.ts';
import { attachEditItEditor } from './editor.ts';
import { editItMarkdown } from './markdown.ts';
import { styles } from './styles.ts';
import { attachEditIt } from './view.ts';

export const editIt: Feature = {
	name: 'edit-it',
	markdown: editItMarkdown,
	env: { view: { editIt: 'absolute' }, preview: { editIt: 'relative' } },
	styles,
	attach: (ctx) => (ctx.kind === 'view' ? attachEditIt(ctx) : undefined),
	editor: attachEditItEditor,
};
