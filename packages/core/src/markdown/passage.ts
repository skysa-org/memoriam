import {
	joinFrontmatter,
	type PassageFrontmatter,
	type ProgressBlock,
	readPassageMetadata,
	splitFrontmatter,
	writeFrontmatter,
} from './frontmatter/index.js';
import { firstLineEnding, withLineEnding } from './lineEndings.js';
import { deriveTitle } from './title.js';

/**
 * A passage's file, read into its parts. The markdown string is the only source
 * of truth; this is a view of it, not a replacement. Reading a file never
 * changes it — `parsePassageFile` adds nothing and normalizes nothing, so a
 * passage written elsewhere keeps its own formatting until someone actually
 * edits it. See docs/ARCHITECTURE.md §3.
 */
export interface ParsedPassageFile {
	/** `id` from frontmatter. Absent for a file written by another tool. */
	id?: string;
	title: string;
	/** Where the words are from, where the file says. */
	source?: string;
	/** Markdown with the frontmatter block removed: the passage itself. */
	body: string;
	/** Raw YAML between the fences, or null when the file had none. */
	frontmatter: string | null;
	/** When the passage was added, as an instant, where the file says (`readPassageTimes`). */
	createdAt?: number;
	/** When it was last edited, or else added, where the file says. */
	updatedAt?: number;
	tags: string[];
	/** The chunker its progress is keyed by, where the file names one. */
	chunker?: number;
	/** The `progress` mapping as the file has it, for `progress/codec.ts` to read. */
	progress?: ProgressBlock;
}

export interface ParsePassageFileOptions {
	/** Used to derive a title when the file has no `title`. */
	filename?: string;
}

export const parsePassageFile = (
	text: string,
	options: ParsePassageFileOptions = {}
): ParsedPassageFile => {
	const { frontmatter, body } = splitFrontmatter(text);
	const { fields, times } = readPassageMetadata(frontmatter);

	return {
		...(fields.id === undefined ? {} : { id: fields.id }),
		...(fields.source === undefined ? {} : { source: fields.source }),
		...(times.created === undefined ? {} : { createdAt: times.created }),
		...(times.updated === undefined ? {} : { updatedAt: times.updated }),
		...(fields.chunker === undefined ? {} : { chunker: fields.chunker }),
		...(fields.progress === undefined ? {} : { progress: fields.progress }),
		title: deriveTitle({ frontmatterTitle: fields.title, filename: options.filename }),
		body,
		frontmatter,
		tags: fields.tags ?? [],
	};
};

export interface SerializePassageFileInput {
	/** The file's existing frontmatter, so unknown keys and comments survive. */
	frontmatter: string | null;
	body: string;
	/** Fields to write. Anything omitted is left as it was. */
	metadata: PassageFrontmatter;
}

const OPENS_BLANK = /^(?:\r\n|\n|\r)/;

/**
 * Write a passage back to a file. The app adds frontmatter on first write; on
 * every write after that it edits the block in place, so keys it does not
 * understand are preserved (docs/ARCHITECTURE.md#line-endings).
 */
export const serializePassageFile = (input: SerializePassageFileInput): string => {
	const yaml = writeFrontmatter(input.frontmatter, input.metadata);
	if (yaml === '') return input.body;

	const ending = firstLineEnding(input.body) ?? firstLineEnding(input.frontmatter ?? '') ?? '\n';

	const separator = input.frontmatter === null && !OPENS_BLANK.test(input.body) ? ending : '';

	return withLineEnding(joinFrontmatter(yaml, ''), ending) + separator + input.body;
};
