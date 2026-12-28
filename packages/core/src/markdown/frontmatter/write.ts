import {
	Document,
	isAlias,
	isCollection,
	isDocument,
	isMap,
	isNode,
	isScalar,
	type Node,
	parseDocument,
	type Scalar,
	type ToStringOptions,
} from 'yaml';

import { toLf } from '../lineEndings.js';
import { readTime } from '../time.js';
import { asString, asTags, type PassageFrontmatter } from './read.js';
import {
	DOCUMENT_END,
	EXPLICIT_DOCUMENT,
	FENCE,
	namesMetadata,
	WRITTEN_KEYS,
	yamlOf,
} from './split.js';

// docs/ARCHITECTURE.md#frontmatter-ids
const declinedId = (yaml: string, doc: Document): Readonly<{ source?: string }> | undefined => {
	const found = doc.get('id', true);
	const node = isAlias(found) ? found.resolve(doc) : found;
	if (node === undefined) return undefined;
	if (!isScalar(node)) return {};
	if (node.value === null || typeof node.value === 'string') return undefined;
	return node.range ? { source: yaml.slice(node.range[0], node.range[1]) } : {};
};

const withIdSpelled = (written: string, source: string): string => {
	const node = parseDocument(written).get('id', true);
	if (!isScalar(node) || !node.range) return written;
	return `${written.slice(0, node.range[0])}${source}${written.slice(node.range[1])}`;
};

type KnownKey = (typeof WRITTEN_KEYS)[number];

const isTime = (value: string | undefined): value is string =>
	value !== undefined && readTime(value) !== undefined;

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
	a.length === b.length && a.every((item, index) => item === b[index]);

type Value = PassageFrontmatter[keyof PassageFrontmatter];

const isList = (value: Value): value is string[] => Array.isArray(value);

// docs/ARCHITECTURE.md#frontmatter-writing
const WRITE_OPTIONS: ToStringOptions = { lineWidth: 0 };

const recordOf = (doc: Document): Record<string, unknown> | undefined => {
	try {
		const data: unknown = doc.toJS();
		if (data === null || data === undefined) return {};
		return typeof data === 'object' && !Array.isArray(data)
			? (data as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
};

const meaningOf = (yaml: string): string | undefined => {
	try {
		const doc = parseDocument(yaml);
		return doc.errors.length > 0 ? undefined : JSON.stringify(doc.toJS());
	} catch {
		return undefined;
	}
};

const stringified = (doc: Document): string | undefined => {
	try {
		return doc.toString(WRITE_OPTIONS);
	} catch {
		return undefined;
	}
};

const changes = (
	key: KnownKey,
	value: Value,
	doc: Document,
	record: Record<string, unknown>
): boolean => {
	if (value === undefined) return doc.has(key);
	const current = record[key];
	if (current === undefined || current === null) return true;
	if (typeof value === 'number') return current !== value;
	if (isList(value)) return !sameList(asTags(current) ?? [], value);
	if (typeof value !== 'string') return JSON.stringify(current) !== JSON.stringify(value);

	if (key === 'created') return false;
	const read = asString(current);
	if (read === value) return false;
	return !(key === 'updated' && isTime(read) && readTime(read) === readTime(value));
};

interface Span {
	readonly key: unknown;
	readonly start: number;
	readonly end: number;
	readonly ownEnd: number;
}

const isValueless = (node: unknown): node is Scalar =>
	isScalar(node) &&
	node.range !== null &&
	node.range !== undefined &&
	node.range[0] === node.range[1];

const lineEndFrom = (yaml: string, at: number): number => {
	if (at > 0 && yaml[at - 1] === '\n') return at;
	const next = yaml.indexOf('\n', at);
	return next === -1 ? yaml.length : next + 1;
};

const spansOf = (yaml: string, doc: Document): readonly Span[] | undefined => {
	const map = doc.contents;
	if (!isMap(map) || map.flow === true || map.items.length === 0) return undefined;
	const spans = map.items.map(({ key, value }): Span | undefined => {
		if (!isScalar(key) || !isNode(value)) return undefined;
		const start = key.range?.[0];
		const end = value.range?.[2];
		if (start === undefined || end === undefined) return undefined;
		if (start > 0 && yaml[start - 1] !== '\n') return undefined;
		const lineEnd = lineEndFrom(yaml, end);
		return {
			key: key.value,
			start,
			end: lineEnd,
			ownEnd: isValueless(value) ? lineEndFrom(yaml, value.range?.[1] ?? end) : lineEnd,
		};
	});
	return spans.every((span) => span !== undefined) ? spans : undefined;
};

interface Splice {
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

const spliced = (
	source: string,
	written: string,
	changed: readonly KnownKey[]
): string | undefined => {
	const from = spansOf(source, parseDocument(source));
	const target = parseDocument(written);
	const emptied = isMap(target.contents) && target.contents.items.length === 0;
	const to = emptied ? [] : spansOf(written, target);
	if (from === undefined || to === undefined) return undefined;

	const lineOf = (key: unknown): string => {
		const span = to.find((each) => each.key === key);
		return span === undefined ? '' : written.slice(span.start, span.ownEnd);
	};
	const replaced = from
		.filter((span) => changed.some((key) => key === span.key))
		.map((span): Splice => ({ start: span.start, end: span.ownEnd, text: lineOf(span.key) }));
	const last = Math.max(...from.map((span) => span.end));
	const added = changed
		.filter((key) => !from.some((span) => span.key === key))
		.map(lineOf)
		.join('');

	const result = [...replaced, { start: last, end: last, text: added }]
		.sort((a, b) => b.start - a.start)
		.reduce(
			(text, { start, end, text: line }) =>
				`${text.slice(0, start)}${line}${text.slice(end)}`,
			source
		);

	const whole = emptied ? `${result}{}\n` : result;
	const meaning = meaningOf(whole);
	return meaning !== undefined && meaning === meaningOf(written) ? whole : undefined;
};

const ownComment = (yaml: string, node: Node): string | null | undefined => {
	if (!isValueless(node) || typeof node.comment !== 'string') return node.comment;
	const [, valueEnd, nodeEnd] = node.range ?? [0, 0, 0];
	return yaml.slice(valueEnd, nodeEnd).startsWith('\n')
		? null
		: (node.comment.split('\n')[0] ?? null);
};

const commentsFor = (yaml: string, old: Node, now: Node): Partial<Node> => {
	const comment = ownComment(yaml, old);
	if (!isCollection(now)) {
		return {
			comment,
			commentBefore: old.commentBefore,
			spaceBefore: isValueless(old) ? false : old.spaceBefore,
		};
	}
	const above = [old.commentBefore, comment].filter(
		(each): each is string => typeof each === 'string' && each !== ''
	);
	return { commentBefore: above.length > 0 ? above.join('\n') : undefined };
};

const nodeFor = (doc: Document, key: KnownKey, value: Value): unknown => {
	if (typeof value === 'string') return value;
	const node = doc.createNode(value);
	if (key === 'progress' && isMap(node)) {
		node.items.forEach(({ value: entry }) => {
			// eslint-disable-next-line functional/immutable-data -- a node createNode just made, and this function's to shape
			if (isMap(entry)) entry.flow = true;
		});
	}
	return node;
};

const apply = (doc: Document, yaml: string, key: KnownKey, value: Value): void => {
	if (value === undefined) {
		doc.delete(key);
		return;
	}
	const old = doc.get(key, true);
	doc.set(key, nodeFor(doc, key, value));
	const now = doc.get(key, true);
	if (!isNode(old) || !isNode(now)) return;
	// eslint-disable-next-line functional/immutable-data -- the document is yaml's to mutate, as set and delete already do
	Object.assign(now, commentsFor(yaml, old, now));
};

const isAnchored = (doc: Document, key: KnownKey): boolean => {
	const node = doc.get(key, true);
	return (isScalar(node) || isCollection(node)) && node.anchor !== undefined;
};

/**
 * Can this block be edited, or only read?
 *
 * `writeFrontmatter` will not rewrite YAML the parser had to recover from —
 * rewriting a guess would put words in the user's file — so it hands the block
 * back unchanged and the patch is dropped. That is the right refusal and the
 * wrong silence: the app takes the rename, the file does not, and the next pull
 * reads the old title back over it. The note ends up with a filename saying one
 * thing and a title saying another, permanently, with nothing to explain it.
 *
 * So callers that are about to write metadata can ask first, and say so. A
 * practice pass asks before it is recorded: one that cannot be written is
 * told to the user, never dropped without a word (docs/ARCHITECTURE.md §3).
 */
export const frontmatterIsEditable = (frontmatter: string | null): boolean => {
	if (frontmatter === null || frontmatter.trim() === '') return true;
	try {
		const doc = parseDocument(toLf(yamlOf(frontmatter)));
		return doc.errors.length === 0 && isMap(doc.contents);
	} catch {
		return false;
	}
};

/**
 * Apply a patch to frontmatter. A key set to `undefined` is removed.
 * Unparseable YAML is never rewritten — doing so would destroy whatever the
 * user meant by it — so the patch is dropped and the raw text kept.
 *
 * Only the keys whose value the patch actually changes (`changes`) are written.
 * Everything else keeps the characters the file had, and that is done by never
 * writing it rather than by writing it carefully: the changed pairs are
 * stringified, and their lines alone are spliced into the text that was there.
 * The other way round was tried first, for `id` only — stringify the whole
 * document, then put the user's `0123` back where `yaml` had written `123` —
 * and it does not generalize, because a stringifier has an opinion about every
 * scalar it meets. `zip: 02134` came back as `2134`, `0x1F` as `31`,
 * `12345678901234567890` short of its last digits, `[a, b]` as `[ a, b ]`, and
 * that is a list that only grows. Text that is never handed to the stringifier
 * cannot be respelled by it, and that needs no list.
 *
 * So a patch that changes nothing returns its input, byte for byte.
 *
 * The exception is a block whose pairs do not sit one to a line at the left
 * margin (`spansOf`). No tool writes frontmatter that way; one that turns up is
 * stringified whole, as every block used to be, with a declined `id` spelled
 * back in. So is one where the splice would not mean what the patch means.
 *
 * Nothing here throws. A block `yaml` cannot evaluate or cannot write (an alias
 * above its anchor, an anchor the patch would take away) is handed back as it
 * came, like one that does not parse.
 */
export const writeFrontmatter = (frontmatter: string | null, patch: PassageFrontmatter): string => {
	const entries = WRITTEN_KEYS.filter((key) => key in patch).map(
		(key) => [key, patch[key]] as const
	);

	if (frontmatter === null || frontmatter.trim() === '') {
		const seed = entries.filter(([, value]) => value !== undefined);
		if (seed.length === 0) return '';
		const fresh = new Document({});
		seed.forEach(([key, value]) => {
			fresh.set(key, nodeFor(fresh, key, value));
		});
		return fresh.toString(WRITE_OPTIONS);
	}

	const inner = toLf(yamlOf(frontmatter));
	const yaml = inner.endsWith('\n') ? inner : `${inner}\n`;
	const doc = parseDocument(yaml);
	if (!isDocument(doc) || doc.errors.length > 0) return frontmatter;

	const record = recordOf(doc);
	if (record === undefined) return frontmatter;

	const own = declinedId(yaml, doc);
	const keepsOwnId = own !== undefined && patch.id !== undefined;
	const changed = entries
		.filter(([key]) => !(key === 'id' && keepsOwnId))
		.filter(([key, value]) => changes(key, value, doc, record));
	if (changed.length === 0) return frontmatter;
	if (changed.some(([key]) => isAnchored(doc, key))) return frontmatter;

	changed.forEach(([key, value]) => apply(doc, yaml, key, value));

	const whole = stringified(doc);
	if (whole === undefined) return frontmatter;
	const stillThere = keepsOwnId || !('id' in patch);
	const keys = changed.map(([key]) => key);
	const written =
		spliced(yaml, whole, keys) ??
		(own?.source !== undefined && stillThere ? withIdSpelled(whole, own.source) : whole);
	return EXPLICIT_DOCUMENT.test(frontmatter) && namesMetadata(recordOf(doc) ?? {})
		? `${FENCE}\n${written}${DOCUMENT_END}\n`
		: written;
};
