import type { SyncScheduler } from '@skysa/client';
import { Link, useRouterState } from '@tanstack/react-router';

import { chordLabel } from '../../commands/chord.js';
import { useCommands } from '../../commands/context.js';
import { t } from '../../i18n/t.js';
import { syncScheduler, useSyncStatus } from '../../sync/runtime.js';
import { needsReconnect } from '../../sync/status.js';
import { Icon } from '../Icon.js';

const SECTIONS: Readonly<Record<string, 'today' | 'stats' | 'settings'>> = {
	'/': 'today',
	'/session': 'today',
	'/stats': 'stats',
	'/settings': 'settings',
};

const sectionOf = (pathname: string): 'today' | 'library' | 'stats' | 'settings' =>
	SECTIONS[pathname] ?? 'library';

const APP_NAME = import.meta.env.VITE_APP_NAME;

const PaletteButton = () => {
	const palette = useCommands().find((command) => command.id === 'app.palette');
	if (palette === undefined) return null;
	return (
		<button
			type="button"
			className="nav-item nav-search"
			aria-label={t('shell.nav.commands')}
			onClick={palette.run}
		>
			<Icon name="search" size={22} />
			<span>{t('shell.nav.commands')}</span>
			{palette.chord !== undefined && (
				<kbd className="nav-key">{chordLabel(palette.chord)}</kbd>
			)}
		</button>
	);
};

export const NavBar = ({
	scheduler = syncScheduler,
}: Readonly<{ scheduler?: Pick<SyncScheduler, 'status' | 'subscribe'> }> = {}) => {
	const pathname = useRouterState({ select: (state) => state.location.pathname });
	const section = sectionOf(pathname);
	const status = useSyncStatus(scheduler);
	const attention = status.phase === 'attention' || needsReconnect(status);
	return (
		<nav className="nav-bar" aria-label={t('shell.nav.label')}>
			{APP_NAME !== undefined && (
				<div className="nav-brand">
					<img
						src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
						alt=""
						width={32}
						height={32}
					/>
					<span>{APP_NAME}</span>
				</div>
			)}
			<Link
				to="/"
				className="nav-item"
				aria-current={section === 'today' ? 'page' : undefined}
			>
				<Icon name="today" size={22} />
				<span>{t('shell.nav.today')}</span>
			</Link>
			<Link
				to="/library"
				className="nav-item"
				aria-current={section === 'library' ? 'page' : undefined}
			>
				<Icon name="library" size={22} />
				<span>{t('shell.nav.library')}</span>
			</Link>
			<Link
				to="/stats"
				className="nav-item"
				aria-current={section === 'stats' ? 'page' : undefined}
			>
				<Icon name="stats" size={22} />
				<span>{t('shell.nav.stats')}</span>
			</Link>
			<Link
				to="/settings"
				className="nav-item"
				aria-current={section === 'settings' ? 'page' : undefined}
			>
				<span className="nav-icon">
					<Icon name="settings" size={22} />
					{attention && (
						<span
							className="nav-attention-dot"
							role="img"
							aria-label={t('shell.nav.syncAttention')}
						/>
					)}
				</span>
				<span>{t('shell.nav.settings')}</span>
			</Link>
			<PaletteButton />
		</nav>
	);
};
