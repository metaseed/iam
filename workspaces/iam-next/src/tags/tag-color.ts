// The color of a tag (a GitHub label color: 6 hex digits, no #).

/** `#rrggbb` for a label color (GitHub gives it without the `#`); anything else is not used as a color. */
export function labelColor(color: string | undefined): string | undefined {
	return color && /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : undefined;
}

export const isColor = (color: string): boolean => /^[0-9a-f]{6}$/i.test(color);
export const randomColor = (random = Math.random): string => Math.floor(random() * 0xffffff).toString(16).padStart(6, '0');
