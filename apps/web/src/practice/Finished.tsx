import type { ReactNode } from 'react';

import { Icon } from '../components/Icon.js';
import { t } from '../i18n/t.js';
import type { Tally } from './Session.js';

/** The end of a session, or a session with nothing in it: what came of it, and where next. */
export const Finished = ({
	title,
	tally,
	message,
	note,
	children,
}: Readonly<{
	title: string;
	tally?: Tally | undefined;
	message: string;
	note?: ReactNode;
	children: ReactNode;
}>) => (
	<main className="screen practice">
		<div className="finished">
			<span className="done-mark">
				<Icon name="check" size={32} />
			</span>
			<h1>{title}</h1>
			<div role="status">
				{tally !== undefined && tally.reviewed > 0 && (
					<p>{t('session.reviewed', { count: tally.reviewed })}</p>
				)}
				{tally !== undefined && tally.learned > 0 && (
					<p>{t('session.learned', { count: tally.learned })}</p>
				)}
				{note}
				<p className="empty">{message}</p>
			</div>
			<div className="form-actions">{children}</div>
		</div>
	</main>
);
