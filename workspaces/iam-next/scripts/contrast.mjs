// Checks WCAG contrast for the colour pairs of the theme in @std-ui/components (src/styles/tokens.css in std-ui) and src/ui/app-tokens.css. Keep the values below in step with them. Run: node scripts/contrast.mjs
const lum = (hex) => {
	const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};

const themes = {
	light: { primary: '#3949ab', onPrimary: '#ffffff', accent: '#00695c', onAccent: '#ffffff', surface: '#f7f8fc', surface2: '#ffffff', text: '#1a1c25', muted: '#575c70', outline: '#767b90', error: '#b3261e', onError: '#ffffff', warning: '#8a5300', syntaxCode: '#9c3d00', syntaxQuote: '#2e6b2e', focus: '#3949ab', snack: '#e3e6f7', onSnack: '#1a1c25', snackAction: '#00695c' },
	dark: { primary: '#aab4f5', onPrimary: '#10196b', accent: '#4db6ac', onAccent: '#00201c', surface: '#12141d', surface2: '#1c1f2b', text: '#e7e9f3', muted: '#a4a9bf', outline: '#7a8097', error: '#f2b8b5', onError: '#601410', warning: '#ffb74d', syntaxCode: '#ffb77c', syntaxQuote: '#9ad59a', focus: '#aab4f5', snack: '#2c3042', onSnack: '#e7e9f3', snackAction: '#80cbc4' },
};

// [foreground, background, minimum ratio, what]
const pairs = (t) => [
	['text', 'surface', 4.5, 'body text on page'],
	['text', 'surface2', 4.5, 'body text on card'],
	['muted', 'surface', 4.5, 'muted text on page'],
	['muted', 'surface2', 4.5, 'muted text on card'],
	['primary', 'surface', 4.5, 'primary text/link on page'],
	['primary', 'surface2', 4.5, 'primary text on card'],
	['onPrimary', 'primary', 4.5, 'primary button label'],
	['accent', 'surface2', 4.5, 'accent text on card'],
	['onAccent', 'accent', 4.5, 'accent button label'],
	['onError', 'error', 4.5, 'danger button label'],
	['error', 'surface2', 4.5, 'error text on card'],
	['outline', 'surface2', 3, 'input border (UI component)'],
	['syntaxCode', 'surface2', 4.5, 'editor code colour'],
	['syntaxQuote', 'surface2', 4.5, 'editor quote colour'],
	['focus', 'surface', 3, 'focus ring'],
	['warning', 'surface2', 3, 'warning callout edge'],
	['onSnack', 'snack', 4.5, 'snackbar text'],
	['snackAction', 'snack', 4.5, 'snackbar action'],
];

let bad = 0;
for (const [name, t] of Object.entries(themes)) {
	console.log(`\n${name}`);
	for (const [fg, bg, min, what] of pairs(t)) {
		const r = ratio(t[fg], t[bg]);
		const ok = r >= min;
		if (!ok) bad++;
		console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)} (>= ${min})  ${what}  ${t[fg]} on ${t[bg]}`);
	}
}
process.exit(bad ? 1 : 0);
