/**
 * Write what is held, now. It should resolve whether or not the write went
 * through (docs/ARCHITECTURE.md#stale-tab).
 */
export type HeldEditsFlush = () => Promise<unknown>;

const unfinished = new Set<HeldEditsFlush>();

/** Register work to be finished first. Answers how to withdraw it. */
export const beforeClosing = (finish: HeldEditsFlush): (() => void) => {
	unfinished.add(finish);
	return () => {
		unfinished.delete(finish);
	};
};

/**
 * Start every registered flush, there and then, and answer one promise for
 * each. None of them rejects. Empty when nothing is held, so a caller with
 * nothing to wait for can tell without waiting.
 */
export const flushEditors = (): Promise<void>[] =>
	[...unfinished].map((finish) =>
		new Promise<unknown>((resolve) => {
			resolve(finish());
		}).then(
			() => undefined,
			() => undefined
		)
	);
