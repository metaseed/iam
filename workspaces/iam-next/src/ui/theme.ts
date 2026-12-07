// Light/dark theme. The tokens (`ui/tokens.css`) switch on `data-theme` on <html>. The choice is persisted; "system" follows
// the OS setting. Call `initTheme()` once at startup.
import { computed, effect, state } from '@std-ui/core';
import { isDark } from './media.ts';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'iam.theme';

const stored = (): ThemeChoice => {
	const v = localStorage.getItem(KEY);
	return v === 'light' || v === 'dark' ? v : 'system';
};

export const themeChoice = state<ThemeChoice>('system');

/** The theme actually applied. */
export const theme = computed<'light' | 'dark'>(() =>
	themeChoice.get() === 'system' ? (isDark().get() ? 'dark' : 'light') : (themeChoice.get() as 'light' | 'dark'),
);

export function setTheme(choice: ThemeChoice): void {
	themeChoice.set(choice);
	if (choice === 'system') localStorage.removeItem(KEY);
	else localStorage.setItem(KEY, choice);
}

export function initTheme(root: HTMLElement = document.documentElement): () => void {
	themeChoice.set(stored());
	return effect(() => {
		root.dataset.theme = theme.get();
	}) as () => void;
}
