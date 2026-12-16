import { type Caps, cut, foldName } from '@skysa/storage';

import { PASSAGE_EXTENSION } from '../config.js';

// docs/ARCHITECTURE.md#file-names
const UNSAFE = /[/\\:*?"<>|#%{}^[\]`~$&+=;@!'()]/g;

// eslint-disable-next-line no-control-regex -- the class is control characters on purpose: they are what a file name may not hold
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

const LONE_SURROGATE = /\p{Surrogate}/gu;

const RESERVED = /^(con|prn|aux|nul|(?:com|lpt)[0-9\u00b9\u00b2\u00b3])$/i;

const UNTITLED_SLUG = 'untitled';

const MAX_SLUG_CODE_POINTS = 120;
const MAX_SLUG_BYTES = 216;

const SLUG_CAPS: Caps = { points: MAX_SLUG_CODE_POINTS, bytes: MAX_SLUG_BYTES };

const truncate = (text: string): string => cut(text, SLUG_CAPS);

const toSlug = (title: string): string =>
	truncate(
		title
			.normalize('NFC')
			.toLowerCase()
			.replace(LONE_SURROGATE, ' ')
			.replace(CONTROL, ' ')
			.replace(UNSAFE, ' ')
			.replace(/[\s._,-]+/g, '-')
			.replace(/^[-.\s]+|[-.\s]+$/g, '')
	).replace(/-+$/, '');

/**
 * Lowercase, hyphen-separated, safe on every provider. Non-Latin scripts are
 * kept rather than transliterated: a passage titled in Japanese should not
 * become `untitled`.
 */
export const slugify = (title: string): string => {
	const slug = toSlug(title);
	if (slug === '') return UNTITLED_SLUG;
	return RESERVED.test(slug) ? `${slug}-passage` : slug;
};

/**
 * Folder names are the collection names the user typed, and every provider
 * accepts spaces and capitals in a directory name — so unlike a passage filename,
 * which is derived from a title, this only removes what would actually break.
 * See docs/ARCHITECTURE.md §3.
 *
 * `unnamed` is the name for one with nothing usable in it: a word in the
 * user's language, which the app gives (docs/ARCHITECTURE.md §7, "The app's
 * words").
 */
export const sanitizeFolderName = (name: string, unnamed = 'Untitled'): string => {
	const cleaned = truncate(
		name
			.normalize('NFC')
			.replace(LONE_SURROGATE, ' ')
			.replace(CONTROL, ' ')
			.replace(UNSAFE, ' ')
			.replace(/\s+/g, ' ')
			.replace(/^[.\s]+|[.\s]+$/g, '')
	).replace(/[.\s]+$/, '');

	if (cleaned === '') return unnamed;
	return RESERVED.test(cleaned) ? `${cleaned} folder` : cleaned;
};

/** The filename for a passage with this title, extension included. */
export const passageFilename = (title: string): string => `${slugify(title)}${PASSAGE_EXTENSION}`;

const nextFreeName = (base: string, used: ReadonlySet<string>, n: number): string => {
	const candidate = n === 1 ? `${base}${PASSAGE_EXTENSION}` : `${base}-${n}${PASSAGE_EXTENSION}`;
	return used.has(foldName(candidate)) ? nextFreeName(base, used, n + 1) : candidate;
};

/**
 * Disambiguate against names already in the folder by appending `-2`, `-3`, and
 * so on, the convention every file manager uses.
 */
export const uniqueFilename = (title: string, taken: Iterable<string>): string =>
	nextFreeName(slugify(title), new Set([...taken].map(foldName)), 1);
