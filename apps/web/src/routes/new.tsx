import { ROOT } from '@skysa/storage';
import { createFileRoute, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';

import { PassageEditor } from '../components/PassageEditor.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { useLibrary } from '../store/hooks.js';
import { createPassage } from '../store/passages.js';

/** Adding a passage, into the collection the Library's `+` was beside, if any. */

export interface NewSearch {
	collection?: string;
}

const NewPassage = () => {
	const db = useDb();
	const { collection = ROOT } = Route.useSearch();
	const library = useLibrary();
	const navigate = useNavigate();
	const router = useRouter();
	const canGoBack = useCanGoBack();

	if (library === undefined) return <main className="screen" aria-busy="true" />;

	return (
		<main className="screen">
			<PassageEditor
				heading={t('passage.editor.newTitle')}
				initial={{ title: '', reference: '', collection, text: '' }}
				collections={library.collections}
				saveLabel={t('passage.editor.add')}
				onSave={async (details) => {
					const added = await createPassage(db, details);
					await navigate({ to: '/passage/$id', params: { id: added.id }, replace: true });
				}}
				onCancel={() => {
					if (canGoBack) {
						router.history.back();
					} else {
						void navigate({ to: '/library' });
					}
				}}
			/>
		</main>
	);
};

export const Route = createFileRoute('/new')({
	validateSearch: (search: Record<string, unknown>): NewSearch =>
		typeof search.collection === 'string' ? { collection: search.collection } : {},
	component: NewPassage,
	errorComponent: ErrorScreen,
});
