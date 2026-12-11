// `<iam-splitter>`: two panes with a draggable divider (WAI-ARIA window splitter). Light DOM: mark the first pane
// `slot="start"`, the other child is the second pane; the divider is rendered between them. Children with
// `slot="divider"` sit on the divider (e.g. `<iam-splitter-scroll-sync>`), shown while it is hovered or focused.
//
//   <iam-splitter position="40" vertical>   <!-- position: % of the first pane; `vertical` stacks the panes -->
//     <div slot="start">first</div><div>second</div>
//   </iam-splitter>
//
// `position` is the first pane's share in percent (default 50). It changes on drag and with the arrow keys
// (Home/End jump to the limits); `iam-splitter-change` fires with the new value as `detail`.
import { attribute, css, slot, slotted, state, t, tag, UIElement } from '@std-ui/core';

const MIN = 10;
const MAX = 90;
const STEP = 2;

@tag('iam-splitter')
@slotted()
export class IamSplitter extends UIElement {
	// Light DOM: std-ui scopes this sheet to `iam-splitter` with `@scope`, so `:host` is the splitter and the divider
	// (rendered between the panes) is matched like any child.
	static override styles = css`
		:host { display: grid; grid-template-columns: var(--iam-splitter-pos, 50%) auto minmax(0, 1fr); min-height: 0; }
		:host([vertical]) { grid-template-columns: none; grid-template-rows: var(--iam-splitter-pos, 50%) auto minmax(0, 1fr); }
		:host > :not(.iam-splitter-divider) { min-width: 0; min-height: 0; overflow: auto; }
		.iam-splitter-divider {
			position: relative;
			width: 0.5rem;
			cursor: col-resize;
			touch-action: none;
			background: var(--iam-divider);
			background-clip: content-box;
			padding-inline: 0.1875rem;
		}
		:host([vertical]) > .iam-splitter-divider { width: auto; height: 0.5rem; padding: 0.1875rem 0; cursor: row-resize; }
		.iam-splitter-divider:hover, .iam-splitter-divider:focus-visible { background-color: var(--iam-primary); }
		/* grip: three dots centred on the divider hint that it can be dragged */
		.iam-splitter-divider::after {
			content: '';
			position: absolute;
			inset: 50% auto auto 50%;
			translate: -50% -50%;
			width: 0.25rem;
			height: 1.5rem;
			color: color-mix(in srgb, currentColor 55%, var(--iam-divider));
			background: radial-gradient(circle, currentColor 1.5px, transparent 2px) center / 100% 0.5rem repeat-y;
		}
		:host([vertical]) > .iam-splitter-divider::after {
			width: 1.5rem;
			height: 0.25rem;
			background: radial-gradient(circle, currentColor 1.5px, transparent 2px) center / 0.5rem 100% repeat-x;
		}
		.iam-splitter-divider:hover::after, .iam-splitter-divider:focus-visible::after { color: #fff; }
		/* divider content (\`slot="divider"\`): above the grip, hidden until the divider is hovered or focused */
		.iam-splitter-divider > * {
			position: absolute;
			inset: calc(50% - 3.75rem) auto auto 50%;
			translate: -50% 0;
			z-index: 1;
			opacity: 0;
			transition: opacity 0.15s;
		}
		.iam-splitter-divider:hover > *, .iam-splitter-divider:focus-within > * { opacity: 1; }
		:host([vertical]) > .iam-splitter-divider > * { inset: 50% auto auto calc(50% - 3.75rem); translate: 0 -50%; }
	`;

	@attribute({ name: 'position', type: Number }) readonly positionAttr = state(50);
	@attribute({ name: 'vertical', type: Boolean }) readonly verticalAttr = state(false);
	readonly #position = state(50);

	get position(): number {
		return this.#position.get();
	}
	set position(value: number) {
		const v = Math.min(MAX, Math.max(MIN, Number.isFinite(value) ? value : 50));
		this.#position.set(v);
		this.style.setProperty('--iam-splitter-pos', `${v}%`);
	}

	get vertical(): boolean {
		return this.verticalAttr.get();
	}

	protected override connect(): void {
		if (this.hasAttribute('position')) this.effect(() => { this.position = this.positionAttr.get(); });
		this.position = this.#position.get(); // sync the custom property
	}

	protected override template() {
		return () => t`${slot('start')}<div
			class="iam-splitter-divider"
			role="separator"
			tabindex="0"
			aria-orientation=${this.vertical ? 'horizontal' : 'vertical'}
			aria-valuemin=${String(MIN)}
			aria-valuemax=${String(MAX)}
			aria-valuenow=${String(Math.round(this.#position.get()))}
			@pointerdown=${(e: PointerEvent) => this.#onDown(e)}
			@pointermove=${(e: PointerEvent) => this.#onMove(e)}
			@pointerup=${(e: PointerEvent) => this.#onUp(e)}
			@pointercancel=${(e: PointerEvent) => this.#onUp(e)}
			@keydown=${(e: KeyboardEvent) => this.#onKey(e)}
		>${slot('divider')}</div>${slot()}`;
	}

	#set(value: number): void {
		const before = this.position;
		this.position = value;
		if (this.position !== before) this.dispatchEvent(new CustomEvent('iam-splitter-change', { detail: this.position }));
	}

	/** The pointer that is dragging the divider (it is captured, so its moves reach the divider). */
	#dragging?: number;

	#onDown(e: PointerEvent): void {
		if (e.target !== e.currentTarget) return; // divider content (e.g. a button on it), not the divider
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		this.#dragging = e.pointerId;
	}

	#onMove(e: PointerEvent): void {
		if (this.#dragging !== e.pointerId) return;
		const r = this.getBoundingClientRect();
		const size = this.vertical ? r.height : r.width;
		if (!size) return;
		this.#set(((this.vertical ? e.clientY - r.top : e.clientX - r.left) / size) * 100);
	}

	#onUp(e: PointerEvent): void {
		if (this.#dragging === e.pointerId) this.#dragging = undefined;
	}

	#onKey(e: KeyboardEvent): void {
		if (e.target !== e.currentTarget) return;
		const [dec, inc] = this.vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
		if (e.key === dec) this.#set(this.position - STEP);
		else if (e.key === inc) this.#set(this.position + STEP);
		else if (e.key === 'Home') this.#set(MIN);
		else if (e.key === 'End') this.#set(MAX);
		else return;
		e.preventDefault();
	}
}
