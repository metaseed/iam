import { describe, expect, it, vi } from 'vitest';
import { createTagActions } from './tag-actions.ts';

/** Fakes with just what the actions touch. */
function setup(overrides: { createLabel?: () => Promise<unknown>; update?: () => Promise<unknown> } = {}) {
	const tags = new Map<string, { name: string; color: string; description: string }>();
	const meta = { id: 7, title: 'Seven', format: 'md', tag: ['a'], version: '1.0.0' };
	const content = { id: 7, format: 'md', content: '# Seven\n---\ntag: [a]\n---\nbody\n' };
	const update = vi.fn(overrides.update ?? (async () => undefined));
	const githubCache = {
		createLabel: vi.fn(overrides.createLabel ?? (async () => ({}))),
		docsWithTag: vi.fn(async () => [{ id: 1, title: 'One', format: 'md' }, { id: 7, title: 'Seven', format: 'md' }]),
		forgetTag: vi.fn(),
	};
	const store = {
		tags: {
			hasKey: (n: string) => tags.has(n),
			upsert: (t: { name: string; color: string; description: string }) => void tags.set(t.name, t),
			removeKey: (n: string) => void tags.delete(n),
			getByKey: (n: string) => tags.get(n),
			get: () => [...tags.values()],
		},
		getMeta: () => meta,
	};
	const storeCache = {
		readMeta: async function* () { yield meta; },
		readContent: async function* () { yield content; },
		update,
	};
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const actions = createTagActions({ store, storeCache, githubCache, src: 'me/repo' } as any);
	return { actions, tags, update, githubCache };
}

describe('createTagActions', () => {
	it('create: the tag shows at once and stays when GitHub says yes', async () => {
		const { actions, tags, githubCache } = setup();
		await actions.create('new', 'ff0000', 'desc');
		expect(tags.get('new')).toMatchObject({ color: 'ff0000' });
		expect(githubCache.createLabel).toHaveBeenCalledWith({ name: 'new', color: 'ff0000', description: 'desc' });
	});

	it('create: the tag is taken back and the error thrown when GitHub says no', async () => {
		const { actions, tags } = setup({ createLabel: async () => { throw new Error('no'); } });
		await expect(actions.create('new', 'ff0000')).rejects.toThrow('no');
		expect(tags.has('new')).toBe(false);
	});

	it('docsWithTag: gives title and link, leaving out the doc asked to skip', async () => {
		const { actions } = setup();
		const docs = await actions.docsWithTag('a', 7);
		expect(docs.map((d) => d.id)).toEqual([1]);
		expect(docs[0]!.href).toContain('1');
	});

	it('addToDoc: writes the tag into the head meta, saves once, forgets the remembered list and returns the doc', async () => {
		const { actions, update, githubCache } = setup();
		const doc = await actions.addToDoc(7, 'b');
		expect(update).toHaveBeenCalledTimes(1);
		const [meta, content] = update.mock.calls[0] as unknown as [{ tag: string[] }, { content: string }];
		expect(meta.tag).toEqual(['a', 'b']);
		expect(content.content).toContain('tag: [a, b]');
		expect(githubCache.forgetTag).toHaveBeenCalledWith('b');
		expect(doc).toMatchObject({ id: 7, title: 'Seven' });
	});

	it('removeFromDoc: takes the tag out of the text and the meta', async () => {
		const { actions, update } = setup();
		await actions.removeFromDoc(7, 'a');
		const [meta, content] = update.mock.calls[0] as unknown as [{ tag: string[] }, { content: string }];
		expect(meta.tag).toEqual([]);
		expect(content.content).not.toContain('tag: [a');
	});

	it('addToDoc: a failed save is thrown to the caller', async () => {
		const { actions } = setup({ update: async () => { throw new Error('conflict'); } });
		await expect(actions.addToDoc(7, 'b')).rejects.toThrow('conflict');
	});
});
