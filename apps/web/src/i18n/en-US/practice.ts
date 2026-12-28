/** Practicing a passage: learning its chunks up the fade ladder. */
export const practice = {
	stop: 'Stop practicing',
	back: 'Back to the passage',
	level: 'Level {level} of {top}',
	chunk: 'The words to type',
	capture: 'Type the first letter of each word',
	how: 'Type the first letter of each word. Words are hidden as you learn them.',
	start: 'Start',
	hint: 'Hint',
	missed: 'You missed the word {word}.',
	hintOutline: 'A hint appeared: the word is outlined.',
	hintWord: 'A hint appeared: the word is {word}.',
	continue: 'Continue',
	recalled: {
		one: 'You recalled {recalled} of {count} word.',
		other: 'You recalled {recalled} of {count} words.',
	},
	harder: 'Next time, more words are hidden.',
	again: 'Next time, the same share of words is hidden, and the ones you missed are shown once.',
	easier: 'Next time, more words are shown.',
	learned: 'Learned. This part comes up for review tomorrow.',
	allLearned: 'Every part of this passage is learned. Each comes up for review when it is due.',
	nothing: 'This passage has no words to practice.',
	unsaved: {
		missing: 'Pass not saved. The passage was deleted.',
		changed: 'Pass not saved. The passage’s words changed during practice.',
		unreadable:
			'Pass not saved. Fix the formatting at the top of the passage file in a text editor.',
		refused:
			'Pass not saved. The app cannot edit the top of the passage file. Use a text editor.',
	},
	noActivity: 'Today’s practice was not recorded. The activity file has a formatting problem.',
} as const;
