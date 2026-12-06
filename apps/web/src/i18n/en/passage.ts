/** One passage: reading it, and adding or editing one. */
export const passage = {
	/** A word marked on the passage's page for how often it has been missed. */
	missed: {
		one: 'Missed {count} time',
		other: 'Missed {count} times',
	},
	missedHint:
		'Underlined words are the ones you have missed: the darker the line, the more often.',
	back: 'Back to the library',
	edit: 'Edit',
	practise: 'Practise',
	delete: 'Delete',
	deleted: '“{title}” deleted.',
	/** How long a passage is, and how many parts it is learnt in: shown together, as "113 words · 5 parts". */
	words: { one: '{count} word', other: '{count} words' },
	parts: { one: '{count} part', other: '{count} parts' },
	/** A link to a passage that is no longer there, or an address typed wrong. */
	missing: {
		title: 'Not in your library',
		text: 'This passage may have been deleted, here or in another tab.',
		action: 'Go to the library',
	},
	editor: {
		newTitle: 'New passage',
		editTitle: 'Edit passage',
		title: 'Title',
		titleHint: 'Leave it empty to use the first words.',
		reference: 'Source',
		referenceHint: 'Where the words are from, such as “Psalm 23 (ESV)” or a poet’s name.',
		collection: 'Collection',
		noCollection: 'None',
		text: 'Text',
		textHint:
			'Keep the line breaks it has. Leave a blank line between stanzas or paragraphs, and start a line with # to name a section.',
		save: 'Save',
		add: 'Add to library',
		unreadable:
			'This passage cannot be changed here, because the top of its file is written in a way the app does not change. Fix it in a text editor first.',
		discard: {
			title: 'Discard your changes?',
			text: 'What you typed here has not been saved.',
			confirm: 'Discard',
		},
		clean: {
			title: 'Clean this text?',
			text: 'Verse numbers, footnote markers, page numbers and a word split by a hyphen can come out. Nothing is changed until you choose.',
			before: 'As it is',
			after: 'Cleaned',
			accept: 'Use the cleaned text',
			keep: 'Keep the original',
			open: 'Clean verse numbers and markers',
		},
	},
} as const;
