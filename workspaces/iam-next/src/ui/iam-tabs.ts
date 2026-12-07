// `<iam-tabs>`: a WAI-ARIA tablist (roving tabindex, arrow keys, Home/End). A plain custom element, no framework.
// It only draws the tabs; the page shows the panel for `selected` (give each panel `role="tabpanel"`, and
// `aria-labelledby` = `${id}-tab-${tab.id}` when you need it).
//
//   const tabs = document.createElement('iam-tabs');
//   tabs.tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
//   tabs.addEventListener('iam-tab-change', (e) => show(e.detail));   // detail = the tab id
export interface TabDef {
	id: string;
	label: string;
}

export class IamTabs extends HTMLElement {
	#tabs: readonly TabDef[] = [];
	#selected = '';

	get tabs(): readonly TabDef[] {
		return this.#tabs;
	}
	set tabs(value: readonly TabDef[]) {
		this.#tabs = value;
		if (!value.some((t) => t.id === this.#selected)) this.#selected = value[0]?.id ?? '';
		this.#render();
	}

	/** The id of the selected tab (also the `selected` attribute). */
	get selected(): string {
		return this.#selected;
	}
	set selected(id: string) {
		if (id === this.#selected || !this.#tabs.some((t) => t.id === id)) return;
		this.#selected = id;
		this.#render();
	}

	static get observedAttributes(): string[] {
		return ['selected'];
	}
	attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
		if (value) this.selected = value;
	}

	connectedCallback(): void {
		this.setAttribute('role', 'tablist');
		this.addEventListener('keydown', this.#onKey);
		this.addEventListener('click', this.#onClick);
		this.#render();
	}
	disconnectedCallback(): void {
		this.removeEventListener('keydown', this.#onKey);
		this.removeEventListener('click', this.#onClick);
	}

	#render(): void {
		if (!this.isConnected) return;
		const buttons = this.#tabs.map((tab) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.setAttribute('role', 'tab');
			b.id = `${this.id || 'iam-tabs'}-tab-${tab.id}`;
			b.dataset.id = tab.id;
			b.textContent = tab.label;
			const on = tab.id === this.#selected;
			b.setAttribute('aria-selected', String(on));
			b.tabIndex = on ? 0 : -1;
			return b;
		});
		this.replaceChildren(...buttons);
	}

	#select(id: string, focus: boolean): void {
		const changed = id !== this.#selected;
		this.selected = id;
		if (focus) this.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus();
		if (changed) this.dispatchEvent(new CustomEvent('iam-tab-change', { detail: id, bubbles: true }));
	}

	readonly #onClick = (e: Event): void => {
		const id = (e.target as HTMLElement).closest<HTMLElement>('[role="tab"]')?.dataset.id;
		if (id) this.#select(id, false);
	};

	readonly #onKey = (e: KeyboardEvent): void => {
		const ids = this.#tabs.map((t) => t.id);
		const i = ids.indexOf(this.#selected);
		let next = -1;
		if (e.key === 'ArrowRight') next = (i + 1) % ids.length;
		else if (e.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = ids.length - 1;
		if (next < 0 || !ids.length) return;
		e.preventDefault();
		this.#select(ids[next]!, true);
	};
}

if (!customElements.get('iam-tabs')) customElements.define('iam-tabs', IamTabs);
