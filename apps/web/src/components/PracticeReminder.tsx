import { dailyCalendar, localDay } from '@memoriam/core';
import { useId, useState } from 'react';

import { saveFile } from '../framework/download.js';
import { t } from '../i18n/t.js';
import { Icon } from './Icon.js';

/**
 * A daily practice reminder as a calendar file the user keeps
 * (docs/ARCHITECTURE.md#practice-reminder). The time is chosen here and the
 * file is built in the browser.
 */

const FILENAME = 'memoriam-practice.ics';

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/u;

const clockOf = (value: string): Readonly<{ hour: number; minute: number }> | undefined => {
	const match = CLOCK.exec(value);
	if (match === null) return undefined;
	return { hour: Number(match[1]), minute: Number(match[2]) };
};

export const PracticeReminder = () => {
	const id = useId();
	const titleId = `${id}-title`;
	const timeId = `${id}-time`;
	const hintId = `${id}-hint`;
	const [time, setTime] = useState('08:00');
	const [said, setSaid] = useState<string>();
	const clock = clockOf(time);

	const save = (value: string) => {
		const chosen = clockOf(value);
		if (chosen === undefined) {
			setSaid(t('settings.reminder.invalid'));
			return;
		}
		const now = new Date();
		const url = `${window.location.origin}/#/`;
		const text = dailyCalendar({
			summary: t('settings.reminder.summary'),
			description: t('settings.reminder.description', { url }),
			url,
			uid: `memoriam-practice-${value.slice(0, 5).replace(':', '')}@memoriam`,
			stamped: now,
			starts: localDay(now),
			hour: chosen.hour,
			minute: chosen.minute,
		});
		if (text === undefined) {
			setSaid(t('settings.reminder.invalid'));
			return;
		}
		saveFile(new Blob([text], { type: 'text/calendar;charset=utf-8' }), FILENAME);
		setSaid(t('settings.reminder.downloaded', { name: FILENAME }));
	};

	return (
		<section className="settings-section" aria-labelledby={titleId}>
			<h2 id={titleId}>{t('settings.reminder.title')}</h2>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const chosen = new FormData(event.currentTarget).get('time');
					save(typeof chosen === 'string' ? chosen : '');
				}}
			>
				<div className="field-row">
					<label htmlFor={timeId}>{t('settings.reminder.label')}</label>
					<input
						id={timeId}
						name="time"
						className="field"
						type="time"
						step={60}
						value={time}
						aria-describedby={hintId}
						aria-invalid={clock === undefined ? true : undefined}
						onChange={(event) => {
							setTime(event.target.value);
						}}
					/>
					<p id={hintId} className="field-hint">
						{t('settings.reminder.hint')}
					</p>
				</div>
				<div className="form-actions">
					<button type="submit" className="button">
						<Icon name="download" />
						{t('settings.reminder.download')}
					</button>
				</div>
			</form>
			{said !== undefined && (
				<p className="field-hint" role="status">
					{said}
				</p>
			)}
		</section>
	);
};
