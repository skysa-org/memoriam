import { useEffect, useState } from 'react';

import { t } from '../../i18n/t.js';

/** Delay before showing the loading text, so fast IndexedDB reads do not flash. */
const DELAY_MS = 150;

/**
 * Placeholder while a route's local data is read. Stays blank during fast reads
 * and reveals a quiet status line if loading takes longer than 150 ms.
 */
export const LoadingScreen = () => {
	const [shown, setShown] = useState(false);

	useEffect(() => {
		const timer = setTimeout(() => {
			setShown(true);
		}, DELAY_MS);
		return () => {
			clearTimeout(timer);
		};
	}, []);

	return (
		<main className="screen" aria-busy="true">
			{shown && (
				<p className="empty" role="status">
					{t('common.loading')}
				</p>
			)}
		</main>
	);
};
