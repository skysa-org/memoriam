const HYPHEN_BREAK = /(\p{L})[-\u00AD][ \t\u00A0]*(?:\r\n?|\n)[ \t\u00A0]*(\p{Ll})|\u00AD/gu;

const MARKER = /\[(?:\^?\d{1,3}|(?:\^|(?<=\S\[))(?:[A-Za-z]|[a-z]{2}))\](?![(:])|[†‡]+/g;

const SUP_FOOT = /(?:[⁰¹⁴-⁹]|[⁰¹²³⁴-⁹]{2,})(?=[.,;:!?])/g;

const LEADING_VERSE =
	/^([ \t\u00A0]*)(?:[⁰¹²³⁴-⁹]+[ \t\u00A0]*|\(\d{1,3}\)[ \t\u00A0]+|(?:\d{1,3}:)?\d{1,3}(?:[.)][ \t\u00A0]+|[ \t\u00A0]*))(?=["“‘«¿¡]*[\p{Lu}\p{Lo}])/u;

const INLINE_VERSE =
	/(?!(?<=\d)\.\d)([.!?]["”’')\]]*)[ \t\u00A0]*(?:\d{1,3}:)?\d{1,3}(?:[.)](?=[ \t\u00A0])|[ \t\u00A0]*)(?=[ \t\u00A0]*["“‘«¿¡]*[\p{Lu}\p{Lo}])/gu;

const PAGE_LINE = /^(?:[-–—]?\s*\d{1,3}[.)]?\s*[-–—]?|page\s+\d{1,4}\.?|[-–—]\s*\d{4}\s*[-–—])$/i;

const LINE = /([^\r\n]*)(\r\n?|\n|$)/g;

const stripMarkers = (line: string): string => {
	const next = line.replace(MARKER, '').replace(SUP_FOOT, '');
	if (next === line) return line;
	const tidied = next
		.replace(/(\S)[ \t\u00A0]{2,}(?=\S)/gu, '$1 ')
		.replace(/[ \t\u00A0]+([.,;:!?])/gu, '$1');
	return /^[ \t\u00A0]/u.test(line) ? tidied : tidied.replace(/^[ \t\u00A0]+/u, '');
};

/**
 * A paste with the furniture of a printed page taken out: verse numbers, footnote
 * markers, a page number on its own line, and a word split by a hyphen at a line
 * break. A number inside a sentence stays (docs/ARCHITECTURE.md#paste-markers).
 */
export const cleanPaste = (text: string): string =>
	text.replace(HYPHEN_BREAK, '$1$2').replace(LINE, (_match, line: string, ending: string) => {
		const content = line.trim();
		if (PAGE_LINE.test(content)) return '';
		const cleaned = stripMarkers(line)
			.replace(LEADING_VERSE, '$1')
			.replace(INLINE_VERSE, '$1 ');
		return content && !cleaned.trim() ? '' : cleaned + ending;
	});
