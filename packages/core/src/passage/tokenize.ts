/** One word to type. */
export interface Word {
	/** As written: `shepherd`, `don’t`, `1,000`. */
	readonly text: string;
	/** What is typed for it (`firstKey`). */
	readonly key: string;
	/** The text after it, up to the next word or the end of the line: `, `, `.”`. */
	readonly after: string;
}

export interface LineWords {
	/** The text before the first word: indentation, an opening quote. */
	readonly lead: string;
	readonly words: readonly Word[];
}

const WORD =
	/[\p{L}\p{M}\p{N}]+(?:(?:['’ʼ](?=\p{L})|(?<=\p{N})[.,](?=\p{N}))[\p{L}\p{M}\p{N}]+)*/gu;

const COMPOSED =
	/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Bopomofo}\p{Script=Yi}]/u;

const MARKS = /[*_]+/g;

const emphasisIn = (line: string): (readonly [number, number])[] =>
	Array.from(
		line.matchAll(MARKS),
		(match) => [match.index, match.index + match[0].length] as const
	).filter(([start, end]) => /\S/u.test(line[start - 1] ?? ' ') || /\S/u.test(line[end] ?? ' '));

const FOLDS: Readonly<Record<string, string>> = {
	ß: 's',
	æ: 'a',
	œ: 'o',
	ø: 'o',
	đ: 'd',
	ð: 'd',
	þ: 't',
	ł: 'l',
	ı: 'i',
	ħ: 'h',
	ŧ: 't',
	ŋ: 'n',
	ĸ: 'k',
	ς: 'σ',
	ך: 'כ',
	ם: 'מ',
	ן: 'נ',
	ף: 'פ',
	ץ: 'צ',
};

/**
 * A character as it is compared with what is typed: lowercase, without
 * accents, folded (`FOLDS`). The same for the word's first letter and for the
 * key pressed, so `É`, `é` and `e` are one key, and so are `Æ` and `a`.
 */
export const foldKey = (char: string): string => {
	const base = char.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
	const first = Array.from(base)[0] ?? '';
	return FOLDS[first] ?? first;
};

/** The key a word is typed by: its first letter or digit, folded. */
export const firstKey = (word: string): string | undefined => {
	const first = /[\p{L}\p{N}]/u.exec(word)?.[0];
	return first === undefined ? undefined : foldKey(first);
};

const shown = (
	line: string,
	marks: readonly (readonly [number, number])[],
	from: number,
	to: number
): string =>
	marks
		.filter(([start, end]) => start >= from && end <= to)
		.reduceRight(
			(text, [start, end]) => text.slice(0, start - from) + text.slice(end - from),
			line.slice(from, to)
		);

interface Found {
	readonly text: string;
	readonly key: string;
	readonly start: number;
	readonly end: number;
}

/**
 * A line's words and the text around them. What is passed over — a word in a
 * composed script, a mark with no letter — is text between words, shown as
 * written (docs/ARCHITECTURE.md#content).
 */
export const tokenizeLine = (line: string): LineWords => {
	const found: readonly Found[] = Array.from(line.matchAll(WORD), (match) => ({
		text: match[0],
		key: COMPOSED.test(match[0]) ? undefined : firstKey(match[0]),
		start: match.index,
		end: match.index + match[0].length,
	})).flatMap(({ key, ...each }) => (key === undefined ? [] : [{ ...each, key }]));
	const marks = emphasisIn(line);
	return {
		lead: shown(line, marks, 0, found[0]?.start ?? line.length),
		words: found.map((each, at) => ({
			text: each.text,
			key: each.key,
			after: shown(line, marks, each.end, found[at + 1]?.start ?? line.length),
		})),
	};
};
