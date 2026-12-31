import { type DayActivity, heatmap, type Kept } from '@memoriam/core';
import { useMemo, useState } from 'react';

import { formatDay } from '../i18n/dates.js';
import { t } from '../i18n/t.js';

/**
 * Practice by the day, a column a week (docs/ARCHITECTURE.md §6). The days the
 * streak kept without practice — a freeze, a repair, a rest day — are marked
 * when `kept` is passed. Quiet mode omits it, and those days are not marked.
 */

const KEPT = {
	freeze: 'stats.heat.freeze',
	repair: 'stats.heat.repair',
	rest: 'stats.heat.rest',
} as const;

const titleOf = (day: string, words: number, kept: Kept | undefined): string => {
	const date = formatDay(day, 'short');
	if (kept !== undefined && words === 0) return t(KEPT[kept], { date });
	return t('stats.heat.day', { date, count: words });
};

export const Heatmap = ({
	days,
	today,
	kept,
	weeks,
}: Readonly<{
	days: ReadonlyMap<string, DayActivity>;
	today: string;
	/** Days the streak kept without practice. Omitted, none are marked. */
	kept?: ReadonlyMap<string, Kept>;
	weeks: number;
}>) => {
	const cells = useMemo(
		() => heatmap(days, today, { weeks, kept }).flat(),
		[days, today, weeks, kept]
	);
	const [selected, setSelected] = useState<string | null>(null);
	const practised = cells.filter((cell) => cell.words > 0).length;
	const active = selected === null ? undefined : cells.find((cell) => cell.day === selected);
	return (
		<figure className="heatmap">
			<div
				className="heatmap-grid"
				role="group"
				aria-label={t('stats.heat.label', { weeks, count: practised })}
				style={{ gridTemplateColumns: `repeat(${String(weeks)}, 1fr)` }}
			>
				{cells.map((cell) => {
					const label = titleOf(cell.day, cell.words, cell.kept);
					return (
						<button
							key={cell.day}
							type="button"
							className="heatmap-cell"
							data-level={cell.level}
							data-kept={cell.kept}
							title={label}
							aria-label={label}
							aria-pressed={selected === cell.day}
							onClick={() => {
								setSelected(cell.day);
							}}
							onFocus={() => {
								setSelected(cell.day);
							}}
						/>
					);
				})}
			</div>
			<figcaption className="heatmap-footer">
				<span className="heatmap-detail" aria-live="polite">
					{active === undefined ? '' : titleOf(active.day, active.words, active.kept)}
				</span>
				<span className="heatmap-legend" aria-hidden="true">
					<span>{t('stats.heat.less')}</span>
					{[0, 1, 2, 3, 4].map((level) => (
						<span key={level} className="heatmap-cell" data-level={level} />
					))}
					<span>{t('stats.heat.more')}</span>
				</span>
			</figcaption>
		</figure>
	);
};
