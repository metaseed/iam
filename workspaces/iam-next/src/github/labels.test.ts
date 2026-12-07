import { describe, expect, it, vi } from 'vitest';
import type { Http } from '../lib/http.ts';
import { LabelsApi } from './labels.ts';

function fakeHttp() {
	const http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
	return { http, api: new LabelsApi(http as unknown as Http, 'o/r') };
}

describe('LabelsApi', () => {
	it('lists every page until a short one', async () => {
		const { http, api } = fakeHttp();
		const full = Array.from({ length: 100 }, (_, i) => ({ name: `l${i}` }));
		http.get.mockResolvedValueOnce(full).mockResolvedValueOnce([{ name: 'last' }]);
		expect((await api.list()).length).toBe(101);
		expect(http.get).toHaveBeenNthCalledWith(2, '/repos/o/r/labels', { params: { per_page: 100, page: 2 } });
	});

	it('creates, renames (new_name), and deletes with the name encoded; writes are not retried', async () => {
		const { http, api } = fakeHttp();
		await api.create({ name: 'a b', color: 'ffffff' });
		expect(http.post).toHaveBeenCalledWith('/repos/o/r/labels', { name: 'a b', color: 'ffffff' }, { retry: false });
		await api.edit('a b', { newName: 'c/d', color: '000000' });
		expect(http.patch).toHaveBeenCalledWith('/repos/o/r/labels/a%20b', { color: '000000', new_name: 'c/d' }, { retry: false });
		await api.edit('x', { description: 'd' });
		expect(http.patch).toHaveBeenLastCalledWith('/repos/o/r/labels/x', { description: 'd' }, { retry: false });
		await api.delete('c/d');
		expect(http.delete).toHaveBeenCalledWith('/repos/o/r/labels/c%2Fd', { retry: false });
	});
});
