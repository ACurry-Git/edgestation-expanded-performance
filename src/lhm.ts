import type { WidgetApi } from '@edgestation/sdk';

/** GPU memory in bytes. */
export interface Vram {
	used: number;
	total: number;
	/** The GPU's name as LibreHardwareMonitor shows it. */
	gpu: string;
}

/** A node of LibreHardwareMonitor's data.json tree. */
interface LhmNode {
	Text?: string;
	Value?: string;
	SensorId?: string;
	Children?: LhmNode[];
}

const UNITS: Record<string, number> = {
	B: 1,
	KB: 1024,
	KIB: 1024,
	MB: 1024 ** 2,
	MIB: 1024 ** 2,
	GB: 1024 ** 3,
	GIB: 1024 ** 3,
	TB: 1024 ** 4,
	TIB: 1024 ** 4
};

/**
 * Parses a formatted LibreHardwareMonitor value such as "6345.0 MB", "6,2 GB" or "1 024 MB" into
 * bytes. Its raw values changed units between versions; the formatted text always names its unit.
 */
function bytes(text: string | undefined): number | undefined {
	const match = text?.trim().match(/^([\d\s.,  ]+)\s*([KMGT]?i?B)$/i);
	if (!match) return undefined;
	let digits = match[1].replace(/[\s  ]/g, '');
	// The last "." or "," is the decimal mark (one decimal place is LHM's format); others group.
	const mark = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
	if (mark >= 0 && digits.length - mark - 1 <= 2) {
		digits = digits.slice(0, mark).replace(/[.,]/g, '') + '.' + digits.slice(mark + 1);
	} else {
		digits = digits.replace(/[.,]/g, '');
	}
	const value = Number(digits);
	const unit = UNITS[match[2].toUpperCase()];
	return Number.isFinite(value) && unit ? value * unit : undefined;
}

/**
 * Every GPU in the tree with its sensors by name, discrete GPUs first. A sensor sits under its
 * group ("Data", "Load", ...), which sits under its hardware node, so the GPU's name is the
 * sensor's grandparent.
 */
function gpus(root: LhmNode): { name: string; sensors: Map<string, string | undefined> }[] {
	const found = new Map<string, { name: string; sensors: Map<string, string | undefined> }>();
	const walk = (node: LhmNode, parents: string[]) => {
		const id = node.SensorId?.match(/^(\/gpu[^/]*\/\d+)\//)?.[1];
		if (id && node.Text) {
			if (!found.has(id)) found.set(id, { name: parents.at(-2) ?? '', sensors: new Map() });
			found.get(id)!.sensors.set(node.Text, node.Value);
		}
		for (const child of node.Children ?? []) walk(child, [...parents, node.Text ?? '']);
	};
	walk(root, []);
	return [...found.entries()]
		.sort(([a], [b]) => Number(a.startsWith('/gpu-intel')) - Number(b.startsWith('/gpu-intel')))
		.map(([, gpu]) => gpu);
}

/** Reads the first GPU's memory from the tree, or `null` when no GPU reports it. */
export function readVram(root: LhmNode): Vram | null {
	for (const { name, sensors } of gpus(root)) {
		for (const prefix of ['GPU Memory', 'D3D Dedicated Memory']) {
			const used = bytes(sensors.get(`${prefix} Used`));
			let total = bytes(sensors.get(`${prefix} Total`));
			const free = bytes(sensors.get(`${prefix} Free`));
			if (total == null && used != null && free != null) total = used + free;
			if (used != null && total) return { used, total, gpu: name };
		}
	}
	return null;
}

/** What went wrong on the last read, to tell the user how to fix it. */
export type VramError = 'unreachable' | 'no-gpu' | null;

/**
 * Asks LibreHardwareMonitor's web server for the GPU memory. Never throws: a failed read returns
 * `null` with the reason.
 */
export async function fetchVram(
	api: WidgetApi,
	url: string
): Promise<{ vram: Vram | null; error: VramError }> {
	try {
		const response = await Promise.race([
			api.fetch(url, { method: 'GET' }),
			new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 900))
		]);
		if (!response.ok) return { vram: null, error: 'unreachable' };
		const vram = readVram((await response.json()) as LhmNode);
		return { vram, error: vram ? null : 'no-gpu' };
	} catch {
		return { vram: null, error: 'unreachable' };
	}
}

export { bytes as parseBytes };
