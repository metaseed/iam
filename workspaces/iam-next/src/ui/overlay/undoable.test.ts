import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { undoable } from './undoable.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	document.body.innerHTML = '';
});

describe('undoable', () => {
	const make = () => ({ hide: vi.fn(), restore: vi.fn(), commit: vi.fn(async () => undefined), onError: vi.fn() });

	it('hides at once, commits when the countdown ends, then restores', async () => {
		const o = make();
		undoable('Removing', { seconds: 3, ...o });
		expect(o.hide).toHaveBeenCalledTimes(1);
		expect(o.commit).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(3000);
		expect(o.commit).toHaveBeenCalledTimes(1);
		expect(o.restore).toHaveBeenCalledTimes(1);
		expect(o.onError).not.toHaveBeenCalled();
	});

	it('cancel restores and never commits', async () => {
		const o = make();
		undoable('Removing', { seconds: 3, ...o });
		document.querySelector<HTMLButtonElement>('.iam-countdown-cancel')!.click();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(o.restore).toHaveBeenCalledTimes(1);
		expect(o.commit).not.toHaveBeenCalled();
	});

	it('a failing commit goes to onError and the thing comes back', async () => {
		const o = make();
		const boom = new Error('no');
		o.commit.mockRejectedValueOnce(boom);
		undoable('Removing', { seconds: 1, ...o });
		await vi.advanceTimersByTimeAsync(1000);
		expect(o.onError).toHaveBeenCalledWith(boom);
		expect(o.restore).toHaveBeenCalledTimes(1);
	});
});
