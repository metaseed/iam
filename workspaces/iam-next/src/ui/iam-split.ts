// `<iam-split>`: two panes with a draggable divider (WAI-ARIA window splitter). A plain custom element: put exactly
// two children in it; the divider is inserted between them.
//
//   <iam-split position="40" vertical>   <!-- position: % of the first pane; `vertical` stacks the panes -->
//     <div>first</div><div>second</div>
//   </iam-split>
//
// `position` is the first pane's share in percent (default 50). It changes on drag and with the arrow keys
// (Home/End jump to the limits); `iam-split-change` fires with the new value as `detail`.
import { attribute, css, state, tag, UIElement } from '@std-ui/core';

const MIN = 10;
const MAX = 90;
const STEP = 2;

@tag('iam-split')
export class IamSplit extends UIElement {
	// Light DOM: std-ui scopes this sheet to `iam-split` with `@scope`, so `:host` is the split and the divider
	// (inserted below) is matched like any child.
	static override styles = css`
		:host { display: grid; grid-template-columns: var(--iam-split-pos, 50%) auto minmax(0, 1fr); min-height: 0; }
		:host([vertical]) { grid-template-columns: none; grid-template-rows: var(--iam-split-pos, 50%) auto minmax(0, 1fr); }
		:host > :not(.iam-split-divider) { min-width: 0; min-height: 0; overflow: auto; }
		.iam-split-divider {
			position: relative;
			width: 0.5rem;
			cursor: col-resize;
			touch-action: none;
			background: var(--iam-divider);
			background-clip: content-box;
			padding-inline: 0.1875rem;
		}
		:host([vertical]) > .iam-split-divider { width: auto; height: 0.5rem; padding: 0.1875rem 0; cursor: row-resize; }
		.iam-split-divider:hover, .iam-split-divider:focus-visible { background-color: var(--iam-primary); }
		/* grip: three dots centred on the divider hint that it can be dragged */
		.iam-split-divider::after {
			content: '';
			position: absolute;
			inset: 50% auto auto 50%;
			translate: -50% -50%;
			width: 0.25rem;
			height: 1.5rem;
			color: color-mix(in srgb, currentColor 55%, var(--iam-divider));
			background: radial-gradient(circle, currentColor 1.5px, transparent 2px) center / 100% 0.5rem repeat-y;
		}
		:host([vertical]) > .iam-split-divider::after {
			width: 1.5rem;
			height: 0.25rem;
			background: radial-gradient(circle, currentColor 1.5px, transparent 2px) center / 0.5rem 100% repeat-x;
		}
		.iam-split-divider:hover::after, .iam-split-divider:focus-visible::after { color: #fff; }
	`;

	@attribute({ name: 'position', type: Number }) readonly positionAttr = state(50);
	#position = 50;
	#divider?: HTMLElement;

	get position(): number {
		return this.#position;
	}
	set position(value: number) {
		const v = Math.min(MAX, Math.max(MIN, Number.isFinite(value) ? value : 50));
		if (v === this.#position && this.style.getPropertyValue('--iam-split-pos')) return;
		this.#position = v;
		this.style.setProperty('--iam-split-pos', `${v}%`);
		this.#divider?.setAttribute('aria-valuenow', String(Math.round(v)));
	}

	get vertical(): boolean {
		return this.hasAttribute('vertical');
	}

	protected override connect(): void {
		if (this.hasAttribute('position')) this.effect(() => { this.position = this.positionAttr.get(); });
		const divider = (this.#divider = document.createElement('div'));
		divider.className = 'iam-split-divider';
		divider.setAttribute('role', 'separator');
		divider.tabIndex = 0;
		divider.setAttribute('aria-orientation', this.vertical ? 'horizontal' : 'vertical');
		divider.setAttribute('aria-valuemin', String(MIN));
		divider.setAttribute('aria-valuemax', String(MAX));
		divider.addEventListener('pointerdown', this.#onDown);
		divider.addEventListener('keydown', this.#onKey);
		const first = this.firstElementChild;
		first ? first.after(divider) : this.append(divider);
		this.position = this.#position; // sync the custom property and aria-valuenow
	}

	protected override disconnect(): void {
		this.#divider?.remove();
		this.#divider = undefined;
	}

	#set(value: number): void {
		const before = this.#position;
		this.position = value;
		if (this.#position !== before) this.dispatchEvent(new CustomEvent('iam-split-change', { detail: this.#position }));
	}

	readonly #onDown = (e: PointerEvent): void => {
		e.preventDefault();
		const divider = e.currentTarget as HTMLElement;
		divider.setPointerCapture(e.pointerId);
		const move = (m: PointerEvent): void => {
			const r = this.getBoundingClientRect();
			const size = this.vertical ? r.height : r.width;
			if (!size) return;
			this.#set(((this.vertical ? m.clientY - r.top : m.clientX - r.left) / size) * 100);
		};
		const up = (): void => {
			divider.removeEventListener('pointermove', move);
			divider.removeEventListener('pointerup', up);
			divider.removeEventListener('pointercancel', up);
		};
		divider.addEventListener('pointermove', move);
		divider.addEventListener('pointerup', up);
		divider.addEventListener('pointercancel', up);
	};

	readonly #onKey = (e: KeyboardEvent): void => {
		const [dec, inc] = this.vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
		if (e.key === dec) this.#set(this.#position - STEP);
		else if (e.key === inc) this.#set(this.#position + STEP);
		else if (e.key === 'Home') this.#set(MIN);
		else if (e.key === 'End') this.#set(MAX);
		else return;
		e.preventDefault();
	};
}