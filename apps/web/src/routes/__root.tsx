import { createRootRoute, Outlet } from '@tanstack/react-router';

import { CommandsProvider, useShortcuts } from '../commands/context.js';
import { AppCommands } from '../components/AppCommands.js';
import { BadgeKeeper } from '../components/BadgeKeeper.js';
import { NoticesProvider } from '../components/Notices.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { NavBar } from '../components/shell/NavBar.js';
import { UpdatePrompt } from '../components/shell/UpdatePrompt.js';
import { InstallBanner } from '../install/InstallBanner.js';

const Shortcuts = () => {
	useShortcuts();
	return null;
};

const RootLayout = () => (
	<CommandsProvider>
		<Shortcuts />
		<NoticesProvider
			overlays={
				<>
					<BadgeKeeper />
					<UpdatePrompt />
				</>
			}
		>
			<div className="app">
				<InstallBanner />
				<NavBar />
				<Outlet />
				<AppCommands />
			</div>
		</NoticesProvider>
	</CommandsProvider>
);

// docs/ARCHITECTURE.md#screen-boundaries
export const Route = createRootRoute({
	component: RootLayout,
	errorComponent: ErrorScreen,
});
