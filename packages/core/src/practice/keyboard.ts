/** Each key, and the keys around it. */
export type Neighbours = ReadonlyMap<string, ReadonlySet<string>>;

const REACH = 1.2;

const layout = (rows: readonly string[], offsets: readonly number[]): Neighbours => {
	const keys = rows.flatMap((row, y) =>
		Array.from(row, (key, x) => ({ key, x: x + (offsets[y] ?? 0), y }))
	);
	return new Map(
		keys.map((one) => [
			one.key,
			new Set(
				keys
					.filter(
						(other) =>
							other !== one && Math.hypot(other.x - one.x, other.y - one.y) <= REACH
					)
					.map((other) => other.key)
			),
		])
	);
};

/** QWERTY, as iOS and Android lay it out. */
export const QWERTY: Neighbours = layout(['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], [0, 0.5, 1.5]);

/**
 * Whether `typed` is next to `wanted` on this keyboard
 * (docs/ARCHITECTURE.md#typing-details).
 */
export const isNeighbour = (keyboard: Neighbours, wanted: string, typed: string): boolean =>
	keyboard.get(wanted)?.has(typed) === true;
