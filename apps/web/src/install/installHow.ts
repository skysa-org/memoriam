// docs/ARCHITECTURE.md#install-paths
export type ManualInstall = 'home-screen' | 'dock';

export interface Device {
	readonly userAgent: string;
	readonly maxTouchPoints: number;
}

const OTHER_MAC_BROWSERS = /Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR|Brave/;

export const manualInstall = ({ userAgent, maxTouchPoints }: Device): ManualInstall | undefined => {
	const mac = /Macintosh/.test(userAgent);
	if (/iPhone|iPad|iPod/.test(userAgent) || (mac && maxTouchPoints > 1)) return 'home-screen';
	if (!mac || OTHER_MAC_BROWSERS.test(userAgent)) return undefined;
	const version = /Version\/(\d+)(?:\.\d+)*.* Safari\//.exec(userAgent)?.[1];
	return version !== undefined && Number(version) >= 17 ? 'dock' : undefined;
};

export const thisDevice = (): Device =>
	typeof navigator === 'undefined'
		? { userAgent: '', maxTouchPoints: 0 }
		: { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints };
