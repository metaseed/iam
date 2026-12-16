import { expect, it } from 'vitest';
import { addSubPageToText, removeSubPageFromText, setSubPagesInText } from './subpage-text.ts';

it('adds a head meta block after the title', () => {
	expect(addSubPageToText('# T\nbody', 4)).toBe('# T\n---\nsubPage: [4]\n---\nbody');
});
it('appends to an existing list', () => {
	expect(addSubPageToText('# T\n---\nversion: 1\nsubPage: [1, 2]\n---\nb', 3)).toBe('# T\n---\nversion: 1\nsubPage: [1, 2, 3]\n---\nb');
});
it('adds the key to a block without it, and skips duplicates', () => {
	expect(addSubPageToText('# T\n---\nversion: 1\n---\nb', 3)).toBe('# T\n---\nversion: 1\nsubPage: [3]\n---\nb');
	expect(addSubPageToText('# T\n---\nsubPage: [3]\n---\nb', 3)).toBe('# T\n---\nsubPage: [3]\n---\nb');
});
it('removes an id from the list', () => {
	expect(removeSubPageFromText('# T\n---\nsubPage: [1, 2, 3]\n---\nb', 2)).toBe('# T\n---\nsubPage: [1, 3]\n---\nb');
	expect(removeSubPageFromText('# T\nb', 2)).toBe('# T\nb');
});

it('sets the exact list: reorders, and adds ids the text lacked', () => {
	expect(setSubPagesInText('# T\n---\nsubPage: [2]\n---\nb', [7, 8, 2])).toBe('# T\n---\nsubPage: [7, 8, 2]\n---\nb');
	expect(setSubPagesInText('# T\n---\nsubPage: [1, 2]\n---\nb', [2, 1])).toBe('# T\n---\nsubPage: [2, 1]\n---\nb');
	expect(setSubPagesInText('# T\n---\nsubPage: [1]\n---\nb', [1])).toBe('# T\n---\nsubPage: [1]\n---\nb');
});
