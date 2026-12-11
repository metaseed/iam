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
import { event, ListenOn } from '@std-ui/ext';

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
		/* link toggle (\`linkable\`): hidden until the divider is hovered or focused */
		.iam-split-link {
			position: absolute;
			inset: calc(50% - 3.75rem) auto auto 50%;
			translate: -50% 0;
			z-index: 1;
			display: grid;
			place-items: center;
			width: 1.5rem;
			height: 1.5rem;
			padding: 0;
			border: 1px solid var(--iam-divider);
			border-radius: 50%;
			background: var(--iam-surface-2);
			color: var(--iam-on-surface-muted);
			cursor: pointer;
			opacity: 0;
			transition: opacity 0.15s;
		}
		.iam-split-link svg { width: 0.9rem; height: 0.9rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
		.iam-split-link .slash { display: none; }
		.iam-split-link[aria-pressed='false'] .slash { display: inline; }
		.iam-split-link[aria-pressed='true'] { color: var(--iam-primary); }
		.iam-split-divider:hover > .iam-split-link, .iam-split-divider:focus-within > .iam-split-link, .iam-split-link:focus-visible { opacity: 1; }
		:host([vertical]) > .iam-split-divider > .iam-split-link { inset: 50% auto auto calc(50% - 3.75rem); translate: 0 -50%; }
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
		if (this.hasAttribute('linkable')) divider.append(this.#linkButton());
		const first = this.firstElementChild;
		first ? first.after(divider) : this.append(divider);
		this.position = this.#position; // sync the custom property and aria-valuenow
	}

	protected override disconnect(): void {
		this.#divider?.remove();
		this.#divider = undefined;
	}

	/** Whether the panes' scrolling is linked (only meaningful with `linkable`); off by default. */
	get linked(): boolean {
		return this.#linked;
	}
	set linked(value: boolean) {
		this.#linked = value;
		this.#paintLink?.();
	}
	#linked = false;
	#paintLink?: () => void;

	/** The toggle on the divider; it fires `iam-split-link` with the new `linked` value as `detail`. */
	#linkButton(): HTMLButtonElement {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'iam-split-link';
		b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/><line class="slash" x1="3" y1="3" x2="21" y2="21"/></svg>';
		this.#paintLink = (): void => {
			b.setAttribute('aria-pressed', String(this.#linked));
			b.title = b.ariaLabel = this.#linked ? 'Scrolling is linked: click to unlink' : 'Scrolling is not linked: click to link';
		};
		this.#paintLink();
		return b;
	}

	/** The link toggle was pressed (the host listens, the toggle is created in code). */
	@event(ListenOn.host, 'click')
	onClick(e: Event): void {
		if (!(e.target as Element).closest('.iam-split-link')) return;
		this.linked = !this.#linked;
		this.dispatchEvent(new CustomEvent('iam-split-link', { detail: this.linked }));
	}

	/** True when the event comes from the divider itself, not from the link toggle on it. */
	#onDivider(e: Event): boolean {
		const target = e.target as Element;
		return !!this.#divider && this.#divider.contains(target) && !target.closest('.iam-split-link');
	}

	#set(value: number): void {
		const before = this.#position;
		this.position = value;
		if (this.#position !== before) this.dispatchEvent(new CustomEvent('iam-split-change', { detail: this.#position }));
	}

	/** The pointer that is dragging the divider (it is captured, so its moves reach the host). */
	#dragging?: number;

	@event(ListenOn.host, 'pointerdown')
	onDown(e: PointerEvent): void {
		if (!this.#divider || !this.#onDivider(e)) return;
		e.preventDefault();
		this.#divider.setPointerCapture(e.pointerId);
		this.#dragging = e.pointerId;
	}

	@event(ListenOn.host, 'pointermove')
	onMove(e: PointerEvent): void {
		if (this.#dragging !== e.pointerId) return;
		const r = this.getBoundingClientRect();
		const size = this.vertical ? r.height : r.width;
		if (!size) return;
		this.#set(((this.vertical ? e.clientY - r.top : e.clientX - r.left) / size) * 100);
	}

	@event(ListenOn.host, 'pointerup')
	onUp(e: PointerEvent): void {
		if (this.#dragging === e.pointerId) this.#dragging = undefined;
	}

	@event(ListenOn.host, 'pointercancel')
	onCancel(e: PointerEvent): void {
		this.onUp(e);
	}

	@event(ListenOn.host, 'keydown')
	onKey(e: KeyboardEvent): void {
		if (!this.#onDivider(e)) return;
		const [dec, inc] = this.vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
		if (e.key === dec) this.#set(this.#position - STEP);
		else if (e.key === inc) this.#set(this.#position + STEP);
		else if (e.key === 'Home') this.#set(MIN);
		else if (e.key === 'End') this.#set(MAX);
		else return;
		e.preventDefault();
	}
}