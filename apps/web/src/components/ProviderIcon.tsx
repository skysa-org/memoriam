import type { ProviderKind } from '@skysa/protocol';

import dropbox from '../assets/providers/dropbox.svg';
import gdrive16 from '../assets/providers/gdrive-16.png';
import gdrive32 from '../assets/providers/gdrive-32.png';
import gdrive48 from '../assets/providers/gdrive-48.png';
import onedrive from '../assets/providers/onedrive.svg';

/**
 * Each storage provider's own mark, as published by the vendor, in its own
 * colours (ported from skysa-notes' `ProviderIcon.tsx`). Decorative beside the
 * provider's name, so `alt` is empty.
 */
const MARKS: Partial<Record<ProviderKind, Readonly<{ src: string; srcSet?: string }>>> = {
	dropbox: { src: dropbox },
	onedrive: { src: onedrive },
	gdrive: { src: gdrive32, srcSet: `${gdrive16} 1x, ${gdrive32} 2x, ${gdrive48} 3x` },
};

export const ProviderIcon = ({ kind }: Readonly<{ kind: ProviderKind }>) => {
	const mark = MARKS[kind];
	if (mark === undefined) return null;
	return (
		<img
			className="provider-icon"
			src={mark.src}
			{...(mark.srcSet === undefined ? {} : { srcSet: mark.srcSet })}
			alt=""
			width={16}
			height={16}
			draggable={false}
		/>
	);
};
