// Adds a sub page id to the `subPage:` list of the head meta in a doc's text, keeping the rest of the text as it is.
import { splitHeadMeta } from './render.ts';

export function addSubPageToText(text: string, id: number): string {
	const existing = splitHeadMeta(text).meta.subPage ?? [];
	if (existing.includes(id)) return text;
	return setSubPagesInText(text, [...existing, id]);
}

/** Makes the `subPage:` list of the head meta exactly `ids`, in that order (the text itself is the truth, whatever the list was). */
export function setSubPagesInText(text: string, ids: readonly number[]): string {
	const existing = splitHeadMeta(text).meta.subPage ?? [];
	if (existing.length === ids.length && existing.every((n, i) => n === ids[i])) return text;
	const list = `subPage: [${ids.join(', ')}]`;
	const nl = text.includes('\r\n') ? '\r\n' : '\n';
	const block = /^((?:[ \t]*\r?\n)*[^\n]*\r?\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!block) {
		// no head meta: put one after the first line (the title)
		const firstEnd = text.indexOf('\n');
		const head = firstEnd < 0 ? text + nl : text.slice(0, firstEnd + 1);
		return `${head}---${nl}${list}${nl}---${nl}${firstEnd < 0 ? '' : text.slice(firstEnd + 1)}`;
	}
	const yaml = block[2]!;
	const key = /^subPage:[^\n]*(?:\n[ \t]*-[ \t][^\n]*)*/m;
	const next = key.test(yaml) ? yaml.replace(key, list) : `${yaml}${nl}${list}`;
	const start = block.index + (block[0].length - block[0].replace(/^[\s\S]*?---[ \t]*\r?\n/, '').length) ;
	return text.slice(0, start) + next + text.slice(start + yaml.length);
}

/** Removes a sub page id from the subPage: list; the list stays (maybe empty) so the text keeps its shape. */
export function removeSubPageFromText(text: string, id: number): string {
	const existing = splitHeadMeta(text).meta.subPage;
	if (!existing?.includes(id)) return text;
	const list = `subPage: [${existing.filter((n) => n !== id).join(', ')}]`;
	return text.replace(/^subPage:[^\n]*(?:\n[ \t]*-[ \t][^\n]*)*/m, list);
}
