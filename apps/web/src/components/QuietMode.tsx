import { useId } from 'react';

import { t } from '../i18n/t.js';
import { earnedBadges } from '../store/badgeKeeping.js';
import { useDb } from '../store/database.js';
import { saveSetting, useSettings } from '../store/settings.js';

/**
 * Quiet mode, on this device (docs/ARCHITECTURE.md#rewards): hides the streak
 * and the badges. Both keep being counted.
 */
export const QuietMode = () => {
	const db = useDb();
	const settings = useSettings();
	const id = useId();
	if (settings === undefined) return null;
	const hint = `${id}-hint`;
	return (
		<div className="field-row">
			<div className="field-check">
				<input
					id={id}
					type="checkbox"
					aria-describedby={hint}
					checked={settings.quiet}
					onChange={(event) => {
						if (event.target.checked) earnedBadges.clear();
						void saveSetting(db, 'quiet', event.target.checked);
					}}
				/>
				<label htmlFor={id}>{t('settings.quiet.label')}</label>
			</div>
			<p id={hint} className="field-hint">
				{t('settings.quiet.hint')}
			</p>
		</div>
	);
};
