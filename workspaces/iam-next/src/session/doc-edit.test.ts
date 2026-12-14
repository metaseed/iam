import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Doc, DocContent, DocMeta } from '../cache/model.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import { DocStore } from '../store/doc-store.ts';
import { StoreCache, type StoreNext } from '../store/store-cache.ts';
import { createDocEdit, metaForText } from './doc-edit.ts';

const meta = (id: number, extra: Partial<DocMeta> = {}): DocMeta => ({
	id, title: 'Old', createDate: new Date(2020, 0, 1), updateDate: new Date(2020, 0, 2),
	summary: '', imageData: '', format: 'md', isDeleted: false, ...extra,
});
const content = (id: number, text: string, sha = 's1'): DocContent => ({ id, content: text, sha, format: 'md', isDeleted: false });

describe('createDocEdit', () => {
	let store: DocStore;
	let next: { [K in keyof StoreNext]: ReturnType<typeof vi.fn> };
	let cache: StoreCache;

	beforeEach(() => {
		vi.useFakeTimers();
		store = new DocStore();
		next = {
			readBulkMeta: vi.fn(), readMeta: vi.fn(), readContent: vi.fn(), create: vi.fn(),
			update: vi.fn(async (m: DocMeta, c: DocContent): Promise<Doc> => ({ meta: m, content: { ...c, sha: 's2' } })),
			delete: vi.fn(), dirtyIds: vi.fn(async () => []),
		};
		cache = new StoreCache(store, next as unknown as StoreNext);
		store.metas.upsert(meta(5));
		store.contents.upsert(content(5, '# Old\n\nbody'));
	});
	afterEach(() => vi.useRealTimers());

	it('keeps typed text in the store after the pause, marked dirty', async () => {
		const e = createDocEdit({ store, storeCache: cache, id: 5, stashDelay: 500 });
		e.edit('# New title\n\n*sum* text');
		expect(store.getContent(5)!.content).toBe('# Old\n\nbody');
		await vi.advanceTimersByTimeAsync(500);
		expect(store.getContent(5)!.content).toBe('# New title\n\n*sum* text');
		expect(store.getMeta(5)).toMatchObject({ title: 'Old' }); // meta only changes through update below
		expect(store.dirty.peekByKey(5)).toMatchObject({ id: 5 });
		expect(store.statuses.peekByKey(5)!.isStoreDirty).toBe(true);
		expect(next.update).not.toHaveBeenCalled();
	});

	it('save writes through with the change note and clears the dirty state', async () => {
		const e = createDocEdit({ store, storeCache: cache, id: 5 });
		e.edit('# New title\n\n*sum*');
		e.changeNote.set('fix typo');
		expect(await e.save()).toBe(5);
		const [m, c, note, force] = next.update.mock.calls[0]!;
		expect(m).toMatchObject({ title: 'New title', summary: 'sum' });
		expect(c.content).toBe('# New title\n\n*sum*');
		expect(note).toBe('fix typo');
		expect(force).toBe(true);
		expect(store.getContent(5)!.sha).toBe('s2');
		expect(e.unsaved.get()).toBe(false);
		expect(e.changeNote.get()).toBe('');
		expect(e.error.get()).toBeUndefined();
	});

	it('a failed save keeps the text and reports the error', async () => {
		next.update.mockRejectedValueOnce(new Error('boom'));
		const e = createDocEdit({ store, storeCache: cache, id: 5 });
		e.edit('changed');
		expect(await e.save()).toBeUndefined();
		expect(String(e.error.get())).toContain('boom');
		expect(e.unsaved.get()).toBe(true);
		expect(e.saving.get()).toBe(false);
		expect(await e.save()).toBe(5); // a retry works and clears the error
		expect(e.error.get()).toBeUndefined();
	});

	it('text typed while a save runs is kept and still counts as unsaved', async () => {
		const e = createDocEdit({ store, storeCache: cache, id: 5 });
		e.edit('first');
		let release!: () => void;
		next.update.mockImplementationOnce(async (m: DocMeta, c: DocContent): Promise<Doc> => {
			await new Promise<void>((r) => (release = r));
			return { meta: m, content: { ...c, sha: 's2' } };
		});
		const saving = e.save();
		await vi.advanceTimersByTimeAsync(0);
		e.text.set('first and more');
		release();
		await saving;
		expect(e.text.get()).toBe('first and more');
		expect(e.unsaved.get()).toBe(true);
	});

	it('dispose keeps the text of an existing doc', async () => {
		const e = createDocEdit({ store, storeCache: cache, id: 5 });
		e.edit('typed just before leaving');
		await e.dispose();
		expect(store.getContent(5)!.content).toBe('typed just before leaving');
		vi.advanceTimersByTime(5000);
		expect(next.update).not.toHaveBeenCalled();
	});

	it('a draft is guarded once typed in, and save creates it under its real id', async () => {
		cache.createDraft();
		next.create.mockResolvedValue({ meta: meta(9, { title: 'Made' }), content: content(9, '# Made') });
		const e = createDocEdit({ store, storeCache: cache, id: NEW_DOC_ID });
		expect(e.needsGuard.get()).toBe(false);
		e.edit('# Made');
		expect(e.needsGuard.get()).toBe(true);
		expect(await e.save()).toBe(9);
		expect(next.create).toHaveBeenCalledWith('# Made', 'md');
		expect(store.getContent(9)).toBeDefined();
		expect(store.getContent(NEW_DOC_ID)).toBeUndefined();
		await e.dispose();
	});

	it('an existing doc asks before leaving only after a failed stash', async () => {
		const e = createDocEdit({ store, storeCache: cache, id: 5 });
		e.edit('x');
		expect(e.needsGuard.get()).toBe(false);
	});
});

describe('metaForText', () => {
	it('takes title, summary, picture and head meta from the text', () => {
		const text = '# T2\n---\nversion: 2.0.0\nsubPage: [3]\nenable: [toc]\n---\n*short* ![i](a.png)\n';
		expect(metaForText(meta(1), text)).toMatchObject({ title: 'T2', summary: 'short', imageData: 'a.png', version: '2.0.0', subPage: [3], enable: ['toc'] });
	});
	it('keeps the old title when the text has none', () => {
		expect(metaForText(meta(1), 'no heading').title).toBe('Old');
	});
});
