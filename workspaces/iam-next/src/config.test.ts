import { describe, expect, it } from 'vitest';
import { diffRepoOverride, overrideForLogin, readRepoOverride, REPO_OVERRIDE_KEY, withRepoOverride, writeRepoOverride, type AppConfig } from './config.ts';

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

describe('diffRepoOverride', () => {
	const base = { userName: 'metasong', dataRepoName: 'iam-data', branch: 'master' };
	it('keeps only what differs from config.json', () => {
		expect(diffRepoOverride(base, { userName: 'metasong', dataRepoName: 'iam-test', branch: 'master' })).toEqual({ dataRepoName: 'iam-test' });
	});
	it('gives nothing when the form shows config.json as is', () => {
		expect(diffRepoOverride(base, { ...base })).toBeUndefined();
		expect(diffRepoOverride(base, { userName: ' ', dataRepoName: '', branch: '' })).toBeUndefined();
	});
});
describe('overrideForLogin', () => {
	const base = { userName: 'metasong', dataRepoName: 'iam-data' };
	it('keeps config.json for the owner, whatever the letter case', () => {
		expect(overrideForLogin(base, 'MetaSong', undefined)).toBeUndefined();
	});
	it('points another user at their own account, keeping other fields they set', () => {
		expect(overrideForLogin(base, 'alice', undefined)).toEqual({ userName: 'alice' });
		expect(overrideForLogin(base, 'alice', { dataRepoName: 'notes' })).toEqual({ userName: 'alice', dataRepoName: 'notes' });
	});
	it('never replaces a user chosen by hand', () => {
		expect(overrideForLogin(base, 'alice', { userName: 'bob' })).toEqual({ userName: 'bob' });
	});
});