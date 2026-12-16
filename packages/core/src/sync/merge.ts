import { isHidden } from '@skysa/storage';
import type { MergeInput } from '@skysa/sync';

import { isPassageName } from '../names/passages.js';
import { mergePassage } from '../progress/merge.js';
import {
	activityIsReadable,
	isActivityPath,
	mergeActivity,
	readActivity,
} from '../rewards/activity.js';

/**
 * Memoriam's `SyncEngineOptions.merge` (docs/ARCHITECTURE.md §10, "Merge
 * before a conflict copy"): a passage practised on two devices, and a year's
 * activity both added to, made one file. Anything else, or either of those
 * where the words, the details or the YAML differ past what can be merged
 * without guessing, is none, and the engine keeps both files
 * (docs/ARCHITECTURE.md#activity-fields).
 */
export const mergeFile = ({ path, local, remote }: MergeInput): string | undefined => {
	if (isActivityPath(path)) {
		if (!activityIsReadable(remote)) return undefined;
		const merged = mergeActivity(local, readActivity(remote));
		return merged.ok ? merged.text : undefined;
	}
	if (isHidden(path) || !isPassageName(path)) return undefined;
	const merged = mergePassage(local, remote);
	if (merged.kind === 'same') return local;
	return merged.kind === 'merged' ? merged.text : undefined;
};
