import type { Badge } from '@memoriam/core';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useLatest } from '../hooks/useLatest.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { recordBadges, useRewards } from '../store/rewards.js';
import { useSettings } from '../store/settings.js';
import { Icon } from './Icon.js';
import { useCelebrationRegion } from './Notices.js';

/**
 * Writes each badge down as it is earned, and says so, briefly
 * (docs/ARCHITECTURE.md §6): a small notice that goes by itself, and moves
 * only for those who have not asked for less motion. Quiet mode still writes
 * the badge down, and shows no notice.
 */

/** How long the notice stays. */
const SHOWN_MS = 8000;

export const BadgeKeeper = () => {
	const db = useDb();
	const rewards = useRewards();
	const settings = useSettings();
	const region = useCelebrationRegion();
	const [shown, setShown] = useState<readonly Badge[]>([]);
	// What was last tried, so a file that cannot be written is not tried on every change.
	const tried = useRef('');
	const quiet = useLatest(settings?.quiet === true);
	if (settings?.quiet === true && shown.length > 0) setShown([]);

	useEffect(() => {
		if (rewards === undefined || settings === undefined || rewards.unrecorded.size === 0)
			return;
		const earned = [...rewards.unrecorded.keys()];
		const attempt = earned.join(' ');
		if (tried.current === attempt) return;
		tried.current = attempt;
		void recordBadges(db, rewards.unrecorded).then((recorded) => {
			if (recorded && !quiet.current) setShown(earned);
		});
	}, [db, rewards, settings, quiet]);

	useEffect(() => {
		if (shown.length === 0) return undefined;
		const timer = window.setTimeout(() => {
			setShown([]);
		}, SHOWN_MS);
		return () => {
			window.clearTimeout(timer);
		};
	}, [shown]);

	const card =
		shown.length > 0 && settings?.quiet !== true ? (
			<div className="celebration">
				<Icon name="badge" />
				<div className="celebration-text">
					{shown.map((badge) => (
						<p key={badge}>
							{t('stats.badges.new', { name: t(`badges.${badge}.name`) })}
						</p>
					))}
					<Link
						to="/stats"
						onClick={() => {
							setShown([]);
						}}
					>
						{t('stats.badges.see')}
					</Link>
				</div>
				<button
					type="button"
					className="icon"
					aria-label={t('stats.badges.close')}
					title={t('stats.badges.close')}
					onClick={() => {
						setShown([]);
					}}
				>
					<Icon name="close" />
				</button>
			</div>
		) : null;

	if (region !== null) return createPortal(card, region);
	return (
		<div className="celebration-region" aria-live="polite">
			{card}
		</div>
	);
};
