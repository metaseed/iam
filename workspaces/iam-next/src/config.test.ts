import { describe, expect, it } from 'vitest';
import { readRepoOverride, REPO_OVERRIDE_KEY, withRepoOverride, writeRepoOverride, type AppConfig } from './config.ts';

const base: AppConfig = { hotkeys: {}, storage: { github: { userName: 'metasong', dataRepoName: 'iam-data' } } };
const fake = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('repo override', () => {
	it('changes only the given fields', () => {
		const c = withRepoOverride(base, { dataRepoName: 'iam-test', branch: 'main' });
		expect(c.storage.github).toEqual({ userName: 'metasong', dataRepoName: 'iam-test', branch: 'main' });
		expect(withRepoOverride(base, undefined)).toBe(base);
	});
	it('round trips and ignores blanks', () => {
		const s = fake();
		writeRepoOverride({ dataRepoName: ' iam-test ', branch: '  ' }, s);
		expect(readRepoOverride(s)).toEqual({ dataRepoName: 'iam-test' });
	});
	it('an empty override removes it; garbage reads as none', () => {
		const s = fake();
		writeRepoOverride({ dataRepoName: 'x' }, s);
		writeRepoOverride({ dataRepoName: '' }, s);
		expect(readRepoOverride(s)).toBeUndefined();
		s.setItem(REPO_OVERRIDE_KEY, '{bad');
		expect(readRepoOverride(s)).toBeUndefined();
	});
});
