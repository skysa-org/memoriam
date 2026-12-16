import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useLayoutEffect,
	useState,
	useSyncExternalStore,
} from 'react';

import { useLatest } from '../framework/kit.js';
import { type Chord, matchesChord } from './chord.js';
import {
	type Command,
	type CommandRegistry,
	createCommandRegistry,
	reachable,
} from './registry.js';

// docs/ARCHITECTURE.md#command-registry
const CommandsContext = createContext<CommandRegistry | undefined>(undefined);

export const CommandsProvider = ({ children }: { children: ReactNode }) => {
	const [registry] = useState(createCommandRegistry);
	return <CommandsContext.Provider value={registry}>{children}</CommandsContext.Provider>;
};

const useRegistry = (): CommandRegistry => {
	const registry = useContext(CommandsContext);
	if (registry === undefined) {
		throw new Error('Commands are only available inside a CommandsProvider');
	}
	return registry;
};

const useOptionalRegistry = (): CommandRegistry | undefined => useContext(CommandsContext);

/**
 * Declare a command for as long as this component is mounted.
 *
 * Registered again when what the palette shows of it changes — its label,
 * group, chord or whether it can run — and not for a new `run`, which a caller
 * that does not memoise it hands over every render: each registration tells
 * the palette, which would draw itself again for nothing. The command
 * runs the latest `run`, taken once the render's effects have run, as a
 * registration was, so it does not close over stale state.
 */
export const useCommand = (command: Command): void => {
	const registry = useOptionalRegistry();
	const { id, label, group, chord, enabled, run } = command;
	const latestRun = useLatest(run);
	useEffect(() => {
		if (registry === undefined) return;
		return registry.register({
			id,
			label,
			group,
			chord,
			enabled,
			run: () => {
				latestRun.current();
			},
		});
	}, [registry, id, label, group, chord, enabled, latestRun]);
};

/**
 * Hold every chord for as long as this component is mounted.
 *
 * Mounted-for-the-duration rather than opened-and-closed by hand: the hold is
 * released by the same unmount that takes the dialog off the screen, so there
 * is no path on which the dialog goes away and the keyboard stays deaf.
 *
 * A no-op without a provider, for the same reason `useCommand` is: a dialog
 * rendered on its own is not wrong for having nobody to ask.
 */
export const useSuspendShortcuts = (): void => {
	const registry = useOptionalRegistry();
	useLayoutEffect(() => registry?.suspend(), [registry]);
};

export const useCommands = (): readonly Command[] => {
	const registry = useRegistry();
	return useSyncExternalStore(registry.subscribe, registry.list, registry.list);
};

/**
 * One listener for every chord in the app (docs/ARCHITECTURE.md#chord-handling).
 *
 * One, rather than a listener per shortcut, because two listeners for the same
 * chord both fire and the second one's `preventDefault` comes too late to mean
 * anything. Here the first match wins and nothing after it runs.
 *
 * A disabled command still *takes* its chord. Otherwise pressing it would fall
 * through to the browser's own — `Mod+N` opening a window — which is a stranger
 * answer than nothing happening.
 */
export const useShortcuts = (): void => {
	const registry = useRegistry();
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return;
			if (event.repeat) return;
			if (registry.suspended()) return;
			const hit = registry
				.list()
				.find(
					(command): command is Command & { chord: Chord } =>
						command.chord !== undefined &&
						matchesChord(command.chord, event) &&
						reachable(command.chord, event.target)
				);
			if (hit === undefined) return;
			event.preventDefault();
			if (hit.enabled) hit.run();
		};
		window.addEventListener('keydown', onKeyDown);
		return () => {
			window.removeEventListener('keydown', onKeyDown);
		};
	}, [registry]);
};
