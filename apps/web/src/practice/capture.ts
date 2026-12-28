const sharedStart = (a: string, b: string): number => {
	const chars = Array.from(a);
	const differs = chars.findIndex((char, at) => Array.from(b)[at] !== char);
	return (differs === -1 ? chars : chars.slice(0, differs)).join('').length;
};

/**
 * The characters typed between two values of the input; none for a deletion
 * (docs/ARCHITECTURE.md#practice).
 */
export const typedBetween = (before: string, after: string): string[] =>
	Array.from(after.slice(sharedStart(before, after)));
