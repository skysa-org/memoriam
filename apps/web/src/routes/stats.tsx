import { BADGES } from '@memoriam/core';
import { createFileRoute, Link } from '@tanstack/react-router';

import { Heatmap } from '../components/Heatmap.js';
import { Icon } from '../components/Icon.js';
import { MasteryBar } from '../components/MasteryBar.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { formatDay } from '../i18n/dates.js';
import { rich } from '../i18n/rich.js';
import { t } from '../i18n/t.js';
import { type Rewards, useRewards } from '../store/rewards.js';
import { useSettings } from '../store/settings.js';

const WEEKS = 26;

const StreakCard = ({ rewards, rest }: Readonly<{ rewards: Rewards; rest: boolean }>) => {
	const { streak } = rewards;
	return (
		<section className="stats-card" aria-labelledby="stats-streak">
			<h2 id="stats-streak">{t('stats.streak.title')}</h2>
			<p className="stats-big">
				<Icon name="flame" size={22} />
				{streak.length > 0
					? t('stats.streak.days', { count: streak.length })
					: t('stats.streak.none')}
			</p>
			{streak.best > 0 && <p>{t('stats.streak.best', { count: streak.best })}</p>}
			<p>
				<Icon name="freeze" />
				{t('stats.streak.freezes', { count: streak.freezes })}
			</p>
			<p className="field-hint">{t('stats.streak.freezesHint')}</p>
			{rest && <p className="field-hint">{t('stats.streak.rest')}</p>}
		</section>
	);
};

const FIGURE = { n: (count: string) => <b>{count}</b> };

const Totals = ({ rewards }: Readonly<{ rewards: Rewards }>) => {
	const words = rewards.passages.reduce((sum, each) => sum + each.measure.learnedWords, 0);
	const learned = rewards.passages.filter((each) => each.measure.learned).length;
	const days = [...rewards.days.values()];
	const minutes = Math.round(days.reduce((sum, day) => sum + day.ms, 0) / 60_000);
	const passes = days.reduce((sum, day) => sum + day.passes, 0);
	return (
		<section className="stats-card full" aria-labelledby="stats-totals">
			<h2 id="stats-totals">{t('stats.totals.title')}</h2>
			<ul className="stats-totals">
				<li>{rich('stats.totals.words', FIGURE, { count: words })}</li>
				<li>{rich('stats.totals.passages', FIGURE, { count: learned })}</li>
				<li>{rich('stats.totals.minutes', FIGURE, { count: minutes })}</li>
				<li>{rich('stats.totals.passes', FIGURE, { count: passes })}</li>
			</ul>
		</section>
	);
};

const Passages = ({ rewards }: Readonly<{ rewards: Rewards }>) => (
	<section className="stats-card" aria-labelledby="stats-passages">
		<h2 id="stats-passages">{t('stats.passages.title')}</h2>
		{rewards.passages.length === 0 ? (
			<p className="empty">{t('stats.passages.none')}</p>
		) : (
			<ul className="stats-passages">
				{rewards.passages.map(({ id, title, measure }) => (
					<li key={id}>
						<Link to="/passage/$id" params={{ id }} className="stats-passage-row">
							<span className="stats-passage-title">{title}</span>
							<MasteryBar measure={measure} />
						</Link>
					</li>
				))}
			</ul>
		)}
	</section>
);

const Badges = ({ rewards }: Readonly<{ rewards: Rewards }>) => (
	<section className="stats-card wide" aria-labelledby="stats-badges">
		<h2 id="stats-badges">{t('stats.badges.title')}</h2>
		<ul className="badge-grid">
			{BADGES.map((badge) => {
				const day = rewards.badges.get(badge);
				return (
					<li key={badge} className={day === undefined ? 'badge locked' : 'badge earned'}>
						<Icon name="badge" size={24} />
						<span className="badge-name">{t(`badges.${badge}.name`)}</span>
						<span className="badge-how">{t(`badges.${badge}.how`)}</span>
						<span className="badge-when">
							{day === undefined
								? t('stats.badges.notYet')
								: t('stats.badges.earned', { date: formatDay(day, 'medium') })}
						</span>
					</li>
				);
			})}
		</ul>
	</section>
);

const Stats = () => {
	const rewards = useRewards();
	const settings = useSettings();
	if (rewards === undefined || settings === undefined) {
		return <main className="screen" aria-busy="true" aria-label={t('common.loading')} />;
	}
	return (
		<main className="screen">
			<header className="screen-header">
				<h1>{t('stats.title')}</h1>
			</header>
			<div className="stats-grid">
				{!settings.quiet && (
					<StreakCard rewards={rewards} rest={settings.restDay !== undefined} />
				)}
				<section className="stats-card wide" aria-labelledby="stats-heat">
					<h2 id="stats-heat">{t('stats.heat.title')}</h2>
					<Heatmap
						days={rewards.days}
						today={rewards.today}
						weeks={WEEKS}
						{...(settings.quiet ? {} : { kept: rewards.streak.kept })}
					/>
				</section>
				<Totals rewards={rewards} />
				<Passages rewards={rewards} />
				{!settings.quiet && <Badges rewards={rewards} />}
			</div>
		</main>
	);
};

export const Route = createFileRoute('/stats')({
	component: Stats,
	errorComponent: ErrorScreen,
});
