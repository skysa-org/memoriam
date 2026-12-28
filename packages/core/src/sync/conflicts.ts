import {
	frontmatterHasDeclinedId,
	readFrontmatter,
	splitFrontmatter,
} from '../markdown/frontmatter/index.js';
import { serializePassageFile } from '../markdown/passage.js';

/**
 * The copy's contents: the local file exactly as it was, with a fresh `id`
 * (docs/ARCHITECTURE.md#conflict-copy-contents).
 *
 * The id has to change or the two notes are the same note — the app tracks
 * identity through frontmatter, and two files claiming one id is the state the
 * whole scheme is built to avoid. Everything else is kept verbatim, including
 * keys this app knows nothing about.
 */
export const conflictContent = (localContent: string, id: string): string => {
	const { frontmatter, body } = splitFrontmatter(localContent);

	if (frontmatterHasDeclinedId(frontmatter)) return localContent;

	const written = serializePassageFile({ frontmatter, body, metadata: { id } });
	if (readFrontmatter(splitFrontmatter(written).frontmatter).id === id) return written;

	return serializePassageFile({
		frontmatter: null,
		body,
		metadata: { ...readFrontmatter(frontmatter), id },
	});
};
