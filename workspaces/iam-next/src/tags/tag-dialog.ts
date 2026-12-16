// Opens the tags manager in a modal dialog (loaded on first use). The same call serves the home page and the pages
// about one tag: `select` opens that tag's editor, a link clicked inside closes the dialog.
import { modal } from '@std-ui/components';
import { t } from '@std-ui/core';

type Sheet = ReturnType<typeof modal>;

export async function openTagsDialog({ select }: { select?: string } = {}): Promise<Sheet> {
	await import('./tags-cloud.ts');
	const sheet = modal(t`<iam-tags-cloud .select=${select} @click=${(e: Event) => (e.target as Element).closest?.('a') && sheet.close()}></iam-tags-cloud>`, 'Tags');
	return sheet;
}