import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './render.ts';
import { takeAltSize } from './imsize.ts';

const html = (s: string) => renderMarkdown(s).html;
const img = (s: string) => /<img [^>]*>/.exec(html(s))?.[0] ?? '';

describe('takeAltSize', () => {
	it('finds the size at the end, the start and the middle, and removes it', () => {
		expect(takeAltSize('Minion =400x')).toEqual({ size: { width: '400', height: '' }, alt: 'Minion' });
		expect(takeAltSize('=*300 Minion')).toEqual({ size: { width: '', height: '300' }, alt: 'Minion' });
		expect(takeAltSize('=300 Minion')).toEqual({ size: { width: '300', height: '' }, alt: 'Minion' });
		expect(takeAltSize('Minion  =10%*300')).toEqual({ size: { width: '10%', height: '300' }, alt: 'Minion' });
		expect(takeAltSize('a =5x6 b')).toEqual({ size: { width: '5', height: '6' }, alt: 'a b' });
	});
	it('ignores text without a size', () => {
		expect(takeAltSize('a = b')).toEqual({ alt: 'a = b' });
		expect(takeAltSize('x=5')).toEqual({ alt: 'x=5' });
	});
});

describe('image sizes in the doc syntax', () => {
	it('alt text size with a title', () => {
		const out = img('![Minion =400x](https://x.com/m.png "400xauto")');
		expect(out).toContain('alt="Minion"');
		expect(out).toContain('width="400"');
		expect(out).not.toContain('height');
		expect(out).toContain('title="400xauto"');
	});
	it('height only, and both', () => {
		expect(img('![=*300 Minion](https://x.com/m.png "t")')).toContain('height="300"');
		const both = img('![Stormtroopocat  =400x300](https://x.com/s.jpg "The S")');
		expect(both).toContain('width="400"');
		expect(both).toContain('height="300"');
	});
	it('no title', () => {
		expect(img('![Minion  =10%*300](https://x.com/m.png )')).toContain('width="10%"');
	});
	it('reference style', () => {
		const out = img('![Alt text =200*][id]\n\n[id]: https://x.com/d.jpg  "The Dojocat"');
		expect(out).toContain('src="https://x.com/d.jpg"');
		expect(out).toContain('width="200"');
		expect(out).toContain('title="The Dojocat"');
	});
	it('size after the link still works and alt text size wins', () => {
		expect(img('![a](x.png "T" =50%x)')).toContain('width="50%"');
		expect(img('![a =10x](x.png =50x)')).toContain('width="10"');
	});
	it('plain images are untouched', () => {
		expect(img('![x](a.png)')).toBe('<img src="a.png" alt="x" loading="lazy" decoding="async">');
	});
});
