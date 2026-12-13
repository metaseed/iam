// Opens the tags manager in a modal dialog (loaded on first use). The same call serves the home page and the pages
// about one tag: `select` opens that tag's editor, a link clicked inside closes the dialog.
import { modal } from '../ui/overlay/native-dialog.ts';

type Sheet = ReturnType<typeof modal>;

export async function openTagsDialog({ select }: { select?: string } = {}): Promise<Sheet> {
	await import('./tags-cloud.ts');
	const cloud = document.createElement('iam-tags-cloud') as HTMLElement & { select?: string };
	cloud.select = select;
	const sheet = modal(cloud, 'Tags');
	cloud.addEventListener('click', (e) => (e.target as Element).closest?.('a') && sheet.close());
	return sheet;
}
