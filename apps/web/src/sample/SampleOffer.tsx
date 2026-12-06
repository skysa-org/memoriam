import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { Icon } from '../components/Icon.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { addPsalm23 } from './psalm23.js';

/** One tap adds Psalm 23 and opens its first practice pass. */
export const SampleOffer = ({ screen }: Readonly<{ screen: 'library' | 'today' }>) => {
	const db = useDb();
	const navigate = useNavigate();
	const [busy, setBusy] = useState(false);
	const label = screen === 'library' ? 'library.sample' : 'today.sample';

	return (
		<button
			type="button"
			className="button primary"
			disabled={busy}
			onClick={() => {
				if (busy) return;
				setBusy(true);
				void addPsalm23(db)
					.then((added) => {
						if (added === undefined) return undefined;
						return navigate({ to: '/practice/$id', params: { id: added.id } });
					})
					.finally(() => {
						setBusy(false);
					});
			}}
		>
			<Icon name="play" />
			{t(label)}
		</button>
	);
};
