import { isLearned, localDay, planDay } from '@memoriam/core';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { Icon } from '../components/Icon.js';
import { MissingPassage } from '../components/MissingPassage.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { t } from '../i18n/t.js';
import { Finished } from '../practice/Finished.js';
import { Session, type Tally } from '../practice/Session.js';
import { runThrough, type Task, tasksOf } from '../practice/tasks.js';
import { useDb } from '../store/database.js';
import { usePassage } from '../store/hooks.js';
import { recordBadges } from '../store/rewards.js';
import { type Readied, readied } from '../store/schedule.js';
import { type Settings, useSettings } from '../store/settings.js';

const planned = (passage: Readied | undefined): Task[] => {
	if (passage === undefined) return [];
	const now = new Date();
	return tasksOf(
		planDay([passage], { now, today: localDay(now), newWords: Infinity, startedToday: 0 })
	);
};

const PassagePractice = ({
	id,
	title,
	passage,
	settings,
}: Readonly<{ id: string; title: string; passage: Readied | undefined; settings: Settings }>) => {
	const db = useDb();
	const [tasks, setTasks] = useState<readonly Task[]>(() => planned(passage));
	const [round, setRound] = useState(0);
	const through = round > 0;
	const perfect = (tally: Tally): boolean =>
		through && tally.runs === tasks.length && tally.cleanRuns === tally.runs;
	const chunks = passage?.chunked.chunks ?? [];
	const allLearned =
		passage !== undefined &&
		chunks.length > 0 &&
		chunks.every((chunk) => isLearned(passage.progress.chunks.get(chunk.key)));
	const message = (() => {
		if (allLearned) return t('practice.allLearned');
		return chunks.length === 0 ? t('practice.nothing') : t('session.done');
	})();

	const ending = (tally?: Tally) => (
		<Finished
			title={title}
			tally={tally}
			message={message}
			note={
				tally !== undefined &&
				perfect(tally) &&
				!settings.quiet && (
					<p className="practice-learned">
						<Icon name="check" />
						{t('session.perfect')}
					</p>
				)
			}
		>
			{allLearned && (
				<button
					type="button"
					className="button primary"
					onClick={() => {
						setTasks(runThrough(id, passage.chunked));
						setRound((before) => before + 1);
					}}
				>
					{t('session.runThrough')}
				</button>
			)}
			<Link
				to="/passage/$id"
				params={{ id }}
				className={allLearned ? 'button' : 'button primary'}
			>
				{t('practice.back')}
			</Link>
		</Finished>
	);

	if (passage === undefined || tasks.length === 0) return ending();
	return (
		<Session
			key={round}
			tasks={tasks}
			passages={new Map([[id, passage]])}
			settings={settings}
			stop={
				<Link
					to="/passage/$id"
					params={{ id }}
					className="icon-link"
					aria-label={t('practice.stop')}
					title={t('practice.stop')}
				>
					<Icon name="close" />
				</Link>
			}
			finished={ending}
			onFinish={(tally) => {
				if (perfect(tally)) {
					void recordBadges(db, new Map([['clean-run', localDay(new Date())]]));
				}
			}}
		/>
	);
};

const Practice = () => {
	const { id } = Route.useParams();
	const row = usePassage(id);
	const settings = useSettings();
	const passage = useMemo(() => (row ? readied(row) : undefined), [row]);
	if (row === undefined || settings === undefined) {
		return <main className="screen" aria-busy="true" aria-label={t('common.loading')} />;
	}
	if (row === null) return <MissingPassage />;
	return (
		<PassagePractice
			key={row.id}
			id={row.id}
			title={row.title}
			passage={passage}
			settings={settings}
		/>
	);
};

export const Route = createFileRoute('/practice/$id')({
	component: Practice,
	errorComponent: ErrorScreen,
});
