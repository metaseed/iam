import { describe, expect, it, vi } from 'vitest';
import type { Label } from '../github/issues.ts';
import { DocStore } from '../store/doc-store.ts';
import { createTagCloud, isColor, randomColor } from './tag-cloud.ts';

function setup(initial: Label[] = [{ name: 'js', color: 'ff0000', description: 'code' }, { name: 'css', color: '00ff00' }]) {
	const store = new DocStore();
	store.tags.upsertMany(initial);
	const github = {
		listLabels: vi.fn(async () => initial),
		createLabel: vi.fn(async (d: Label) => ({ ...d })),
		editLabel: vi.fn(async (name: string, d: { newName?: string; color?: string; description?: string }) => ({ name: d.newName ?? name, color: d.color, description: d.description })),
		deleteLabel: vi.fn(async () => undefined),
		docsWithTag: vi.fn(async () => []),
	};
	return { store, github, cloud: createTagCloud({ store, github }) };
}

describe('tag cloud', () => {
	it('colors: validates 6 hex digits and makes a valid random one', () => {
		expect(isColor('a1B2c3')).toBe(true);
		expect(['12345', 'gggggg', '#aabbcc', ''].some(isColor)).toBe(false);
		expect(isColor(randomColor(() => 0))).toBe(true);
		expect(randomColor(() => 0.999999999)).toHaveLength(6);
	});

	it('lists the tags by name and fills the form on select', () => {
		const { cloud, github } = setup();
		expect(cloud.tags.get().map((t) => t.name)).toEqual(['css', 'js']);
		cloud.select('js');
		expect([cloud.name.get(), cloud.color.get(), cloud.description.get()]).toEqual(['js', 'ff0000', 'code']);
		expect(github.docsWithTag).toHaveBeenCalledWith('js');
	});

	it('apply shows only for a valid change, renames in the store, and keeps the selection', async () => {
		const { cloud, github, store } = setup();
		cloud.select('js');
		expect(cloud.canApply.get()).toBe(false); // nothing changed
		cloud.name.set('javascript');
		expect(cloud.canApply.get()).toBe(true);
		cloud.color.set('xyz');
		expect(cloud.canApply.get()).toBe(false); // bad color
		cloud.color.set('0000FF');
		cloud.name.set('css');
		expect(cloud.canApply.get()).toBe(false); // name taken by another tag
		cloud.name.set('javascript');
		await cloud.apply();
		expect(github.editLabel).toHaveBeenCalledWith('js', { newName: 'javascript', color: '0000ff', description: 'code' });
		expect(store.tags.hasKey('js')).toBe(false);
		expect(store.tags.peekByKey('javascript')?.color).toBe('0000ff');
		expect(cloud.selected.get()).toBe('javascript');
	});

	it('adds a new tag only for a free name and selects it', async () => {
		const { cloud, github, store } = setup();
		cloud.select(undefined);
		expect(cloud.canAdd.get()).toBe(false); // empty name
		cloud.name.set('js');
		expect(cloud.canAdd.get()).toBe(false); // exists
		cloud.name.set(' ts ');
		expect(cloud.canAdd.get()).toBe(true);
		await cloud.add();
		expect(github.createLabel).toHaveBeenCalledWith(expect.objectContaining({ name: 'ts' }));
		expect(store.tags.hasKey('ts')).toBe(true);
		expect(cloud.selected.get()).toBe('ts');
	});

	it('remove deletes on GitHub and in the store, then starts a new draft', async () => {
		const { cloud, github, store } = setup();
		cloud.select('css');
		await cloud.remove();
		expect(github.deleteLabel).toHaveBeenCalledWith('css');
		expect(store.tags.hasKey('css')).toBe(false);
		expect(cloud.selected.get()).toBeUndefined();
	});

	it('a failed write keeps the state, sets the error and rethrows', async () => {
		const { cloud, github, store } = setup();
		github.deleteLabel.mockRejectedValue(new Error('403'));
		cloud.select('css');
		await expect(cloud.remove()).rejects.toThrow('403');
		expect((cloud.error.get() as Error).message).toBe('403');
		expect(store.tags.hasKey('css')).toBe(true);
		expect(cloud.loading.get()).toBe(false);
	});

	it('only the latest selection fills the doc list', async () => {
		const { cloud, github } = setup();
		let release!: (v: never[]) => void;
		github.docsWithTag.mockImplementationOnce(() => new Promise((r) => (release = r as never)));
		cloud.select('js');
		cloud.select('css');
		release([]);
		await Promise.resolve();
		expect(cloud.docsLoading.get()).toBe(false);
	});
});
