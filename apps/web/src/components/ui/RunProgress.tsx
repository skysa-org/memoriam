import type { SchedulerStatus } from '@skysa/client';

// docs/ARCHITECTURE.md#icons-and-bars
const fraction = (status: SchedulerStatus): { value: number; max: number } | undefined => {
	const { progress } = status;
	if (status.phase !== 'syncing' || progress === undefined) return undefined;
	if (progress.stage === 'receiving' && progress.listing) return undefined;
	if (progress.stage !== 'scanning') return { value: progress.done, max: progress.total };
	if (progress.listing || progress.found === 0) return undefined;
	return { value: progress.done, max: progress.found };
};

const KEPT_END = 24;

const MiddleCut = ({ text }: Readonly<{ text: string }>) => {
	const points = [...text];
	const at = Math.max(0, points.length - KEPT_END);
	return (
		<>
			<span className="run-file-start">{points.slice(0, at).join('')}</span>
			<span className="run-file-end">{points.slice(at).join('')}</span>
		</>
	);
};

/**
 * The bar, a fraction or, where the run cannot say of how many, the browser's
 * own drawing of not knowing; and the file it is on. `label` names the bar.
 */
export const RunProgress = ({
	status,
	label,
}: Readonly<{ status: SchedulerStatus; label: string }>) => {
	const path = status.phase === 'syncing' ? status.progress?.path : undefined;
	const bar = fraction(status);
	return (
		<>
			{bar === undefined ? (
				<progress className="run-bar" aria-label={label} />
			) : (
				<progress
					className="run-bar"
					aria-label={label}
					value={bar.value}
					max={Math.max(bar.max, 1)}
				/>
			)}
			<p className="run-file" title={path}>
				{path === undefined ? ' ' : <MiddleCut text={path} />}
			</p>
		</>
	);
};
