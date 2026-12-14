import { describe, expect, it } from 'vitest';
import { DocStore } from './doc-store.ts';

const flags = (s: DocStore, id = 1) => {
	const { isStoreDirty = false, isDbDirty = false, isSyncing = false } = s.statuses.peekByKey(id) ?? {};
	return { isStoreDirty, isDbDirty, isSyncing };
};

describe('SyncStatus', () => {
	it('walks a doc from an edit to GitHub', () => {
		const s = new DocStore();
		s.sync.edited(1);
		expect(flags(s)).toEqual({ isStoreDirty: true, isDbDirty: false, isSyncing: false });
		s.sync.storedInDb(1);
		expect(flags(s)).toEqual({ isStoreDirty: false, isDbDirty: true, isSyncing: false });
		s.sync.syncStarted(1);
		expect(flags(s)).toEqual({ isStoreDirty: false, isDbDirty: true, isSyncing: true });
		s.sync.syncedFromDb(1);
		expect(flags(s)).toEqual({ isStoreDirty: false, isDbDirty: false, isSyncing: false });
	});

	it('keeps text typed while the background saver ran', () => {
		const s = new DocStore();
		s.sync.storedInDb(1);
		s.sync.syncStarted(1);
		s.sync.edited(1); // typed meanwhile
		s.sync.syncedFromDb(1);
		expect(flags(s)).toEqual({ isStoreDirty: true, isDbDirty: false, isSyncing: false });
	});

	it('a forced save clears everything pending', () => {
		const s = new DocStore();
		s.sync.edited(1);
		s.sync.syncStarted(1);
		s.sync.syncedAll(1);
		expect(flags(s)).toEqual({ isStoreDirty: false, isDbDirty: false, isSyncing: false });
	});

	it('a failed send stays dirty so it is tried again', () => {
		const s = new DocStore();
		s.sync.storedInDb(1);
		s.sync.syncStarted(1);
		s.sync.syncFailed(1);
		expect(flags(s)).toEqual({ isStoreDirty: false, isDbDirty: true, isSyncing: false });
	});

	it('shows "save pending" again after a reload, once', () => {
		const s = new DocStore();
		s.sync.dbHasUnsynced(1);
		s.sync.dbHasUnsynced(1);
		expect(flags(s).isDbDirty).toBe(true);
	});

	it('each doc has its own status, and a new one starts editable', () => {
		const s = new DocStore();
		s.sync.edited(1);
		expect(flags(s, 2)).toEqual({ isStoreDirty: false, isDbDirty: false, isSyncing: false });
		expect(s.statuses.peekByKey(1)?.isEditable).toBe(true);
	});
});
