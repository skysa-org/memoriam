/**
 * The frame around everything: what it says when the app itself is in trouble,
 * the navigation between its screens, and the command palette.
 */
export const shell = {
	error: {
		title: 'Something went wrong',
		text: 'The app hit an error it could not recover from by itself. The passages and progress saved on this device have not been touched.',
		details: 'What the error said',
	},
	update: {
		available: 'A new version is available.',
		/** After Reload, while the new version is asked to take over. */
		updating: 'Updating…',
		slow: 'Still updating. If the app has not reloaded in a few minutes, close all of its windows and open it again.',
	},
	/** The notice a delete leaves: the only way back from it, so it waits while held. */
	undo: {
		action: 'Undo',
		failed: 'That could not be undone. Reload and look again: nothing else was changed.',
	},
	staleTab: {
		title: 'This tab is out of date',
		text: 'A newer version of the app is open in another tab, and this one can no longer save. Reload to carry on here.',
		copyFirst: 'Copy my text first',
		cannotSave: 'This tab is out of date and cannot save. Copy what you need, then reload.',
		waiting:
			'Waiting for an older tab of this app to finish. If this does not go away, close the other tabs.',
	},
	/** The bar of screens: across the bottom of a phone, down the side of a wider window. */
	nav: {
		label: 'Screens',
		today: 'Today',
		library: 'Library',
		stats: 'Progress',
		settings: 'Settings',
		/** Dot on Settings when sync needs attention or reconnecting. */
		syncAttention: 'Sync needs attention',
		/** Opens the command palette. */
		commands: 'Commands',
	},
	palette: {
		search: 'Search commands',
		placeholder: 'Type a command',
		list: 'Commands',
		noMatch: 'Nothing matches “{query}”.',
	},
	/**
	 * Keys as a shortcut is printed in the palette, joined by `+`: `Ctrl+Shift+F`.
	 * On an Apple keyboard the modifiers are its symbols (⌘ ⌥ ⇧) instead, and the
	 * arrows and Enter are symbols everywhere; those are not words.
	 */
	keys: {
		ctrl: 'Ctrl',
		alt: 'Alt',
		shift: 'Shift',
		/** The Escape key. */
		escape: 'Esc',
		/** The space bar. */
		space: 'Space',
	},
	/** What the palette lists that the screen as a whole can do. */
	commands: {
		/** The palette's groups, shown beside each command and searched with it. */
		group: {
			app: 'App',
			passage: 'Passage',
			practice: 'Practice',
		},
		palette: 'Show all commands',
		today: 'Go to Today',
		library: 'Go to the library',
		stats: 'Go to your progress',
		settings: 'Go to Settings',
		/** The whole library as a ZIP, downloaded. */
		export: 'Export a backup',
		newPassage: 'New passage',
		practiceToday: 'Start today’s practice',
		/** On a passage's page, about that passage. */
		practicePassage: 'Practice this passage',
		editPassage: 'Edit this passage',
	},
} as const;
