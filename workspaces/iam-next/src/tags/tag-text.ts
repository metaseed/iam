// Adds or removes a tag in the `tag:` list of the head meta in a doc's text, keeping the rest of the text as it is.
import { splitHeadMeta } from '../markdown/render.ts';

/** A tag name as one item of a flow list: quoted when it holds a character that would end or confuse the item. */
const item = (name: string): string => (/[,\[\]{}:#'"&*!|>%@`]|^\s|\s$|^[-?]/.test(name) ? JSON.stringify(name) : name);

function setTags(text: string, tags: readonly string[]): string {
	const list = `tag: [${tags.map(item).join(', ')}]`;
	const nl = text.includes('\r\n') ? '\r\n' : '\n';
	const block = /^((?:[ \t]*\r?\n)*[^\n]*\r?\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!block) {
		// no head meta: put one after the first line (the title)
		const firstEnd = text.indexOf('\n');
		const head = firstEnd < 0 ? text + nl : text.slice(0, firstEnd + 1);
		return `${head}---${nl}${list}${nl}---${nl}${firstEnd < 0 ? '' : text.slice(firstEnd + 1)}`;
	}
	const yaml = block[2]!;
	const key = /^tag:[^\n]*(?:\n[ \t]*-[ \t][^\n]*)*/m;
	const next = key.test(yaml) ? yaml.replace(key, list) : `${yaml}${nl}${list}`;
	const start = block.index + (block[0].length - block[0].replace(/^[\s\S]*?---[ \t]*\r?\n/, '').length);
	return text.slice(0, start) + next + text.slice(start + yaml.length);
}

export function addTagToText(text: string, name: string): string {
	const existing = splitHeadMeta(text).meta.tag ?? [];
	return existing.includes(name) ? text : setTags(text, [...existing, name]);
}

export function removeTagFromText(text: string, name: string): string {
	const existing = splitHeadMeta(text).meta.tag;
	return existing?.includes(name) ? setTags(text, existing.filter((n) => n !== name)) : text;
}
