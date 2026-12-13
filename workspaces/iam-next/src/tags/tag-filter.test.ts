import { describe, expect, it } from 'vitest';
import type { Tag } from '../store/doc-store.ts';
import { matchTags } from './tag-filter.ts';

const tag = (name: string): Tag => ({ name, color: 'ff0000', description: '' }) as Tag;
const all = [tag('Angular'), tag('css'), tag('JavaScript'), tag('java')];
const names = (r: { options: Tag[] }) => r.options.map((o) => o.name);

describe('matchTags', () => {
	it('lists everything for an empty filter, and offers no new tag', () => {
		const r = matchTags(all, [], '');
		expect(names(r)).toEqual(['Angular', 'css', 'JavaScript', 'java']);
		expect(r.canCreate).toBe(false);
	});

	it('matches a part of the name, whatever the case', () => {
		expect(names(matchTags(all, [], 'JAVA'))).toEqual(['JavaScript', 'java']);
	});

	it('leaves out the tags the doc already has', () => {
		expect(names(matchTags(all, ['java'], 'java'))).toEqual(['JavaScript']);
	});

	it('offers a new tag only for a name nobody has (the case counts)', () => {
		expect(matchTags(all, [], 'java').canCreate).toBe(false);
		expect(matchTags(all, [], 'Java').canCreate).toBe(true);
		expect(matchTags(all, [], '  rust ').typed).toBe('rust');
		expect(matchTags(all, ['rust'], 'rust').canCreate).toBe(false);
	});
});
