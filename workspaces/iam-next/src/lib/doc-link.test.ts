import { describe, expect, it } from 'vitest';
import { docHref } from './doc-link.ts';

describe('docHref', () => {
	it('has no src for the default source', () => {
		expect(docHref('doc', 5)).toBe('/doc?id=5&f=md');
		expect(docHref('edit', 'new', 'md')).toBe('/edit?id=new&f=md');
	});
	it('adds the source in lower case, encoded', () => {
		expect(docHref('doc', 5, 'md', 'Alice/Notes')).toBe('/doc?id=5&f=md&src=alice%2Fnotes');
	});
});
