import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';

import { useCommand } from '../commands/context.js';
import { ChunkedText } from '../components/ChunkedText.js';
import { Icon } from '../components/Icon.js';
import { MasteryBar } from '../components/MasteryBar.js';
import { MissingPassage } from '../components/MissingPassage.js';
import { useNotices } from '../components/Notices.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { LoadingScreen } from '../components/shell/LoadingScreen.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { usePassage } from '../store/hooks.js';
import { deletePassage, restorePassages } from '../store/passages.js';
import { useRewards } from '../store/rewards.js';

/**
 * One passage: its words, as the chunks they are learnt in, where they are
 * from, and what can be done with it.
 */

const Passage = () => {
	const db = useDb();
	const { id } = Route.useParams();
	const passage = usePassage(id);
	const measure = useRewards()?.measures.get(id);
	const notices = useNotices();
	const navigate = useNavigate();
	const group = t('shell.commands.group.passage');
	useCommand({
		id: 'passage.practise',
		label: t('shell.commands.practisePassage'),
		group,
		enabled: typeof passage === 'object' && passage !== null,
		run: () => void navigate({ to: '/practice/$id', params: { id } }),
	});
	useCommand({
		id: 'passage.edit',
		label: t('shell.commands.editPassage'),
		group,
		enabled: typeof passage === 'object' && passage !== null,
		run: () => void navigate({ to: '/edit/$id', params: { id } }),
	});

	if (passage === undefined) return <LoadingScreen />;
	if (passage === null) return <MissingPassage />;

	const remove = async () => {
		const removed = await deletePassage(db, passage.id);
		if (removed === undefined) return;
		await navigate({ to: '/library' });
		notices.offerUndo({
			message: t('passage.deleted', { title: removed.title }),
			undo: () => restorePassages(db, [removed]),
		});
	};

	return (
		<main className="screen">
			<header className="screen-header">
				<Link
					to="/library"
					className="icon-link"
					aria-label={t('passage.back')}
					title={t('passage.back')}
				>
					<Icon name="back" />
				</Link>
				<h1>{passage.title}</h1>
				<Link
					to="/edit/$id"
					params={{ id: passage.id }}
					className="icon-link"
					aria-label={t('passage.edit')}
					title={t('passage.edit')}
				>
					<Icon name="edit" />
				</Link>
				<button
					type="button"
					className="icon"
					aria-label={t('passage.delete')}
					title={t('passage.delete')}
					onClick={() => {
						void remove();
					}}
				>
					<Icon name="trash" />
				</button>
			</header>
			{passage.reference !== undefined && (
				<p className="passage-reference">{passage.reference}</p>
			)}
			{measure !== undefined && measure.mastery > 0 && (
				<p className="passage-measure">
					<MasteryBar measure={measure} />
				</p>
			)}
			<Link
				to="/practice/$id"
				params={{ id: passage.id }}
				className="button primary passage-practise"
			>
				<Icon name="play" />
				{t('passage.practise')}
			</Link>
			<ChunkedText source={passage.source} />
		</main>
	);
};

export const Route = createFileRoute('/passage/$id')({
	component: Passage,
	errorComponent: ErrorScreen,
});
