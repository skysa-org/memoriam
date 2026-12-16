import {
	type ChunkProgress,
	daysBetween,
	fade,
	type Faded,
	type Grade,
	grade,
	hesitationThreshold,
	isTyped,
	LAPSE_LEVEL,
	learningPass,
	localDay,
	MAX_LEVEL,
	QWERTY,
	reviewed,
	summarize,
	type WordResult,
} from '@memoriam/core';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	type PointerEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react';

import { Icon } from '../components/Icon.js';
import { type Notices, useNotices } from '../components/Notices.js';
import { COARSE_POINTER, useMediaQuery } from '../components/ui/layout.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import type { MemoriamDatabase } from '../store/db.js';
import { deviceId } from '../store/device.js';
import { recordPass, recordPractice, usualPace } from '../store/practice.js';
import type { Readied } from '../store/schedule.js';
import type { Settings } from '../store/settings.js';
import { ChunkView } from './ChunkView.js';
import { LetterCapture } from './LetterCapture.js';
import { chunkLines, contextBefore } from './plan.js';
import { linkAfter, type Pass, passAt, runsAfter, type Task, withRelearning } from './tasks.js';
import { createTypingSession, type SendContext } from './typingSession.js';

/**
 * A session of practice, pass after pass as its tasks say (docs/ARCHITECTURE.md
 * §4, §5): a chunk learnt goes up the ladder until a clean pass at the top, and
 * is joined to the one before; a chunk reviewed is graded, and relearnt if it
 * was forgotten; and each section learnt in is run through at the end. One
 * input keeps the focus throughout, so a phone's keyboard stays up from Start
 * to the end. Each pass is recorded as it ends.
 */

type Learnt = Readonly<{ id: string; chunk: number }>;

interface Run {
	readonly pass: Pass | undefined;
	readonly queue: readonly Task[];
	/** New chunks learnt this session, for the runs at its end. */
	readonly learnt: readonly Learnt[];
	readonly ranRuns: boolean;
	readonly reviewed: number;
	/** Runs through a section, and of those, runs without a miss. */
	readonly runs: number;
	readonly cleanRuns: number;
	/** Counts passes, so each is recorded once. */
	readonly count: number;
}

export type Tally = Readonly<{
	learnt: number;
	reviewed: number;
	runs: number;
	cleanRuns: number;
}>;

const tallyOf = (run: Run): Tally => ({
	learnt: run.learnt.length,
	reviewed: run.reviewed,
	runs: run.runs,
	cleanRuns: run.cleanRuns,
});

type Found = Readonly<{ pass: Pass; rest: readonly Task[] }>;

/** The first task in `queue` there is a pass for, and those after it. */
const firstPass = (
	queue: readonly Task[],
	passages: ReadonlyMap<string, Readied>,
	from = 0
): Found | undefined => {
	const task = queue[from];
	if (task === undefined) return undefined;
	const owner = passages.get(task.id);
	const pass = owner && passAt(task, owner.chunked, owner.progress);
	return pass === undefined
		? firstPass(queue, passages, from + 1)
		: { pass, rest: queue.slice(from + 1) };
};

/** What comes of a learning pass. */
const nextStep = (
	faded: Faded,
	level: number,
	relearning: boolean
):
	| 'practice.learnt'
	| 'session.relearnt'
	| 'practice.harder'
	| 'practice.easier'
	| 'practice.again' => {
	if (faded.learnt) return relearning ? 'session.relearnt' : 'practice.learnt';
	if (faded.level === level) return 'practice.again';
	return `practice.${faded.level > level ? 'harder' : 'easier'}`;
};

/** What follows a pass: the same task again, or on with the queue. */
type After = Readonly<{ queue: readonly Task[]; again?: Pass; more?: Partial<Run> }>;

const after = (
	pass: Pass,
	passage: Readied,
	ended: Readonly<{
		faded: Faded | undefined;
		graded: Grade | undefined;
		missed: readonly boolean[];
	}>,
	run: Run
): After | undefined => {
	const { task } = pass;
	if (task.kind === 'review') {
		// Forgotten: learnt again once the reviews still to come are done,
		// from where a lapse leaves it.
		const queue =
			ended.graded === 'again'
				? withRelearning(run.queue, {
						kind: 'relearn',
						id: task.id,
						chunk: task.chunk,
						level: LAPSE_LEVEL,
					})
				: run.queue;
		return { queue, more: { reviewed: run.reviewed + 1 } };
	}
	if (task.kind === 'run') {
		const clean = ended.missed.every((missed) => !missed);
		return {
			queue: run.queue,
			more: { runs: run.runs + 1, cleanRuns: run.cleanRuns + (clean ? 1 : 0) },
		};
	}
	if ('span' in task) return { queue: run.queue };
	const { faded } = ended;
	if (faded === undefined) return undefined;
	if (!faded.learnt) {
		const history = [
			...pass.history,
			{ hidden: pass.shown.map((each) => each !== 'word'), missed: ended.missed },
		];
		const again = passAt(task, passage.chunked, passage.progress, history, faded.level);
		return again && { queue: run.queue, again };
	}
	if (task.kind === 'relearn') return { queue: run.queue };
	const link = linkAfter(task.id, passage.chunked, passage.progress, task.chunk);
	return {
		queue: link === undefined ? run.queue : [link, ...run.queue],
		more: { learnt: [...run.learnt, { id: task.id, chunk: task.chunk }] },
	};
};

/** What the pass is, and how far the chunk has faded, if it is being learnt. */
const where = (pass: Pass, parts: number) => {
	const { task } = pass;
	return (
		<p className="practice-where">
			<span>
				{'chunk' in task
					? t(`session.where.${task.kind}`, { at: task.chunk + 1, count: parts })
					: t(`session.where.${task.kind}`)}
			</span>
			{(task.kind === 'learn' || task.kind === 'relearn') && (
				<span
					className="practice-level"
					role="img"
					aria-label={t('practice.level', { level: pass.level, top: MAX_LEVEL })}
				>
					{Array.from({ length: MAX_LEVEL + 1 }, (_, n) => (
						<span key={n} className={n <= pass.level ? 'reached' : undefined} />
					))}
				</span>
			)}
		</p>
	);
};

/** Keep the typing input focused when a practice control is pressed. */
const keepFocus = (event: PointerEvent) => {
	event.preventDefault();
};

const PracticeButton = ({
	action,
	onClick,
}: Readonly<{ action: 'start' | 'hint' | 'continue'; onClick: () => void }>) => (
	<button
		type="button"
		className={action === 'hint' ? 'button' : 'button primary'}
		onPointerDown={action === 'start' ? undefined : keepFocus}
		onClick={onClick}
	>
		{action === 'hint' && <Icon name="hint" />}
		{t(`practice.${action}`)}
	</button>
);

/** The next step after a learning pass or review. */
const passFeedback = (
	pass: Pass,
	faded: Faded | undefined,
	graded: Grade | undefined,
	due: string | undefined
) => {
	const { kind } = pass.task;
	if (kind === 'review') {
		if (graded === 'again') return <p>{t('session.forgot')}</p>;
		return due === undefined ? null : (
			<p>{t('session.nextReview', { count: daysBetween(localDay(new Date()), due) })}</p>
		);
	}
	if (faded === undefined || (kind !== 'learn' && kind !== 'relearn')) return null;
	return (
		<p className={faded.learnt ? 'practice-learnt' : undefined}>
			{faded.learnt && <Icon name="check" />}
			{t(nextStep(faded, pass.level, kind === 'relearn'))}
		</p>
	);
};

const contextOf = (
	options: SendContext['options'],
	pass: Pass | undefined,
	passage: Readied | undefined
): SendContext => ({
	options,
	spanStart: pass?.span.start ?? 0,
	words: passage?.chunked.words,
});

const gradeOf = (summary: ReturnType<typeof summarize>, pace: number | undefined) =>
	grade(summary, { review: true, ...(pace === undefined ? {} : { usualMs: pace }) });

const recordFinishedPass = async ({
	db,
	pass,
	passage,
	count,
	results,
	usualMs,
	settings,
	notices,
	onSaved,
}: Readonly<{
	db: MemoriamDatabase;
	pass: Pass;
	passage: Readied;
	count: number;
	results: readonly WordResult[];
	usualMs: number | undefined;
	settings: Settings;
	notices: Notices;
	onSaved: (saved: Readonly<{ count: number; progress: ChunkProgress }>) => void;
}>) => {
	const summary = summarize(results);
	const graded = gradeOf(summary, usualMs);
	const now = new Date();
	const { task } = pass;
	const activity = {
		words: results.length,
		passes: 1,
		reviews: task.kind === 'review' ? 1 : 0,
		ms: results.reduce((sum, each) => sum + each.ms, 0),
	};
	const device = await deviceId(db);
	if ('span' in task) {
		if (!(await recordPractice(db, { activity, device }, {}, now))) {
			notices.tell(t('practice.noActivity'));
		}
		return;
	}
	const pace = summary.missed === 0 ? summary.medianMs : undefined;
	const result = await recordPass(
		db,
		{
			id: passage.id,
			key: passage.chunked.chunks[task.chunk]?.key ?? '',
			update: (before) =>
				task.kind === 'review' && before !== undefined
					? reviewed(before, graded, now, settings)
					: learningPass(before, results, now).progress,
			activity,
			device,
			...(pace === undefined ? {} : { pace }),
		},
		{},
		now
	);
	if (!result.ok) {
		notices.tell(t(`practice.unsaved.${result.reason}`));
		return;
	}
	onSaved({ count, progress: result.progress });
	if (!result.activity) notices.tell(t('practice.noActivity'));
};

export const Session = ({
	tasks,
	passages,
	settings,
	stop,
	finished,
	onFinish,
}: Readonly<{
	/** What the session was given to do; read once, as it starts. */
	tasks: readonly Task[];
	/** Every passage a task may be in, live. */
	passages: ReadonlyMap<string, Readied>;
	settings: Settings;
	/** The way out, at the top of the screen. */
	stop: ReactNode;
	/** What is shown once every task is done. */
	finished: (tally: Tally) => ReactNode;
	/** Told once, as the last task is done. */
	onFinish?: (tally: Tally) => void;
}>) => {
	const db = useDb();
	const [run, setRun] = useState<Run>(() => {
		const opening = firstPass(tasks, passages);
		return {
			pass: opening?.pass,
			queue: opening?.rest ?? [],
			learnt: [],
			ranRuns: false,
			reviewed: 0,
			runs: 0,
			cleanRuns: 0,
			count: 0,
		};
	});
	const { count, pass, queue } = run;
	const passage = pass === undefined ? undefined : passages.get(pass.task.id);
	const pace = useLiveQuery(() => usualPace(db), [db]);
	const touch = useMediaQuery(COARSE_POINTER);
	const options = {
		hesitationMs: hesitationThreshold(pace),
		...(touch && settings.slips ? { neighbours: QWERTY } : {}),
	};
	const [session] = useState(createTypingSession);
	const { typing: state, message } = useSyncExternalStore(session.subscribe, session.get);
	const context = contextOf(options, pass, passage);
	const [saved, setSaved] = useState<Readonly<{ count: number; progress: ChunkProgress }>>();
	const input = useRef<HTMLInputElement>(null);
	const notices = useNotices();

	const { results } = state;
	const started = count > 0;
	const done = state.keys.length > 0 && isTyped(state);
	const summary = done ? summarize(results) : undefined;
	const faded =
		summary === undefined || pass === undefined ? undefined : fade(pass.level, summary);
	const graded = summary === undefined ? undefined : gradeOf(summary, pace);

	// The clock, for hints.
	useEffect(() => {
		if (!started || done) return undefined;
		const timer = window.setInterval(() => {
			session.send([{ type: 'tick', at: performance.now() }], context);
		}, 250);
		return () => {
			window.clearInterval(timer);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps -- the clock restarts as each pass starts and ends, and sends with that pass’s context
	}, [started, done]);

	const focus = () => {
		input.current?.focus();
	};

	// The input has the focus from the start, so the first pass can be begun by
	// typing its first letter (docs/ARCHITECTURE.md §4, "Typing").
	useEffect(() => {
		input.current?.focus();
	}, []);

	/** Start a pass: the input keeps the focus, and the clock starts. */
	const begin = (
		next: Pass,
		queue: readonly Task[],
		more: Partial<Run> = {},
		startAt?: number
	) => {
		focus();
		const nextCount = session.get().count + 1;
		setRun((current) => ({
			...current,
			...more,
			pass: next,
			queue,
			count: nextCount,
		}));
		const words = passages.get(next.task.id)?.chunked.words;
		const keys = words?.slice(next.span.start, next.span.end).map((word) => word.key) ?? [];
		// eslint-disable-next-line react-hooks/purity -- begin runs only in event handlers, which the compiler cannot tell through session.start
		session.start(next, nextCount, keys, startAt ?? performance.now());
	};

	const press = (pressed: readonly string[], at: number) => {
		const { before, after } = session.send(
			pressed.map((key) => ({ type: 'key', key, at })),
			context
		);
		if (isTyped(before) || !isTyped(after) || after.keys.length === 0) return;
		const typed = session.get();
		const owner = typed.pass && passages.get(typed.pass.task.id);
		if (typed.pass === undefined || owner === undefined) return;
		void recordFinishedPass({
			db,
			pass: typed.pass,
			passage: owner,
			count: typed.count,
			results: after.results,
			usualMs: pace,
			settings,
			notices,
			onSaved: setSaved,
		});
	};

	/** On to the next pass; when the queue is spent, try the section runs. */
	const proceed = () => {
		if (pass === undefined || passage === undefined || summary === undefined) return;
		const missed = results.map((result) => result.missed);
		const next = after(pass, passage, { faded, graded, missed }, run);
		if (next === undefined) return;
		if (next.again !== undefined) {
			begin(next.again, next.queue);
			return;
		}
		const fromQueue = firstPass(next.queue, passages);
		const found =
			fromQueue ??
			(run.ranRuns
				? undefined
				: firstPass(
						runsAfter(
							next.more?.learnt ?? run.learnt,
							(id) => passages.get(id)?.chunked
						),
						passages
					));
		const changes = { ...next.more, ranRuns: run.ranRuns || fromQueue === undefined };
		if (found === undefined) {
			const ended = { ...run, ...changes, pass: undefined, queue: [] };
			setRun(ended);
			onFinish?.(tallyOf(ended));
			return;
		}
		begin(found.pass, found.rest, changes);
	};

	if (pass === undefined || passage === undefined) {
		return <>{finished(tallyOf(run))}</>;
	}

	const { chunked } = passage;
	const { start } = pass.span;
	const due = saved?.count === count ? saved.progress.due : undefined;
	const onEnter = () => {
		if (done) {
			proceed();
			return;
		}
		if (!started) begin(pass, queue);
	};
	const action = done ? 'continue' : started ? 'hint' : 'start';
	const button = (
		<PracticeButton
			action={action}
			onClick={
				action === 'hint'
					? () => {
							session.send([{ type: 'hint', at: performance.now() }], context);
						}
					: onEnter
			}
		/>
	);

	return (
		<main className="screen practice">
			<header className="screen-header">
				{stop}
				<h1>{passage.title}</h1>
				<span className="practice-left">
					{t('session.left', { count: queue.length + 1 })}
				</span>
			</header>
			{where(pass, chunked.chunks.length)}
			<p className="practice-context">{contextBefore(chunked, start, passage.title)}</p>
			<div className="practice-stage">
				<LetterCapture
					inputRef={input}
					label={t('practice.capture')}
					onKeys={(pressed, at) => {
						if (done) return;
						// The first letter typed begins the first pass, and counts in it.
						if (!started) begin(pass, queue, {}, at);
						press(pressed, at);
					}}
					onEnter={onEnter}
				/>
				<ChunkView
					lines={chunkLines(chunked, pass.span)}
					start={start}
					shown={pass.shown}
					typing={state}
					label={t('practice.chunk')}
					onTap={focus}
				/>
				<p className="practice-hint" aria-live="polite" aria-atomic="true">
					{message}
				</p>
			</div>
			{!done && (
				<div className="practice-actions">
					{!started && <p className="practice-hint">{t('practice.how')}</p>}
					{button}
				</div>
			)}
			{summary !== undefined && (
				<div className="practice-outcome" role="status">
					<p>
						{t('practice.recalled', {
							recalled: summary.words - summary.missed,
							count: summary.words,
						})}
					</p>
					{passFeedback(pass, faded, graded, due)}
					{button}
				</div>
			)}
		</main>
	);
};
