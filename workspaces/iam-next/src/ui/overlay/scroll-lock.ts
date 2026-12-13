// Keeps the page from scrolling while something modal is open. Counted, so stacked overlays unlock only when the last
// one is gone. `scrollbar-gutter: stable` keeps the page from jumping sideways when its scrollbar disappears.
let locks = 0;
let savedOverflow = '';
let savedGutter = '';

export function lockPageScroll(): void {
	if (locks++ > 0) return;
	const root = document.documentElement;
	savedOverflow = root.style.overflow;
	savedGutter = root.style.scrollbarGutter;
	root.style.scrollbarGutter = 'stable';
	root.style.overflow = 'hidden';
}

export function unlockPageScroll(): void {
	if (locks === 0 || --locks > 0) return;
	const root = document.documentElement;
	root.style.overflow = savedOverflow;
	root.style.scrollbarGutter = savedGutter;
}
