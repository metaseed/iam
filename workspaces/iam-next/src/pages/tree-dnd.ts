// Drag and drop rules of the doc tree, without any DOM: where on a row the pointer is, and where a drop would put the doc.
// A row can be dropped on its upper quarter (before it), its lower quarter (after it) or the middle (under it, as its last sub page).
export type Zone = 'before' | 'after' | 'into';

/** The share of a row's height, from each edge, that means "before" / "after". */
const EDGE = 0.25;

/** The doc being dragged: its source, the list it comes from and its id. */
export interface Drag {
	src: string;
	parent: number;
	child: number;
}

/** The row under the pointer. `parent` is undefined on the root. */
export interface Row {
	src: string;
	id: number;
	parent: number | undefined;
}

/** The part of a tree these rules read. */
export interface DropTree {
	canAdd(parent: number, child: number): boolean;
	childIds(id: number): readonly number[];
}

/** The zone for a pointer at `fraction` (0 top .. 1 bottom) of a row. The root has only the middle. */
export function zoneAt(fraction: number, isRoot: boolean): Zone {
	if (isRoot) return 'into';
	return fraction < EDGE ? 'before' : fraction > 1 - EDGE ? 'after' : 'into';
}

/** Where a drop would put the dragged doc: the list (`to`) and the index in it. Undefined when it may not go there. */
export function dropTarget(tree: DropTree, drag: Drag | undefined, row: Row, zone: Zone): { to: number; index?: number } | undefined {
	if (!drag || drag.src !== row.src || drag.child === row.id) return undefined;
	if (zone === 'into') return tree.canAdd(row.id, drag.child) ? { to: row.id } : undefined;
	const to = row.parent;
	if (to === undefined || to === drag.child || (to !== drag.parent && !tree.canAdd(to, drag.child))) return undefined;
	const at = tree.childIds(to).indexOf(row.id);
	return at < 0 ? undefined : { to, index: zone === 'before' ? at : at + 1 };
}
