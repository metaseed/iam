// Scroll sync between the editor and the preview. Blocks know the source line they start at (`renderBlocks().lines`),
// so a position is mapped line -> block + fraction -> pixel, and back. The mapping is pure (`lineToBlock`,
// `blockToLine`); `syncScroll` wires it to a CodeMirror view and the preview's scroll container.
import type { EditorView } from '@codemirror/view';

/** The block that holds `line` (0-based) and how far into it the line is (0..1). `lines` is ascending. */
export function lineToBlock(lines: readonly number[], line: number, totalLines: number): { index: number; fraction: number } | undefined {
	if (!lines.length) return undefined;
	let index = 0;
	for (let i = 0; i < lines.length; i++) {
		if (lines[i]! <= line) index = i;
		else break;
	}
	const from = lines[index]!;
	const to = lines[index + 1] ?? totalLines;
	return { index, fraction: to > from ? Math.min(1, Math.max(0, (line - from) / (to - from))) : 0 };
}

/** The inverse: the (fractional) line for a position inside a block. */
export function blockToLine(lines: readonly number[], index: number, fraction: number, totalLines: number): number {
	const from = lines[index] ?? 0;
	const to = lines[index + 1] ?? totalLines;
	return from + (to - from) * fraction;
}

/**
 * The block to measure for block `index`: itself, or the nearest earlier block that has an element (a block can render
 * only comments or text). `fraction` is dropped to 0 when the block moved.
 */
export function elementFor<T>(elements: ReadonlyArray<T | undefined>, index: number, fraction: number): { index: number; el: T; fraction: number } | undefined {
	for (let i = index; i >= 0; i--) {
		const el = elements[i];
		if (el) return { index: i, el, fraction: i === index ? fraction : 0 };
	}
	return undefined;
}

export interface ScrollSyncOptions {
	view: EditorView;
	/** The scrolling element of the preview. */
	preview: HTMLElement;
	/** Current block start lines and their first elements (read on every scroll, they change with the text). */
	blocks: () => { lines: readonly number[]; elements: ReadonlyArray<Element | undefined> };
	/** Checked on every scroll: while false the panes scroll independently. Default: always on. */
	enabled?: () => boolean;
}

/**
 * Keeps the two panes at the same place. Whichever pane the user scrolls drives the other; the follower's own scroll
 * event is ignored once, so they do not chase each other. Returns the function that stops it.
 */
export function syncScroll({ view, preview, blocks, enabled = () => true }: ScrollSyncOptions): () => void {
	const scroller = view.scrollDOM;
	let driver: 'editor' | 'preview' | undefined;
	let release: ReturnType<typeof setTimeout> | undefined;
	const lock = (who: 'editor' | 'preview'): boolean => {
		if (!enabled()) return false;
		if (driver && driver !== who) return false; // this scroll is the echo of the other pane
		driver = who;
		clearTimeout(release);
		release = setTimeout(() => (driver = undefined), 120);
		return true;
	};

	// Top edge of an element relative to the preview's scrollable content.
	const top = (el: Element) => el.getBoundingClientRect().top - preview.getBoundingClientRect().top + preview.scrollTop;

	const fromEditor = () => {
		if (!lock('editor')) return;
		const { lines, elements } = blocks();
		const total = view.state.doc.lines;
		const block = view.lineBlockAtHeight(scroller.scrollTop);
		const at = view.state.doc.lineAt(block.from).number - 1;
		const hit = lineToBlock(lines, at, total);
		const found = hit && elementFor(elements, hit.index, hit.fraction);
		if (!found) return;
		const { el } = found;
		const next = elements.slice(found.index + 1).find(Boolean);
		const start = top(el);
		const end = next ? top(next) : start + (el as HTMLElement).offsetHeight;
		preview.scrollTop = start + (end - start) * found.fraction;
	};

	const fromPreview = () => {
		if (!lock('preview')) return;
		const { lines, elements } = blocks();
		const y = preview.scrollTop;
		let index = -1;
		for (let i = 0; i < elements.length; i++) {
			const el = elements[i];
			if (el && top(el) <= y + 1) index = i;
		}
		const el = elements[index];
		if (index < 0 || !el) {
			scroller.scrollTop = 0;
			return;
		}
		const next = elements.slice(index + 1).find(Boolean);
		const start = top(el);
		const end = next ? top(next) : start + (el as HTMLElement).offsetHeight;
		const fraction = end > start ? Math.min(1, Math.max(0, (y - start) / (end - start))) : 0;
		const line = blockToLine(lines, index, fraction, view.state.doc.lines);
		const whole = Math.min(view.state.doc.lines, Math.floor(line) + 1);
		const lineBlock = view.lineBlockAt(view.state.doc.line(whole).from);
		scroller.scrollTop = lineBlock.top + lineBlock.height * (line - Math.floor(line));
	};

	scroller.addEventListener('scroll', fromEditor, { passive: true });
	preview.addEventListener('scroll', fromPreview, { passive: true });
	return () => {
		clearTimeout(release);
		scroller.removeEventListener('scroll', fromEditor);
		preview.removeEventListener('scroll', fromPreview);
	};
}
