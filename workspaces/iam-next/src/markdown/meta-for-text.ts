// Meta for edited text: title, summary, picture and head-meta fields come from the text, the rest stays.
import { getFirstPicture, getSummary, getTitle } from '../cache/doc-meta.ts';
import type { DocMeta } from '../cache/model.ts';
import { splitHeadMeta } from './render.ts';

export function metaForText(old: DocMeta, text: string): DocMeta {
	const head = splitHeadMeta(text).meta;
	return {
		...old,
		title: getTitle(text) || old.title,
		summary: getSummary(text),
		imageData: getFirstPicture(text),
		version: head.version ?? old.version,
		subPage: head.subPage ?? old.subPage,
		enable: head.enable ?? old.enable,
	};
}
