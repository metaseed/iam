// "Do it with a way back": the thing goes out of sight now, a countdown notification offers to cancel, and the real
// action runs when it ends. Built on `snackbar`; the doc list (delete a doc) and the tag editor (take a tag off a doc)
// share it.
import { snackbar } from './native-snackbar.ts';

export interface UndoableOptions {
	/** Seconds to change one's mind. Default 5. */
	seconds?: number;
	cancelLabel?: string;
	/** Takes the thing out of sight now (it is not gone yet). */
	hide: () => void;
	/** Brings it back: the countdown was cancelled, or the action ended (done or failed). */
	restore: () => void;
	/** The real action, run when the countdown ends. A failure goes to `onError`. */
	commit: () => Promise<void>;
	onError?: (e: unknown) => void;
}

/** `hide` runs now, `commit` when the countdown ends; cancelling calls `restore` and `commit` never runs. */
export function undoable(message: string, { seconds = 5, cancelLabel, hide, restore, commit, onError }: UndoableOptions): void {
	hide();
	snackbar(message, {
		countdown: {
			seconds,
			cancelLabel,
			onCancel: restore,
			onExpire: async () => {
				try {
					await commit();
				} catch (e) {
					onError?.(e);
				} finally {
					restore();
				}
			},
		},
	});
}
