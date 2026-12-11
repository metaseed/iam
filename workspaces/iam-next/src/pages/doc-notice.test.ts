import { afterEach, describe, expect, it } from 'vitest';
import './doc-notice.ts';
import type { DocNoticeElement } from './doc-notice.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

type Item = { isDeleted?: boolean };
type Status = { isSyncing?: boolean; isDbDirty?: boolean; isStoreDirty?: boolean };

/** A store with just what the notice reads. */
function fakeStore(item?: Item, status?: Status) {
	return {
		contents: { getByKey: () => item },
		statuses: { getByKey: () => status },
	} as unknown as DocNoticeElement['store'] extends { get(): infer S } ? S : never;
}

async function make(item?: Item, status?: Status, error?: unknown): Promise<DocNoticeElement> {
	const el = document.createElement('iam-doc-notice') as DocNoticeElement;
	document.body.append(el);
	el.store.set(fakeStore(item, status));
	el.docId.set(1);
	el.error.set(error);
	await tick();
	return el;
}
const text = (el: DocNoticeElement) => el.textContent?.trim() ?? '';
const notices = (el: DocNoticeElement) => [...el.querySelectorAll('p')].map((p) => p.textContent ?? '');
const count = (el: DocNoticeElement) => notices(el).length;

afterEach(() => { document.body.innerHTML = ''; });

describe('<iam-doc-notice>', () => {
	it('shows nothing for a doc that is fine', async () => {
		expect(text(await make({}, {}))).toBe('');
	});
	it('shows deleted alone', async () => {
		const el = await make({ isDeleted: true }, { isSyncing: true, isDbDirty: true }, new Error('x'));
		expect(count(el)).toBe(1);
		expect(text(el)).toMatch(/deleted/);
	});
	it('stacks the notices that apply, the most important first', async () => {
		const el = await make({}, { isSyncing: true, isDbDirty: true }, new Error('x'));
		const [first, second, third] = notices(el);
		expect(first).toMatch(/Saving to GitHub/);
		expect(second).toMatch(/not yet on GitHub/);
		expect(third).toMatch(/Could not check for a newer version/);
	});
	it('shows the failed check alone when nothing else applies', async () => {
		expect(notices(await make({}, {}, new Error('x')))).toHaveLength(1);
	});	it('offline replaces the failed check, next to the unsaved notice', async () => {
		const el = await make({}, { isDbDirty: true }, new Error('x'));
		window.dispatchEvent(new Event('offline'));
		await tick();
		const list = notices(el);
		expect(list).toHaveLength(2);
		expect(list[1]).toMatch(/Offline/);
		window.dispatchEvent(new Event('online'));
	});
	it('says when the device is offline, and clears when it is back', async () => {
		const el = await make({}, {});
		window.dispatchEvent(new Event('offline'));
		await tick();
		expect(text(el)).toMatch(/Offline/);
		window.dispatchEvent(new Event('online'));
		await tick();
		expect(text(el)).toBe('');
	});
});
