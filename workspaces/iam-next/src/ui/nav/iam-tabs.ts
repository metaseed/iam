// `<iam-tabs>`: a WAI-ARIA tablist (roving tabindex, arrow keys, Home/End). Light DOM, styled by `ui/base.css`.
// It only draws the tabs; the page shows the panel for `selected` (give each panel `role="tabpanel"`, and
// `aria-labelledby` = `${id}-tab-${tab.id}` when you need it).
//
//   <iam-tabs id="lab-tabs" .tabs=${TABS} @iam-tab-change=${(e: CustomEvent<string>) => show(e.detail)}></iam-tabs>
//
// `tabs` and `selected` are signals (`selected` is also the `selected` attribute). A `selected` that is not one of the
// tabs counts as the first tab. `iam-tab-change` (detail = the tab id) is sent when the user picks another tab.
import { attribute, map, state, t, tag, UIElement } from '@std-ui/core';
import { event, ListenOn, store } from '@std-ui/ext';

export interface TabDef {
	id: string;
	label: string;
}

@tag('iam-tabs')
export class IamTabs extends UIElement {
	/** A raw list (items are plain objects) that reports its edits, so map only redraws the tabs that changed. */
	readonly tabs = store<TabDef[]>([], { depth: 0, structure: true, key: (tab) => tab.id });
	@attribute() readonly selected = state('');

	/** The selected tab: `selected` when it is one of the tabs, else the first. */
	#current(): string {
		const tabs = this.tabs.get({ structure: true });
		return tabs.some((tab) => tab.id === this.selected.get()) ? this.selected.get() : (tabs[0]?.id ?? '');
	}

	protected override connect(): void {
		this.setAttribute('role', 'tablist');
	}

	#select(id: string, focus: boolean): void {
		const changed = id !== this.#current();
		this.selected.set(id);
		if (focus) void this.updateComplete.then(() => this.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus());
		if (changed) this.dispatchEvent(new CustomEvent('iam-tab-change', { detail: id, bubbles: true }));
	}

	@event(ListenOn.host, 'click')
	onClick(e: Event): void {
		const id = (e.target as HTMLElement).closest<HTMLElement>('[role="tab"]')?.dataset.id;
		if (id) this.#select(id, false);
	}

	@event(ListenOn.host, 'keydown')
	onKey(e: KeyboardEvent): void {
		const ids = this.tabs.get({ structure: true }).map((tab) => tab.id);
		if (!ids.length) return;
		const i = ids.indexOf(this.#current());
		let next = -1;
		if (e.key === 'ArrowRight') next = (i + 1) % ids.length;
		else if (e.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = ids.length - 1;
		if (next < 0) return;
		e.preventDefault();
		this.#select(ids[next]!, true);
	}

	protected override template() {
		// The row function reads `selected`, so a selection change re-renders the list only, not the host.
		return () =>
			t`${map(this.tabs, (tab) => {
				const on = tab.id === this.#current();
				return t`<button
					type="button"
					role="tab"
					id=${`${this.id || 'iam-tabs'}-tab-${tab.id}`}
					data-id=${tab.id}
					aria-selected=${String(on)}
					tabindex=${on ? '0' : '-1'}
				>${tab.label}</button>`;
			})}`;
	}
}
