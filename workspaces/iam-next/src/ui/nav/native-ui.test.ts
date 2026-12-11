import { describe, expect, it } from 'vitest';
import './iam-tabs.ts';
import { treeKeys, visibleRows } from './tree.ts';
import type { IamTabs } from './iam-tabs.ts';

const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('<iam-tabs>', () => {
	async function make(): Promise<IamTabs> {
		const tabs = document.createElement('iam-tabs') as IamTabs;
		document.body.append(tabs);
		tabs.tabs.set([
			{ id: 'a', label: 'A' },
			{ id: 'b', label: 'B' },
			{ id: 'c', label: 'C' },
		]);
		await tabs.updateComplete;
		return tabs;
	}

	it('renders a tablist with the first tab selected and a roving tabindex', async () => {
		const tabs = await make();
		expect(tabs.getAttribute('role')).toBe('tablist');
		const buttons = [...tabs.querySelectorAll<HTMLElement>('[role=tab]')];
		expect(buttons.map((b) => b.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
		expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
		tabs.remove();
	});

	it('selects on click and on arrow keys (wrapping), and reports changes', async () => {
		const tabs = await make();
		const seen: string[] = [];
		tabs.addEventListener('iam-tab-change', (e) => seen.push((e as CustomEvent<string>).detail));
		tabs.querySelector<HTMLElement>('[data-id=b]')!.click();
		expect(tabs.selected.get()).toBe('b');
		key(tabs, 'ArrowRight');
		key(tabs, 'ArrowRight'); // c, then wraps to a
		expect(tabs.selected.get()).toBe('a');
		key(tabs, 'End');
		expect(tabs.selected.get()).toBe('c');
		key(tabs, 'Home');
		expect(seen).toEqual(['b', 'c', 'a', 'c', 'a']);
		tabs.remove();
	});
});

describe('<iam-tabs> rendering', () => {
	it('moves aria-selected and the roving tabindex when the selection changes', async () => {
		const tabs = document.createElement('iam-tabs') as IamTabs;
		document.body.append(tabs);
		tabs.tabs.set([
			{ id: 'a', label: 'A' },
			{ id: 'b', label: 'B' },
		]);
		await tabs.updateComplete;
		tabs.querySelector<HTMLElement>('[data-id=b]')!.click();
		await tabs.updateComplete;
		const buttons = [...tabs.querySelectorAll<HTMLElement>('[role=tab]')];
		expect(buttons.map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true']);
		expect(buttons.map((b) => b.tabIndex)).toEqual([-1, 0]);
		tabs.remove();
	});
});

describe('<iam-tabs> list edits', () => {
	it('redraws when the tabs are replaced or one is pushed', async () => {
		const tabs = document.createElement('iam-tabs') as IamTabs;
		document.body.append(tabs);
		tabs.tabs.set([{ id: 'a', label: 'A' }]);
		await tabs.updateComplete;
		tabs.tabs.push({ id: 'b', label: 'B' });
		await tabs.updateComplete;
		expect([...tabs.querySelectorAll('[role=tab]')].map((b) => b.textContent)).toEqual(['A', 'B']);
		tabs.tabs.set([{ id: 'c', label: 'C' }]);
		await tabs.updateComplete;
		const buttons = [...tabs.querySelectorAll<HTMLElement>('[role=tab]')];
		expect(buttons.map((b) => b.textContent)).toEqual(['C']);
		expect(buttons[0]!.getAttribute('aria-selected')).toBe('true'); // the selection fell back to the first tab
		tabs.remove();
	});
});

describe('<iam-tabs> keys', () => {
	it('keeps the button (and its focus) of a tab that stays when the list is replaced', async () => {
		const tabs = document.createElement('iam-tabs') as IamTabs;
		document.body.append(tabs);
		tabs.tabs.set([
			{ id: 'a', label: 'A' },
			{ id: 'b', label: 'B' },
		]);
		await tabs.updateComplete;
		const b = tabs.querySelector<HTMLElement>('[data-id=b]')!;
		b.focus();
		tabs.tabs.set([
			{ id: 'x', label: 'X' },
			{ id: 'b', label: 'B2' },
		]);
		await tabs.updateComplete;
		const after = tabs.querySelector<HTMLElement>('[data-id=b]')!;
		expect(after).toBe(b);
		expect(after.textContent).toBe('B2');
		expect(document.activeElement).toBe(b);
		tabs.remove();
	});
});

describe('treeKeys', () => {
	function make() {
		const root = document.createElement('ul');
		root.innerHTML = `
			<li><details open><summary id="a">A</summary><ul>
				<li><a role="treeitem" id="a1" href="#1">A1</a></li>
				<li><details><summary id="b">B</summary><ul><li><a role="treeitem" id="b1" href="#2">B1</a></li></ul></details></li>
			</ul></details></li>
			<li><a role="treeitem" id="c" href="#3">C</a></li>`;
		document.body.append(root);
		const off = treeKeys(root);
		const focus = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
		return { root, off, focus };
	}

	it('lists only rows that are reachable', () => {
		const { root } = make();
		expect(visibleRows(root).map((r) => r.id)).toEqual(['a', 'a1', 'b', 'c']);
		root.remove();
	});

	it('moves with Down/Up, opens with Right and closes with Left', () => {
		const { root, focus } = make();
		focus('a').focus();
		key(focus('a'), 'ArrowDown');
		expect(document.activeElement?.id).toBe('a1');
		key(focus('a1'), 'ArrowDown');
		expect(document.activeElement?.id).toBe('b');
		key(focus('b'), 'ArrowRight'); // opens B
		expect((focus('b').parentElement as HTMLDetailsElement).open).toBe(true);
		key(focus('b'), 'ArrowRight'); // already open: into the first child
		expect(document.activeElement?.id).toBe('b1');
		key(focus('b1'), 'ArrowLeft'); // leaf: to its parent row
		expect(document.activeElement?.id).toBe('b');
		key(focus('b'), 'ArrowLeft'); // open node: closes
		expect((focus('b').parentElement as HTMLDetailsElement).open).toBe(false);
		key(focus('b'), 'End');
		expect(document.activeElement?.id).toBe('c');
		root.remove();
	});
});
