import { type DayActivity, heatmap, type Kept } from '@memoriam/core';
import { type KeyboardEvent, useMemo, useState } from 'react';

import { formatDay } from '../i18n/dates.js';
import { t } from '../i18n/t.js';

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

const STEPS: Readonly<Record<string, number>> = {
	ArrowUp: -1,
	ArrowDown: 1,
	ArrowLeft: -7,
	ArrowRight: 7,
	Home: -Infinity,
	End: Infinity,
};

const modified = (event: KeyboardEvent): boolean =>
	event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;

// docs/ARCHITECTURE.md#heat-map-days
export const Heatmap = ({
	days,
	today,
	kept,
	weeks,
}: Readonly<{
	days: ReadonlyMap<string, DayActivity>;
	today: string;
	kept?: ReadonlyMap<string, Kept>;
	weeks: number;
}>) => {
	const cells = useMemo(
		() => heatmap(days, today, { weeks, kept }).flat(),
		[days, today, weeks, kept]
	);
	const [picked, setPicked] = useState<string>();
	const last = cells.length - 1;
	const found = cells.findIndex((cell) => cell.day === picked);
	const at = found === -1 ? last : found;
	const shown = cells[found];
	const move = (event: KeyboardEvent<HTMLElement>) => {
		const step = STEPS[event.key];
		if (step === undefined || modified(event)) return;
		event.preventDefault();
		const next =
			event.currentTarget.parentElement?.children[Math.min(last, Math.max(0, at + step))];
		if (next instanceof HTMLElement) next.focus();
	};
	const practiced = cells.filter((cell) => cell.words > 0).length;
	return (
		<figure className="heatmap">
			<div
				className="heatmap-grid"
				role="group"
				aria-label={t('stats.heat.label', { weeks, count: practiced })}
				style={{ gridTemplateColumns: `repeat(${String(weeks)}, 1fr)` }}
			>
				{cells.map((cell, index) => {
					const name = titleOf(cell.day, cell.words, cell.kept);
					const pick = () => {
						setPicked(cell.day);
					};
					return (
						<button
							key={cell.day}
							type="button"
							className="heatmap-cell"
							data-level={cell.level}
							data-kept={cell.kept}
							title={name}
							aria-label={name}
							tabIndex={index === at ? 0 : -1}
							onKeyDown={move}
							onFocus={pick}
							onClick={pick}
						/>
					);
				})}
			</div>
			<figcaption className="heatmap-legend" aria-hidden="true">
				<span className="heatmap-shown">
					{shown !== undefined && titleOf(shown.day, shown.words, shown.kept)}
				</span>
				<span>{t('stats.heat.less')}</span>
				{[0, 1, 2, 3, 4].map((level) => (
					<span key={level} className="heatmap-cell" data-level={level} />
				))}
				<span>{t('stats.heat.more')}</span>
			</figcaption>
		</figure>
	);
};
