import type { SyncScheduler } from '@skysa/client';
import { Link, useRouterState } from '@tanstack/react-router';

import { t } from '../../i18n/t.js';
import { syncScheduler, useSyncStatus } from '../../sync/runtime.js';
import { Icon } from '../Icon.js';

/**
 * The bar of screens: across the bottom of a phone, within reach of a thumb,
 * and across the top of a wider window.
 *
 * A passage's own screens, and the editor, are in the Library, and say so: the
 * bar shows where a screen belongs, not only which one is open.
 */
const SECTIONS: Readonly<Record<string, 'today' | 'stats' | 'settings'>> = {
	'/': 'today',
	'/session': 'today',
	'/stats': 'stats',
	'/settings': 'settings',
};

const sectionOf = (pathname: string): 'today' | 'library' | 'stats' | 'settings' =>
	SECTIONS[pathname] ?? 'library';

export const NavBar = ({
	scheduler = syncScheduler,
}: Readonly<{ scheduler?: Pick<SyncScheduler, 'status' | 'subscribe'> }> = {}) => {
	const pathname = useRouterState({ select: (state) => state.location.pathname });
	const section = sectionOf(pathname);
	const status = useSyncStatus(scheduler);
	const settingsNotice =
		status.phase === 'attention' ? 'attention' : status.phase === 'paused' ? 'paused' : null;
	return (
		<nav className="nav-bar" aria-label={t('shell.nav.label')}>
			<Link
				to="/"
				className="nav-item"
				aria-current={section === 'today' ? 'page' : undefined}
			>
				<Icon name="today" size={20} />
				<span>{t('shell.nav.today')}</span>
			</Link>
			<Link
				to="/library"
				className="nav-item"
				aria-current={section === 'library' ? 'page' : undefined}
			>
				<Icon name="library" size={20} />
				<span>{t('shell.nav.library')}</span>
			</Link>
			<Link
				to="/stats"
				className="nav-item"
				aria-current={section === 'stats' ? 'page' : undefined}
			>
				<Icon name="stats" size={20} />
				<span>{t('shell.nav.stats')}</span>
			</Link>
			<Link
				to="/settings"
				className="nav-item"
				aria-current={section === 'settings' ? 'page' : undefined}
				aria-label={
					settingsNotice === null
						? undefined
						: settingsNotice === 'attention'
							? t('shell.nav.settingsAttention')
							: t('shell.nav.settingsPaused')
				}
			>
				<span className="nav-icon">
					<Icon name="settings" size={20} />
					{settingsNotice !== null && (
						<span
							className="nav-dot"
							data-tone={settingsNotice === 'paused' ? 'warn' : 'bad'}
							aria-hidden="true"
						/>
					)}
				</span>
				<span>{t('shell.nav.settings')}</span>
			</Link>
		</nav>
	);
};
