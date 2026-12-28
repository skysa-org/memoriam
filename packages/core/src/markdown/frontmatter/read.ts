import { type Document, isScalar } from 'yaml';

import { readTime } from '../time.js';
import { recover, type Recovered } from './split.js';

/**
 * The mapping under `progress:`, a chunk's key to what is known of it, as the
 * file has it. Read and written here as YAML and nothing more: what an entry
 * holds is `progress/codec.ts`'s to say.
 */
export type ProgressBlock = Readonly<Record<string, unknown>>;

/** The fields the app understands. Every other key is preserved but untouched. */
export interface PassageFrontmatter {
	/** The stable identity of a passage across renames and moves. */
	id?: string;
	title?: string;
	/** Where the words are from, as the user gave it: `Psalm 23 (ESV)`. */
	source?: string;
	created?: string;
	/** The last edit to the passage or its details; never a practice pass. */
	updated?: string;
	tags?: string[];
	/**
	 * Which chunker cut the passage into the chunks `progress` is keyed by. Set
	 * once, and never changed by a later build (docs/ARCHITECTURE.md §3).
	 */
	chunker?: number;
	/** What is known of each chunk, written as practice goes (§3). */
	progress?: ProgressBlock;
}

// docs/ARCHITECTURE.md#frontmatter-times
export const asString = (value: unknown): string | undefined => {
	if (typeof value === 'string') return value;
	if (value instanceof Date) return value.toISOString();
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return undefined;
};

// docs/ARCHITECTURE.md#frontmatter-ids
const idTruncated = (doc: Document): boolean => {
	const node = doc.get('id', true);
	if (!isScalar(node) || node.range === null || node.range === undefined) return false;
	const [start, valueEnd] = node.range;
	return doc.errors.some((error) => error.pos[0] >= start && error.pos[0] <= valueEnd);
};

const asId = (value: unknown, doc: Document): string | undefined => {
	if (typeof value !== 'string') return undefined;
	if (value.trim() === '') return undefined;
	if (doc.errors.length === 0) return value;
	return /\s/u.test(value) || idTruncated(doc) ? undefined : value;
};

/**
 * Does this block hold an `id` the user wrote and the app declined to use?
 *
 * Declining is only half of leaving it alone. A note read with no id is given
 * one, and a writer that then sets `id` puts a UUID over `id: 202409141302` —
 * a Zettelkasten id, in the user's own file, gone on the first edit. So
 * `writeFrontmatter` asks this and leaves the key out of what it sets: the line
 * stays exactly as written, and the note is what any note without an id is —
 * known to this device by an id the file never sees, and matched by its path.
 *
 * An `id:` with nothing after it is not a value anyone wrote, and is filled in.
 */
export const frontmatterHasDeclinedId = (frontmatter: string | null): boolean => {
	const recovered = recover(frontmatter);
	if (recovered === undefined) return false;
	const { id } = recovered.record;
	if (id === undefined || id === null) return false;
	if (typeof id === 'string' && id.trim() === '') return false;
	return asId(id, recovered.doc) === undefined;
};

export const asTags = (value: unknown): string[] | undefined => {
	if (typeof value === 'string') {
		const tags = value
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean);
		return tags.length > 0 ? tags : undefined;
	}
	if (!Array.isArray(value)) return undefined;
	const tags = value.map(asString).filter((t): t is string => t !== undefined && t.length > 0);
	return tags.length > 0 ? tags : undefined;
};

const asChunker = (value: unknown): number | undefined =>
	typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const asProgress = (value: unknown): ProgressBlock | undefined =>
	isRecord(value) ? value : undefined;

const defined = <T extends object>(value: T): T =>
	Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

/**
 * Read the fields the app cares about. Malformed YAML in a user's file is not an
 * error the user should have to fix: what the parser can recover is read, the
 * raw text is left exactly as it was, and `id` alone is held to a stricter
 * standard because it is the one field that cannot be approximately right.
 */
export const readFrontmatter = (frontmatter: string | null): PassageFrontmatter => {
	const recovered = recover(frontmatter);
	return recovered === undefined ? {} : fieldsOf(recovered);
};

const fieldsOf = ({ record, doc }: Recovered): PassageFrontmatter =>
	defined({
		id: asId(record.id, doc),
		title: asString(record.title),
		created: asString(record.created),
		updated: asString(record.updated),
		source: asString(record.source),
		tags: asTags(record.tags),
		chunker: asChunker(record.chunker),
		progress: asProgress(record.progress),
	});

// docs/ARCHITECTURE.md#frontmatter-times
const CREATED_KEYS = ['created', 'date created'] as const;
const UPDATED_KEYS = ['updated', 'modified', 'date modified', 'lastmod'] as const;

const firstTime = (record: Record<string, unknown>, keys: readonly string[]): number | undefined =>
	keys.reduce<number | undefined>((found, key) => {
		if (found !== undefined) return found;
		const text = asString(record[key]);
		return text === undefined ? undefined : readTime(text);
	}, undefined);

/** When a passage was made and last edited, as far as its frontmatter says. */
export interface PassageTimes {
	created?: number;
	/** The last edit, or the creation where no edit is recorded. */
	updated?: number;
}

/**
 * The note's times, read from whichever key holds them (`CREATED_KEYS`,
 * `UPDATED_KEYS`), as instants. A note that says when it was made and not
 * when it was edited was last edited, as far as anyone can tell, then: a
 * library exported from OneNote records `modified` on a fifth of its pages,
 * and the rest showed the day they were imported as the day they were edited.
 * A key whose value is no time is passed over for the next one.
 *
 * Only read. What the app writes back is its own `created` and `updated`, and
 * only when one changes (`writeFrontmatter`); the keys another tool wrote are
 * left as they are.
 */
export const readPassageTimes = (frontmatter: string | null): PassageTimes => {
	const recovered = recover(frontmatter);
	return recovered === undefined ? {} : timesOf(recovered);
};

const timesOf = ({ record }: Recovered): PassageTimes => {
	const created = firstTime(record, CREATED_KEYS);
	const updated = firstTime(record, UPDATED_KEYS) ?? created;
	return defined({ created, updated });
};

/**
 * `readFrontmatter` and `readPassageTimes` together, from one parse of the
 * block: what reading a passage file asks of it, on every passage a pull or an
 * import brings in.
 */
export const readPassageMetadata = (
	frontmatter: string | null
): Readonly<{ fields: PassageFrontmatter; times: PassageTimes }> => {
	const recovered = recover(frontmatter);
	return recovered === undefined
		? { fields: {}, times: {} }
		: { fields: fieldsOf(recovered), times: timesOf(recovered) };
};
