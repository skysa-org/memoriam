const SHOWN = 14;

const PLACEHOLDER = [5, 3, 8, 2, 6, 4, 9, 3, 7] as const;

/** Words as bars of their own lengths, fading: what practice does to them. Nothing to read. */
export const WordShapes = ({
	lengths = PLACEHOLDER,
}: Readonly<{ lengths?: readonly number[] }>) => {
	const shown = lengths.slice(0, SHOWN);
	return (
		<div className="word-shapes" aria-hidden="true">
			{shown.map((length, at) => (
				<span
					key={at}
					style={{
						width: `${String(length * 0.55)}em`,
						opacity: 1 - (0.85 * at) / shown.length,
					}}
				/>
			))}
		</div>
	);
};
