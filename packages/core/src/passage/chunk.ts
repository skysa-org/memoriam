import { shortKey } from '../hash.js';
import { type PassageText, type PassageWord, readPassage } from './text.js';

/** A run of a passage's words, within one section. */
export interface Chunk {
	/** Its name in `progress`: a hash of its words, and `.2`, `.3` for a repeat. */
	readonly key: string;
	readonly section: number;
	/** Its first word's `index`. */
	readonly start: number;
	/** One past its last word's `index`. */
	readonly end: number;
}

export interface ChunkedPassage extends PassageText {
	readonly chunks: readonly Chunk[];
}

const APOSTROPHES = /['’ʼ]/g;

/**
 * A chunk's words as its key is made from them: lowercase, apostrophes all
 * one, single spaces, no punctuation. So a comma added or a capital fixed is
 * the same chunk, and keeps its progress; a word changed is another.
 */
export const keyText = (words: readonly Pick<PassageWord, 'text'>[]): string =>
	words
		.map((word) => word.text.normalize('NFC').toLowerCase().replace(APOSTROPHES, "'"))
		.join(' ');

/**
 * Keys for chunks of these texts, in order: the hash of each, and for a text
 * the passage has had before — a refrain — or one whose hash another text
 * shares, `.2`, `.3` and on, by how many came before.
 */
export const chunkKeys = (texts: readonly string[]): string[] =>
	texts.reduce<{ keys: string[]; seen: ReadonlyMap<string, number> }>(
		({ keys, seen }, text) => {
			const base = shortKey(text);
			const count = (seen.get(base) ?? 0) + 1;
			return {
				keys: [...keys, count === 1 ? base : `${base}.${String(count)}`],
				seen: new Map(seen).set(base, count),
			};
		},
		{ keys: [], seen: new Map() }
	).keys;

const IDEAL_WORDS = 20;
const SPREAD_WORDS = 10;
const MAX_WORDS = 45;

const CUT_COST = {
	lineAndSentence: 0,
	lineAndClause: 0.5,
	line: 1.5,
	sentence: 1.5,
	clause: 3,
	none: 8,
} as const;

const SENTENCE_END = /[.!?…]/;
const CLAUSE_END = /[,;:—–)\]]|\s-|-\s/;

const cutAfter = (word: PassageWord): number => {
	const sentence = SENTENCE_END.test(word.after);
	const clause = !sentence && CLAUSE_END.test(word.after);
	if (word.lineEnd) {
		if (sentence) return CUT_COST.lineAndSentence;
		return clause ? CUT_COST.lineAndClause : CUT_COST.line;
	}
	if (sentence) return CUT_COST.sentence;
	return clause ? CUT_COST.clause : CUT_COST.none;
};

const sizeCost = (words: number): number => ((words - IDEAL_WORDS) / SPREAD_WORDS) ** 2;

interface Best {
	readonly cost: number;
	readonly from: number;
}

const cutSection = (words: readonly PassageWord[]): number[] => {
	const best = words.reduce<readonly Best[]>(
		(found, _, at) => {
			const end = at + 1;
			const last = words[at];
			const cut = end === words.length || last === undefined ? 0 : cutAfter(last);
			const choices = Array.from({ length: Math.min(end, MAX_WORDS) }, (__, back) => {
				const from = end - back - 1;
				return { cost: (found[from]?.cost ?? Infinity) + sizeCost(end - from) + cut, from };
			});
			const chosen = choices.reduce((a, b) => (b.cost < a.cost ? b : a));
			return [...found, chosen];
		},
		[{ cost: 0, from: 0 }]
	);
	const starts = (end: number): number[] => {
		if (end <= 0) return [];
		const from = best[end]?.from ?? 0;
		return [...starts(from), from];
	};
	return starts(words.length);
};

const chunker1 = (text: PassageText): Chunk[] => {
	const ranges = text.sections.flatMap((section, at) => {
		const words = section.lines.flatMap((line) => line.words);
		const first = words[0]?.index ?? 0;
		const starts = cutSection(words);
		return starts.map((start, n) => ({
			section: at,
			start: first + start,
			end: first + (starts[n + 1] ?? words.length),
		}));
	});
	const keys = chunkKeys(
		ranges.map((range) => keyText(text.words.slice(range.start, range.end)))
	);
	return ranges.map((range, at) => ({ ...range, key: keys[at] ?? '' }));
};

const CHUNKERS: Readonly<Record<number, (text: PassageText) => Chunk[]>> = {
	1: chunker1,
};

/** Whether this build has the chunker a passage names. */
export const knowsChunker = (chunker: number): boolean => Object.hasOwn(CHUNKERS, chunker);

/**
 * A passage's body cut into chunks by the chunker it names, or `undefined`
 * for one a later build added: its keys would not be this build's to work out,
 * and progress written under keys worked out wrongly is progress lost
 * (docs/ARCHITECTURE.md#files).
 */
export const chunkPassage = (body: string, chunker: number): ChunkedPassage | undefined => {
	const cut = CHUNKERS[chunker];
	if (cut === undefined) return undefined;
	const text = readPassage(body);
	return { ...text, chunks: cut(text) };
};
