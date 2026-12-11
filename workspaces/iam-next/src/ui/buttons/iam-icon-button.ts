// `<iam-icon-button>`: decorates the native `<a>` or `<button>` inside it as a round icon button.
//
//   <iam-icon-button icon="eye" label="View"><a href="/doc?id=5"></a></iam-icon-button>
//   <iam-icon-button icon="save" label="Save"><button type="button" @click=${save}></button></iam-icon-button>
//
// The page keeps the real element (events, `disabled`, `href`, `aria-pressed`, `data-*` and its own css all work as before);
// this only adds the `icon` class (round shape and hover circle from `ui/base.css`), the svg for `icon`, and the
// `aria-label` and `title` for `label` (leave `label` off to set them on the element yourself). Light DOM,
// `display: contents` so it does not take part in the layout. Keep the child empty: the svg is put into it.
// The child is the element std-ui captured when this element connected (`@querySlotted`); it is not moved or replaced.
import { attribute, css, querySlotted, state, tag, UIElement } from '@std-ui/core';
import { svgIcon } from '../icons.ts';
import './iam-icon-button.css';

@tag('iam-icon-button')
export class IamIconButton extends UIElement {
	static override styles = css`:host { display: contents; }`;

	@attribute() readonly icon = state('');
	@attribute() readonly label = state('');
	@querySlotted<HTMLElement>({ selector: '*' }) readonly child!: HTMLElement[];

	protected override template() {
		return () => {
			const icon = this.icon.get();
			const label = this.label.get();
			const el = this.child[0];
			if (!el) return;
			el.classList.add('icon');
			const svg = svgIcon(icon);
			if (el.innerHTML !== svg) el.innerHTML = svg;
			if (label) {
				el.setAttribute('aria-label', label);
				el.setAttribute('title', label);
			}
		};
	}
}
