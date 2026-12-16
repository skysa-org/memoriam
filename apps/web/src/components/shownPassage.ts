import type { ChunkedPassage, PassageLine, PassageWord } from '@memoriam/core';

// docs/ARCHITECTURE.md#word-heat
export interface ShownLine {
	/** The text before its first word here. */
	readonly lead: string;
	readonly words: readonly PassageWord[];
}

interface ShownChunk {
	readonly key?: string;
	readonly lines: readonly ShownLine[];
}

export interface ShownSection {
	readonly label?: string;
	readonly chunks: readonly ShownChunk[];
}

type Piece = ShownLine & Readonly<{ key?: string }>;

const piecesOf = (line: PassageLine, starts: ReadonlyMap<number, string>): Piece[] =>
	line.words.length === 0
		? [{ lead: line.lead, words: [] }]
		: line.words.reduce<Piece[]>((pieces, word, at) => {
				const key = starts.get(word.index);
				const last = pieces.at(-1);
				if (key === undefined && last !== undefined) {
					return [...pieces.slice(0, -1), { ...last, words: [...last.words, word] }];
				}
				return [
					...pieces,
					{
						...(key === undefined ? {} : { key }),
						lead: at === 0 ? line.lead : '',
						words: [word],
					},
				];
			}, []);

const chunksOf = (lines: readonly PassageLine[], starts: ReadonlyMap<number, string>) =>
	lines
		.flatMap((line) => piecesOf(line, starts))
		.reduce<ShownChunk[]>((chunks, { key, ...line }) => {
			const last = chunks.at(-1);
			if (key === undefined && last !== undefined) {
				return [...chunks.slice(0, -1), { ...last, lines: [...last.lines, line] }];
			}
			return [...chunks, { ...(key === undefined ? {} : { key }), lines: [line] }];
		}, []);

export const shownPassage = (passage: ChunkedPassage): ShownSection[] => {
	const starts = new Map(passage.chunks.map((chunk) => [chunk.start, chunk.key]));
	return passage.sections.map((section) => ({
		...(section.label === undefined ? {} : { label: section.label }),
		chunks: chunksOf(section.lines, starts),
	}));
};

/** A line's text as shown: its lead, and each word with what follows it. */
export const lineText = (line: ShownLine): string =>
	line.lead + line.words.map((word) => word.text + word.after).join('');
