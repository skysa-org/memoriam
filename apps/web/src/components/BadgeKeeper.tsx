import type { Badge } from '@memoriam/core';
import { Link } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';

import { useTimeout } from '../framework/time.js';
import { t } from '../i18n/t.js';
import { earnedBadges } from '../store/badgeKeeping.js';
import { useSettings } from '../store/settings.js';
import { Icon } from './Icon.js';

/**
 * Writes each badge down as it is earned, and says so, briefly
 * (docs/ARCHITECTURE.md §6): a small notice that goes by itself, and moves
 * only for those who have not asked for less motion. Quiet mode still writes
 * the badge down, and shows no notice.
 */

/** How long the notice stays. */
export const SHOWN_MS = 8000;

const Notice = ({ badges }: Readonly<{ badges: readonly Badge[] }>) => {
	useTimeout(SHOWN_MS, earnedBadges.clear);
	return (
		<div className="celebration">
			<Icon name="badge" />
			<div className="celebration-text">
				{badges.map((badge) => (
					<p key={badge}>{t('stats.badges.new', { name: t(`badges.${badge}.name`) })}</p>
				))}
				<Link to="/stats" onClick={earnedBadges.clear}>
					{t('stats.badges.see')}
				</Link>
			</div>
			<button
				type="button"
				className="icon"
				aria-label={t('stats.badges.close')}
				title={t('stats.badges.close')}
				onClick={earnedBadges.clear}
			>
				<Icon name="close" />
			</button>
		</div>
	);
};

export const BadgeKeeper = () => {
	const settings = useSettings();
	const badges = useSyncExternalStore(earnedBadges.subscribe, earnedBadges.get);
	return (
		<div className="celebration-region" aria-live="polite">
			{badges.length > 0 && settings?.quiet !== true && (
				<Notice key={badges.join(' ')} badges={badges} />
			)}
		</div>
	);
};
