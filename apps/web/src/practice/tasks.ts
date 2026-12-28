import {
	type ChunkedPassage,
	hideWords,
	isLearned,
	linkSpan,
	MAX_LEVEL,
	type PastPass,
	type Progress,
	RUN_WORDS,
	runSpan,
	type Shown,
	type Span,
	type Step,
} from '@memoriam/core';

/**
 * A pass of a session: what the plan says, then what the session adds as it goes,
 * a link pass after a new chunk, relearning after a lapse, and the section runs.
 */
export type Task =
	| Readonly<{ kind: 'learn' | 'relearn'; id: string; chunk: number; level?: number }>
	| Readonly<{ kind: 'review'; id: string; chunk: number }>
	| Readonly<{ kind: 'link' | 'run'; id: string; span: Span }>;

/** The plan's steps, a review of several chunks a task for each. */
export const tasksOf = (steps: readonly Step[]): Task[] =>
	steps.flatMap((step): Task[] =>
		step.kind === 'review'
			? step.chunks.map((chunk) => ({ kind: 'review', id: step.id, chunk }))
			: [step]
	);

const spanOf = (task: Task, chunked: ChunkedPassage): Span | undefined =>
	'span' in task ? task.span : chunked.chunks[task.chunk];

/** A chunk forgotten at review, relearned once the reviews still to come are done. */
export const withRelearning = (queue: readonly Task[], task: Task): Task[] => {
	const after = queue.findIndex((each) => each.kind !== 'review');
	return after === -1
		? [...queue, task]
		: [...queue.slice(0, after), task, ...queue.slice(after)];
};

/**
 * The link pass after a chunk is learned, if the chunk before it in its section
 * is learned too: the seam between them, practiced once.
 */
export const linkAfter = (
	id: string,
	chunked: ChunkedPassage,
	progress: Progress,
	chunk: number
): Task | undefined => {
	const before = chunked.chunks[chunk - 1];
	const span = linkSpan(chunked, chunk);
	if (span === undefined || !isLearned(progress.chunks.get(before?.key ?? ''))) return undefined;
	return { kind: 'link', id, span };
};

/**
 * Runs through each section a chunk was learned in this session, up to the
 * last chunk learned there; none where that would be the chunk alone.
 */
export const runsAfter = (
	learned: readonly Readonly<{ id: string; chunk: number }>[],
	chunkedOf: (id: string) => ChunkedPassage | undefined
): Task[] => {
	const last = learned.reduce<ReadonlyMap<string, Readonly<{ id: string; chunk: number }>>>(
		(found, each) => {
			const section = chunkedOf(each.id)?.chunks[each.chunk]?.section;
			const key = `${each.id}#${String(section)}`;
			const kept = found.get(key);
			return kept !== undefined && kept.chunk >= each.chunk
				? found
				: new Map(found).set(key, each);
		},
		new Map()
	);
	return [...last.values()].flatMap(({ id, chunk }): Task[] => {
		const chunked = chunkedOf(id);
		const own = chunked?.chunks[chunk];
		const span = chunked === undefined ? undefined : runSpan(chunked, chunk);
		if (span === undefined || own === undefined || span.start === own.start) return [];
		return [{ kind: 'run', id, span }];
	});
};

/** A whole passage as runs, section by section, each no longer than a run goes. */
export const runThrough = (id: string, chunked: ChunkedPassage, window = RUN_WORDS): Task[] =>
	chunked.chunks
		.reduce<Span[]>((spans, chunk, at) => {
			const open = spans.at(-1);
			const sameSection = chunked.chunks[at - 1]?.section === chunk.section;
			if (open !== undefined && sameSection && chunk.end - open.start <= window) {
				return [...spans.slice(0, -1), { start: open.start, end: chunk.end }];
			}
			return [...spans, { start: chunk.start, end: chunk.end }];
		}, [])
		.map((span) => ({ kind: 'run', id, span }));

/** A pass over a task's words: how far they have faded, and which are hidden. */
export interface Pass {
	readonly task: Task;
	readonly span: Span;
	readonly level: number;
	/** This session's passes over the task, for which words take their turn. */
	readonly history: readonly PastPass[];
	readonly shown: readonly Shown[];
}

const seed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** The next pass at a task: at `level`, or the chunk's own; bare, for all but learning. */
export const passAt = (
	task: Task,
	chunked: ChunkedPassage,
	progress: Progress,
	history: readonly PastPass[] = [],
	level?: number
): Pass | undefined => {
	const span = spanOf(task, chunked);
	if (span === undefined) return undefined;
	const count = span.end - span.start;
	if (task.kind !== 'learn' && task.kind !== 'relearn') {
		return {
			task,
			span,
			level: MAX_LEVEL,
			history,
			shown: hideWords(count, { level: MAX_LEVEL, seed: 0, history: [] }),
		};
	}
	const entry = progress.chunks.get(chunked.chunks[task.chunk]?.key ?? '');
	const at = level ?? task.level ?? entry?.level ?? 0;
	return {
		task,
		span,
		level: at,
		history,
		shown: hideWords(count, { level: at, seed: seed(), history, misses: entry?.misses ?? [] }),
	};
};
