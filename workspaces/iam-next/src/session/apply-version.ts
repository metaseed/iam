// "Apply this version": makes the text of an old version the newest one, as a new commit (the history keeps every
// version, nothing is rewritten). It goes through the same edit path as the editor, so it is saved the same way.
import type { Commit } from '../github/model.ts';
import { EditSession } from './edit-session.ts';
import type { ReadSession, SessionDeps } from './read-session.ts';

/** UTC, so the note reads the same on every machine (the history list shows local time). */
const noteDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

/**
 * The change note of the restoring commit: which version came back (by its save time, as the history lists it; the
 * version number is often the same for many saves) and what that version's own note said, so the history reads
 * "restore version of Apr 21, 2022, 6:29 AM UTC: remove tag memorize". A restore of a restore does not nest the prefix.
 * Without the commit (it could not be read) the short sha names the version.
 */
export function restoreNote(ver: string, commit?: Pick<Commit, 'commit'>): string {
	const own = /, change:\s*(.*)$/.exec(commit?.commit.message ?? '')?.[1]?.trim().replace(/^restore version of \w+ \d+, \d{4}, \d+:\d{2}\s[AP]M( UTC)?(: )?|^restore version \w+(: )?/, '');
	const saved = commit ? new Date(commit.commit.committer.date) : undefined;
	// newer ICU puts a narrow no-break space before AM/PM; the note keeps plain spaces
	const which = saved && !Number.isNaN(saved.getTime()) ? `of ${noteDate.format(saved).replace(/\s/g, ' ')} UTC` : ver.slice(0, 7);
	return `restore version ${which}${own ? `: ${own}` : ''}`;
}

export type ApplyResult = 'applied' | 'same';

/** Saves the old version shown by `session` as the newest one; `'same'` when it already is. Throws when the save fails. */
export async function applyVersion(session: ReadSession, deps: SessionDeps): Promise<ApplyResult> {
	const { id, format, src, ver } = session.key;
	const text = session.versionText.peek();
	if (id === undefined || !ver || text === undefined) throw new Error('There is no old version to apply.');

	const editor = await EditSession.open(deps, { id: String(id), format, src });
	try {
		const { edit } = editor;
		if (edit.text.peek() === text) return 'same';
		edit.edit(text);
		edit.changeNote.set(restoreNote(ver, session.versionCommit.peek()));
		if ((await edit.save()) === undefined) throw edit.error.peek() ?? new Error('Could not save the version.');
		return 'applied';
	} finally {
		await editor.dispose();
	}
}
