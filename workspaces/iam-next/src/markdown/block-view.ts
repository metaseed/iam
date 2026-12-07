/**
 * Keeps a container in step with a list of html blocks, touching only the blocks that changed. The editor preview
 * renders on every (debounced) keystroke; blocks that did not change keep their DOM, so mermaid output, widgets,
 * images and the scroll position survive. Common blocks at the start and the end are kept, the middle is replaced.
 */
export interface BlockView {
	/** Makes the container show `blocks`. Returns how many blocks were replaced (removed or inserted). */
	update(blocks: readonly string[]): { removed: number; inserted: number };
	/** Removes everything this view put in the container. */
	clear(): void;
	/** The first element of each block, in order (`undefined` for a block that renders only text). */
	elements(): Array<Element | undefined>;
}

export function blockView(container: Element): BlockView {
	let htmls: string[] = [];
	// DOM nodes of each block, parallel to `htmls`
	let nodes: Node[][] = [];

	const build = (html: string): Node[] => {
		const t = container.ownerDocument.createElement('template');
		t.innerHTML = html;
		return [...t.content.childNodes];
	};

	return {
		update(next) {
			let head = 0;
			const max = Math.min(htmls.length, next.length);
			while (head < max && htmls[head] === next[head]) head++;
			let tail = 0;
			while (tail < max - head && htmls[htmls.length - 1 - tail] === next[next.length - 1 - tail]) tail++;

			const oldEnd = htmls.length - tail;
			const newEnd = next.length - tail;
			// first node after the replaced range (null = end of container's own blocks)
			let after: Node | null = null;
			for (let i = oldEnd; i < nodes.length && !after; i++) after = nodes[i]![0] ?? null;

			for (let i = head; i < oldEnd; i++) for (const n of nodes[i]!) n.parentNode?.removeChild(n);

			const created: Node[][] = [];
			for (let i = head; i < newEnd; i++) {
				const group = build(next[i]!);
				created.push(group);
				for (const n of group) container.insertBefore(n, after);
			}

			nodes.splice(head, oldEnd - head, ...created);
			htmls = [...next];
			return { removed: oldEnd - head, inserted: newEnd - head };
		},
		elements() {
			return nodes.map((group) => group.find((n): n is Element => n.nodeType === 1));
		},
		clear() {
			for (const group of nodes) for (const n of group) n.parentNode?.removeChild(n);
			nodes = [];
			htmls = [];
		},
	};
}
