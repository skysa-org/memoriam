import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';

import { useCommand } from '../commands/context.js';
import { ChunkedText } from '../components/ChunkedText.js';
import { Icon } from '../components/Icon.js';
import { MasteryBar } from '../components/MasteryBar.js';
import { MissingPassage } from '../components/MissingPassage.js';
import { useNotices } from '../components/Notices.js';
import { ErrorScreen } from '../components/shell/ErrorScreen.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { usePassage } from '../store/hooks.js';
import { deletePassage, restorePassages } from '../store/passages.js';
import { useRewards } from '../store/rewards.js';

const Passage = () => {
	const db = useDb();
	const { id } = Route.useParams();
	const passage = usePassage(id);
	const measure = useRewards()?.measures.get(id);
	const notices = useNotices();
	const navigate = useNavigate();
	const group = t('shell.commands.group.passage');
	useCommand({
		id: 'passage.practice',
		label: t('shell.commands.practicePassage'),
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

	if (passage === undefined)
		return <main className="screen" aria-busy="true" aria-label={t('common.loading')} />;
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
				<h1 className="passage-title">{passage.title}</h1>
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
			<div className="passage-layout">
				<aside className="card passage-side" aria-label={t('passage.about')}>
					{passage.reference !== undefined && <p>{passage.reference}</p>}
					{measure !== undefined && measure.mastery > 0 && (
						<MasteryBar measure={measure} />
					)}
					<Link
						to="/practice/$id"
						params={{ id: passage.id }}
						className="button primary large"
					>
						<Icon name="play" />
						{t('passage.practice')}
					</Link>
				</aside>
				<div className="passage-words">
					<ChunkedText source={passage.source} />
				</div>
			</div>
		</main>
	);
};

export const Route = createFileRoute('/passage/$id')({
	component: Passage,
	errorComponent: ErrorScreen,
});
