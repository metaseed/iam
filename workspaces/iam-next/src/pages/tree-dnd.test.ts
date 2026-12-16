import { describe, expect, it } from 'vitest';
import { dropTarget, zoneAt, type DropTree } from './tree-dnd.ts';

// 1 -> [2, 3]; 2 -> [4]
const lists: Record<number, number[]> = { 1: [2, 3], 2: [4], 3: [], 4: [] };
const tree: DropTree = {
	childIds: (id) => lists[id] ?? [],
	canAdd: (parent, child) => !(lists[parent] ?? []).includes(child) && parent !== child && !(parent === 4 && child === 2),
};

describe('zoneAt', () => {
	it('splits a row in quarters, the root only has the middle', () => {
		expect(zoneAt(0.1, false)).toBe('before');
		expect(zoneAt(0.5, false)).toBe('into');
		expect(zoneAt(0.9, false)).toBe('after');
		expect(zoneAt(0.1, true)).toBe('into');
	});
});

describe('dropTarget', () => {
	const drag = { src: 'a', parent: 1, child: 3 };
	it('puts a doc before or after a sibling, as an index in the list', () => {
		expect(dropTarget(tree, drag, { src: 'a', id: 2, parent: 1 }, 'before')).toEqual({ to: 1, index: 0 });
		expect(dropTarget(tree, drag, { src: 'a', id: 2, parent: 1 }, 'after')).toEqual({ to: 1, index: 1 });
	});
	it('puts a doc under a row', () => {
		expect(dropTarget(tree, drag, { src: 'a', id: 2, parent: 1 }, 'into')).toEqual({ to: 2 });
	});
	it('refuses another source, itself, and places that are not allowed', () => {
		expect(dropTarget(tree, drag, { src: 'b', id: 2, parent: 1 }, 'into')).toBeUndefined();
		expect(dropTarget(tree, drag, { src: 'a', id: 3, parent: 1 }, 'into')).toBeUndefined();
		expect(dropTarget(tree, { src: 'a', parent: 1, child: 2 }, { src: 'a', id: 4, parent: 2 }, 'into')).toBeUndefined();
		expect(dropTarget(tree, undefined, { src: 'a', id: 2, parent: 1 }, 'into')).toBeUndefined();
		expect(dropTarget(tree, drag, { src: 'a', id: 1, parent: undefined }, 'before')).toBeUndefined();
	});
});
