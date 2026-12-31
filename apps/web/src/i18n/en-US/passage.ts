/** One passage: reading it, and adding or editing one. */
export const passage = {
	/** A word marked on the passage's page for how often it has been missed. */
	missed: {
		one: 'Missed {count} time',
		other: 'Missed {count} times',
	},
	missedWord: {
		one: '“{word}”: missed {count} time.',
		other: '“{word}”: missed {count} times.',
	},
	missedWordLabel: {
		one: '{word}, missed {count} time',
		other: '{word}, missed {count} times',
	},
	missedHint: 'Darker underlines mark words you have missed more often.',
	back: 'Back to the library',
	edit: 'Edit',
	/** The box beside the words: the source, how much is learned, and the way to practice. */
	about: 'About this passage',
	practice: 'Practice',
	delete: 'Delete',
	deleted: '“{title}” deleted.',
	/** How long a passage is, and how many parts it is learned in: shown together, as "113 words · 5 parts". */
	words: { one: '{count} word', other: '{count} words' },
	parts: { one: '{count} part', other: '{count} parts' },
	/** A link to a passage that is no longer there, or an address typed wrong. */
	missing: {
		title: 'Not in your library',
		text: 'This passage may have been deleted.',
		action: 'Go to the library',
	},
	editor: {
		newTitle: 'New passage',
		editTitle: 'Edit passage',
		title: 'Title',
		titleHint: 'Leave blank to use the first words.',
		reference: 'Source',
		referenceHint: 'For example, “Psalm 23 (ESV)” or a poet’s name.',
		collection: 'Collection',
		noCollection: 'None',
		text: 'Text',
		textHint: 'Keep line breaks and blank lines. Prefix section headings with #.',
		save: 'Save',
		add: 'Add to library',
		unreadable: 'Edit the file header in a text editor first.',
		discard: {
			title: 'Discard your changes?',
			confirm: 'Discard',
			cancel: 'Cancel',
		},
		clean: {
			title: 'Clean this text?',
			text: 'Nothing is changed until you choose.',
			before: 'As it is',
			after: 'Cleaned',
			confirm: 'Use the cleaned text',
			cancel: 'Keep the original',
			open: 'Clean verse numbers and markers',
		},
	},
} as const;
