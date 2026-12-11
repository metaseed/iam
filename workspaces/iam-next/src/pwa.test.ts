import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lazyList, precacheList, stamp } from '../scripts/sw-stamp.ts';
import { applyUpdate, watchUpdates } from './pwa.ts';

class FakeSw extends EventTarget {
	state = 'installing';
	postMessage = vi.fn();
}
class FakeReg extends EventTarget {
	waiting: FakeSw | null = null;
	installing: FakeSw | null = null;
}

let container: EventTarget & { controller: object | null };
beforeEach(() => {
	container = Object.assign(new EventTarget(), { controller: {} as object | null });
	Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
});

describe('watchUpdates', () => {
	it('reports a worker that is already waiting', () => {
		const reg = new FakeReg();
		reg.waiting = new FakeSw();
		const seen = vi.fn();
		watchUpdates(reg as never, seen);
		expect(seen).toHaveBeenCalledWith(reg.waiting);
	});

	it('reports a worker once it has installed', () => {
		const reg = new FakeReg();
		const seen = vi.fn();
		watchUpdates(reg as never, seen);
		const next = new FakeSw();
		reg.installing = next;
		reg.dispatchEvent(new Event('updatefound'));
		expect(seen).not.toHaveBeenCalled();
		next.state = 'installed';
		reg.waiting = next;
		next.dispatchEvent(new Event('statechange'));
		expect(seen).toHaveBeenCalledWith(next);
	});

	it('stays quiet on the first install (no controller: nothing to update)', () => {
		container.controller = null;
		const reg = new FakeReg();
		reg.waiting = new FakeSw();
		const seen = vi.fn();
		watchUpdates(reg as never, seen);
		expect(seen).not.toHaveBeenCalled();
	});
});

describe('applyUpdate', () => {
	it('asks the worker to skip waiting and reloads once when the controller changes', () => {
		const worker = new FakeSw();
		const reload = vi.fn();
		applyUpdate(worker as never, reload);
		expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
		expect(reload).not.toHaveBeenCalled();
		container.dispatchEvent(new Event('controllerchange'));
		container.dispatchEvent(new Event('controllerchange'));
		expect(reload).toHaveBeenCalledTimes(1);
	});
});

describe('sw-stamp', () => {
	const bundle = {
		'assets/index-a.js': { type: 'chunk', fileName: 'assets/index-a.js', isEntry: true, imports: ['assets/vendor-b.js'], viteMetadata: { importedCss: new Set(['assets/index-c.css']) } },
		'assets/vendor-b.js': { type: 'chunk', fileName: 'assets/vendor-b.js', imports: [] },
		'assets/page-d.js': { type: 'chunk', fileName: 'assets/page-d.js', imports: [] },
		'assets/index-c.css': { type: 'asset', fileName: 'assets/index-c.css' },
	};

	it('precaches the entry, its imports and css, not lazy chunks', () => {
		expect(precacheList(bundle)).toEqual(['assets/index-a.js', 'assets/index-c.css', 'assets/vendor-b.js']);
	});

	it('replaces both placeholders, and the id follows the file names', () => {
		const src = "const BUILD_ID = '__BUILD_ID__';\nconst PRECACHE = '__PRECACHE__';";
		const a = stamp(src, ['x.js'], ['x.js']);
		const b = stamp(src, ['x.js'], ['y.js']);
		expect(a).toContain('["x.js"]');
		expect(a).not.toContain('__');
		expect(a).not.toBe(b);
		expect(stamp(src, [], ['y.js', 'x.js'])).toBe(stamp(src, [], ['x.js', 'y.js']));
	});

	it('lists the other assets as lazy files, without the shell and without html or maps', () => {
		const names = ['index.html', 'sw.js', 'assets/index-a.js', 'assets/page-b.js', 'assets/k-c.woff2', 'assets/page-b.js.map'];
		expect(lazyList(names, ['assets/index-a.js'])).toEqual(['assets/k-c.woff2', 'assets/page-b.js']);
		expect(stamp("const L = '__LAZY__';", ['assets/index-a.js'], names)).toContain('["assets/k-c.woff2","assets/page-b.js"]');
	});
});
