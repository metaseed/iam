// `<iam-split>`: two panes with a draggable divider (WAI-ARIA window splitter). A plain custom element: put exactly
// two children in it; the divider is inserted between them.
//
//   <iam-split position="40" vertical>   <!-- position: % of the first pane; `vertical` stacks the panes -->
//     <div>first</div><div>second</div>
//   </iam-split>
//
// `position` is the first pane's share in percent (default 50). It changes on drag and with the arrow keys
// (Home/End jump to the limits); `iam-split-change` fires with the new value as `detail`.
const MIN = 10;
const MAX = 90;
const STEP = 2;

export class IamSplit extends HTMLElement {
	#position = 50;
	#divider?: HTMLElement;

	static get observedAttributes(): string[] {
		return ['position'];
	}
	attributeChangedCallback(_n: string, _o: string | null, value: string | null): void {
		if (value !== null) this.position = Number(value);
	}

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

	connectedCallback(): void {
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

	disconnectedCallback(): void {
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

if (!customElements.get('iam-split')) customElements.define('iam-split', IamSplit);
