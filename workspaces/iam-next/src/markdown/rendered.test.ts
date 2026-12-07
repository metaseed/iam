import { effect } from '@std-ui/core';
import { describe, expect, it, vi } from 'vitest';
import { store } from '@std-ui/ext';
import { renderedDoc } from './rendered.ts';
import { renderMarkdown } from './render.ts';

const tick = () => new Promise((r) => setTimeout(r));
const doc = (id: number, content: string) => ({ id, content });

describe('renderedDoc', () => {
	it('renders again only when this doc text changed, not for other changes in the store', async () => {
		const contents = store<Array<{ id: number; content: string }>>([], { depth: 1, key: (d) => d.id });
		contents.upsert(doc(1, '# One\n\n## A'));
		const render = vi.fn(renderMarkdown);
		const rendered = renderedDoc(() => contents.getByKey(1)?.content, render);
		const seen: unknown[] = [];
		const stop = effect(() => void seen.push(rendered.get()));
		await tick();
		expect(render).toHaveBeenCalledTimes(1);
		expect(seen).toHaveLength(1);

		contents.upsert(doc(2, 'another doc')); 
		contents.upsert(doc(1, '# One\n\n## A')); // same text again (e.g. a refresh with the same content)
		await tick();
		expect(render).toHaveBeenCalledTimes(1);
		expect(seen).toHaveLength(1); // nobody downstream was notified

		contents.upsert(doc(1, '# One\n\n## B')); // really changed
		await tick();
		expect(render).toHaveBeenCalledTimes(2);
		expect(seen).toHaveLength(2);
		expect(rendered.get()!.html).toContain('id="b"');
		stop();
	});
	it('is undefined while the doc is not loaded', () => {
		const rendered = renderedDoc(() => undefined);
		expect(rendered.get()).toBeUndefined();
	});
});