import { createRootRoute, Outlet } from '@tanstack/react-router';
import { useState } from 'react';

import { CommandsProvider, useShortcuts } from '../commands/context.js';
import { AppCommands } from '../components/AppCommands.js';
import { BadgeKeeper } from '../components/BadgeKeeper.js';
import { NoticesProvider } from '../components/Notices.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { NavBar } from '../components/shell/NavBar.js';
import { UpdatePrompt } from '../components/shell/UpdatePrompt.js';
import { StorageKeeper } from '../components/StorageKeeper.js';
import { SyncKeeper } from '../components/SyncKeeper.js';
import { InstallBanner } from '../install/InstallBanner.js';

const Shortcuts = () => {
	useShortcuts();
	return null;
};

const RootLayout = () => {
	const [paletteOpen, setPaletteOpen] = useState(false);
	return (
		<CommandsProvider>
			<Shortcuts />
			<NoticesProvider>
				<div className="app">
					<InstallBanner />
					<NavBar
						onOpenPalette={() => {
							setPaletteOpen(true);
						}}
					/>
					<Outlet />
					<UpdatePrompt />
					<BadgeKeeper />
					<StorageKeeper />
					<SyncKeeper />
					<AppCommands
						paletteOpen={paletteOpen}
						onOpenPalette={() => {
							setPaletteOpen(true);
						}}
						onClosePalette={() => {
							setPaletteOpen(false);
						}}
					/>
				</div>
			</NoticesProvider>
		</CommandsProvider>
	);
};

export const Route = createRootRoute({
	component: RootLayout,
	// The last boundary there is: a route without one of its own lands here, and
	// so does anything the layout itself throws.
	errorComponent: ErrorScreen,
});
