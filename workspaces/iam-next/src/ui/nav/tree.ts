// Keyboard support for a tree made of nested <details> (`ul.tree > li > details > summary`). The markup and styles are
// plain HTML and CSS (`base.css`), this adds the tree keys: Down/Up move between visible rows, Right opens a node
// (or moves into it when open), Left closes it (or moves to its parent). Enter/Space toggle natively.
//
//   <ul class="tree" role="tree">
//     <li role="none"><details><summary role="treeitem">Node</summary><ul role="group"><li>…</li></ul></details></li>
//     <li role="none"><a role="treeitem" href="/doc?id=2">Leaf</a></li>
//   </ul>
//
// Returns a function that removes the listener.
const ROW = 'summary, a[role="treeitem"], [role="treeitem"]';

/** The rows a user can reach now: those not inside a closed <details> (a node's own summary is always reachable). */
export function visibleRows(root: HTMLElement): HTMLElement[] {
	return [...root.querySelectorAll<HTMLElement>(ROW)].filter((row) => {
		for (let el = row.parentElement; el && el !== root; el = el.parentElement) {
			if (el instanceof HTMLDetailsElement && !el.open && row.parentElement !== el) return false;
		}
		return true;
	});
}

function parentRow(row: HTMLElement): HTMLElement | null {
	const owner = row.closest('ul')?.closest('details');
	return owner?.querySelector<HTMLElement>(':scope > summary') ?? null;
}

export function treeKeys(root: HTMLElement): () => void {
	const onKey = (e: KeyboardEvent): void => {
		const row = (e.target as HTMLElement).closest<HTMLElement>(ROW);
		if (!row || !root.contains(row)) return;
		const rows = visibleRows(root);
		const i = rows.indexOf(row);
		const details = row instanceof HTMLElement && row.tagName === 'SUMMARY' ? (row.parentElement as HTMLDetailsElement) : null;
		let target: HTMLElement | null | undefined;
		switch (e.key) {
			case 'ArrowDown':
				target = rows[i + 1];
				break;
			case 'ArrowUp':
				target = rows[i - 1];
				break;
			case 'Home':
				target = rows[0];
				break;
			case 'End':
				target = rows[rows.length - 1];
				break;
			case 'ArrowRight':
				if (details && !details.open) details.open = true;
				else if (details) target = rows[i + 1];
				break;
			case 'ArrowLeft':
				if (details?.open) details.open = false;
				else target = parentRow(row);
				break;
			default:
				return;
		}
		e.preventDefault();
		// a summary takes focus itself; a leaf row hands it to its link
		(target?.tagName === 'SUMMARY' ? target : (target?.querySelector('a') ?? target))?.focus();
	};
	root.addEventListener('keydown', onKey);
	return () => root.removeEventListener('keydown', onKey);
}
