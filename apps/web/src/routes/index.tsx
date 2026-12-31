import { addDays } from '@memoriam/core';
import { createFileRoute, Link } from '@tanstack/react-router';

import { BackupReminder } from '../components/BackupReminder.js';
import { ConflictsBanner } from '../components/ConflictsBanner.js';
import { Icon } from '../components/Icon.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { WordShapes } from '../components/WordShapes.js';
import { formatDay } from '../i18n/dates.js';
import { t } from '../i18n/t.js';
import { SampleOffer } from '../sample/SampleOffer.js';
import { useLibrary } from '../store/hooks.js';
import { type Rewards, useRewards } from '../store/rewards.js';
import { type DayPlan, planCounts, useDayPlan } from '../store/schedule.js';
import { useSettings } from '../store/settings.js';

const LAST_WEEK = [6, 5, 4, 3, 2, 1, 0] as const;

const Week = ({ rewards }: Readonly<{ rewards: Rewards }>) => {
	const days = LAST_WEEK.map((ago) => {
		const day = addDays(rewards.today, -ago);
		return {
			day,
			practiced: (rewards.days.get(day)?.words ?? 0) > 0,
			kept: rewards.streak.kept.has(day),
		};
	});
	return (
		<div
			className="week"
			role="img"
			aria-label={t('today.week', { count: days.filter((each) => each.practiced).length })}
		>
			{days.map(({ day, practiced, kept }) => (
				<span key={day}>
					<span
						className="week-dot"
						data-practiced={practiced || undefined}
						data-kept={kept || undefined}
					/>
					{formatDay(day, 'initial')}
				</span>
			))}
		</div>
	);
};

const StreakLine = ({ rewards }: Readonly<{ rewards: Rewards }>) => {
	const { streak } = rewards;
	if (streak.length === 0 && streak.repair === undefined) return null;
	return (
		<div className="card today-streak">
			{streak.length > 0 && (
				<p>
					<Icon name="flame" size={24} />
					<span>{t('today.streak', { count: streak.length })}</span>
					{streak.freezes > 0 && (
						<span className="today-freezes">
							<Icon name="freeze" size={16} />
							{t('today.freezes', { count: streak.freezes })}
						</span>
					)}
				</p>
			)}
			{streak.repair !== undefined && (
				<p className="today-repair">
					{t('today.repair', {
						count: streak.repair.words,
						day: formatDay(streak.repair.until, 'weekday'),
					})}
				</p>
			)}
			<Week rewards={rewards} />
		</div>
	);
};

const Meter = ({
	label,
	done,
	total,
}: Readonly<{ label: string; done: number; total: number }>) => (
	<div className="today-meter">
		<span>{label}</span>
		<progress max={total} value={Math.min(done, total)} aria-label={label} />
	</div>
);

const Goal = ({ plan, rewards }: Readonly<{ plan: DayPlan; rewards: Rewards }>) => {
	const { reviews, fresh } = planCounts(plan);
	const reviewed = rewards.days.get(plan.today)?.reviews ?? 0;
	const reviewTotal = reviewed + reviews;
	const wordTotal = plan.startedToday + fresh;
	if (reviewTotal === 0 && wordTotal === 0) return null;
	return (
		<section className="card today-goal" aria-labelledby="today-goal">
			<h2 id="today-goal">{t('today.goal')}</h2>
			{reviewTotal > 0 && (
				<Meter
					label={t('today.reviews', { done: reviewed, count: reviewTotal })}
					done={reviewed}
					total={reviewTotal}
				/>
			)}
			{wordTotal > 0 && (
				<Meter
					label={t('today.newWords', { done: plan.startedToday, count: wordTotal })}
					done={plan.startedToday}
					total={wordTotal}
				/>
			)}
			{reviews === 0 && fresh === 0 && <p className="today-done">{t('today.goalDone')}</p>}
		</section>
	);
};

// docs/ARCHITECTURE.md#word-shapes
const Next = ({ plan }: Readonly<{ plan: DayPlan }>) => {
	const [step] = plan.steps;
	if (step === undefined) {
		return (
			<section className="card today-next">
				<span className="done-mark">
					<Icon name="check" size={32} />
				</span>
				<p>{t('today.done')}</p>
				<p className="empty">{t('today.beyond')}</p>
				<Link to="/library" className="button">
					{t('today.open')}
				</Link>
			</section>
		);
	}
	const passage = plan.passages.get(step.id);
	const at = step.kind === 'review' ? step.chunks[0] : step.chunk;
	const chunk = at === undefined ? undefined : passage?.chunked.chunks[at];
	const words =
		chunk === undefined ? [] : (passage?.chunked.words.slice(chunk.start, chunk.end) ?? []);
	return (
		<section className="card today-next">
			<div>
				<p className="eyebrow">{t(`today.next.${step.kind}`)}</p>
				<h2>{passage?.title}</h2>
			</div>
			<WordShapes lengths={words.map((word) => word.text.length)} />
			<Link to="/session" className="button primary large">
				<Icon name="play" />
				{t('today.start')}
			</Link>
		</section>
	);
};

const Today = () => {
	const library = useLibrary();
	const plan = useDayPlan();
	const rewards = useRewards();
	const settings = useSettings();
	if (
		library === undefined ||
		plan === undefined ||
		rewards === undefined ||
		settings === undefined
	) {
		return <main className="screen" aria-busy="true" aria-label={t('common.loading')} />;
	}
	return (
		<main className="screen">
			<header className="screen-header">
				<div>
					<p className="eyebrow">{formatDay(rewards.today, 'long')}</p>
					<h1>{t('today.title')}</h1>
				</div>
			</header>
			<ConflictsBanner />
			<div className="today-grid">
				{library.count === 0 ? (
					<section className="card today-next empty-state">
						<WordShapes />
						<p className="empty">{t('today.empty')}</p>
						<div className="empty-actions">
							<SampleOffer screen="today" />
							<Link to="/new" search={{}} className="button">
								<Icon name="plus" />
								{t('today.add')}
							</Link>
						</div>
					</section>
				) : (
					<Next plan={plan} />
				)}
				<div className="today-side">
					{!settings.quiet && <StreakLine rewards={rewards} />}
					{library.count > 0 && <Goal plan={plan} rewards={rewards} />}
				</div>
			</div>
			<BackupReminder />
		</main>
	);
};

export const Route = createFileRoute('/')({
	component: Today,
	errorComponent: ErrorScreen,
});
