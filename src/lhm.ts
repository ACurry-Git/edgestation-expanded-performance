import type { WidgetApi } from '@edgestation/sdk';

/**
 * Reads LibreHardwareMonitor's web server (`data.json`) and finds the sensors of each metric.
 *
 * Each sensor of the JSON tree has a `SensorId` such as `/gpu-nvidia/0/temperature/2`: the
 * hardware (`/gpu-nvidia/0`), the sensor type (`temperature`) and an index. Sensor names come
 * from LibreHardwareMonitor's source, and differ between NVIDIA and AMD, and Intel and AMD CPUs,
 * so each metric tries a list of names.
 */

/** A node of LibreHardwareMonitor's data.json tree. */
interface LhmNode {
	Text?: string;
	Value?: string;
	SensorId?: string;
	Children?: LhmNode[];
}

export type Kind = 'cpu' | 'gpu' | 'storage' | 'board' | 'other';

export interface Sensor {
	/** The hardware's id, such as `/gpu-nvidia/0` or `/lpc/nct6798d/0`. */
	hardware: string;
	/** The hardware's name, such as "NVIDIA GeForce RTX 4080". */
	device: string;
	kind: Kind;
	/** `temperature`, `power`, `clock`, `load`, `fan`, `voltage`, `data`, `smalldata`, ... */
	type: string;
	name: string;
	/** The value, in the unit of its text: °C, W, MHz, %, RPM, V. Bytes for data sizes. */
	value: number | undefined;
}

export type Sensors = Sensor[];

const BYTES: Record<string, number> = {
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
 * Parses the number of a formatted value: "4850.0 MHz", "1.250 V", "45,0 °C". LibreHardwareMonitor
 * formats numbers with fixed decimals and no thousands separators, in the PC's locale, so the one
 * "." or "," is the decimal mark. If both appear, the last one is.
 */
function number(digits: string): number | undefined {
	let d = digits.replace(/[\s\u00a0\u202f]/g, '');
	const mark = Math.max(d.lastIndexOf('.'), d.lastIndexOf(','));
	if (mark >= 0) d = d.slice(0, mark).replace(/[.,]/g, '') + '.' + d.slice(mark + 1);
	const value = Number(d);
	return d && Number.isFinite(value) ? value : undefined;
}

/**
 * Parses a formatted LibreHardwareMonitor value. Data sizes ("6345.0 MB") come back in bytes, as
 * the raw values changed units between versions while the text always names its unit.
 */
export function parseValue(text: string | undefined): number | undefined {
	const match = text?.trim().match(/^(-?[\d\s.,  ]+)\s*(.*)$/);
	if (!match) return undefined;
	const value = number(match[1]);
	if (value == null) return undefined;
	const unit = BYTES[match[2].trim().toUpperCase()];
	return unit ? value * unit : value;
}

function kindOf(hardware: string): Kind {
	if (/^\/(amd|intel)cpu\//.test(hardware)) return 'cpu';
	if (hardware.startsWith('/gpu')) return 'gpu';
	if (/^\/(nvme|hdd|ssd|ata|storage|scsi)\b/.test(hardware)) return 'storage';
	if (hardware.startsWith('/lpc/')) return 'board';
	return 'other';
}

/** Flattens the tree into its sensors. A sensor's hardware is its grandparent (hardware > group > sensor). */
export function readSensors(root: LhmNode): Sensors {
	const sensors: Sensors = [];
	const walk = (node: LhmNode, parents: string[]) => {
		const parts = node.SensorId?.split('/');
		if (parts && parts.length >= 4 && node.Text) {
			const hardware = parts.slice(0, -2).join('/');
			sensors.push({
				hardware,
				device: parents.at(-2) ?? '',
				kind: kindOf(hardware),
				type: parts.at(-2)!.toLowerCase(),
				name: node.Text,
				value: parseValue(node.Value)
			});
		}
		for (const child of node.Children ?? []) walk(child, [...parents, node.Text ?? '']);
	};
	walk(root, []);
	return sensors;
}

const has = (s: Sensor) => s.value != null && Number.isFinite(s.value);

/** The sensors of the first CPU. */
function cpu(sensors: Sensors): Sensors {
	const first = sensors.find((s) => s.kind === 'cpu')?.hardware;
	return sensors.filter((s) => s.hardware === first);
}

/** The sensors of the first discrete GPU, or of the integrated one when there is no other. */
function gpu(sensors: Sensors): Sensors {
	const ids = [...new Set(sensors.filter((s) => s.kind === 'gpu').map((s) => s.hardware))];
	const first = ids.find((id) => !id.startsWith('/gpu-intel')) ?? ids[0];
	return sensors.filter((s) => s.hardware === first);
}

/** The value of the first name in `names` that the sensors have, for a type. */
function pick(sensors: Sensors, type: string, names: string[]): number | undefined {
	for (const name of names) {
		const s = sensors.find((s) => s.type === type && s.name === name && has(s));
		if (s) return s.value;
	}
	return undefined;
}

function max(values: (number | undefined)[]): number | undefined {
	const known = values.filter((v): v is number => v != null && Number.isFinite(v));
	return known.length ? Math.max(...known) : undefined;
}

function mean(values: (number | undefined)[]): number | undefined {
	const known = values.filter((v): v is number => v != null && Number.isFinite(v));
	return known.length ? known.reduce((a, b) => a + b, 0) / known.length : undefined;
}

/** Per-core clocks: "Core #1" (AMD), "CPU Core #1", "P-Core #1", "E-Core #1" (Intel). */
const CORE_CLOCK = /^(CPU )?(P-|E-)?Core #\d+$/;

export const read = {
	/** GPU memory in bytes, used and total. */
	vram(sensors: Sensors): { used: number; total: number; gpu: string } | undefined {
		const g = gpu(sensors);
		for (const prefix of ['GPU Memory', 'D3D Dedicated Memory']) {
			const size = (name: string) =>
				g.find((s) => (s.type === 'data' || s.type === 'smalldata') && s.name === name && has(s))?.value;
			const used = size(`${prefix} Used`);
			const free = size(`${prefix} Free`);
			const total = size(`${prefix} Total`) ?? (used != null && free != null ? used + free : undefined);
			if (used != null && total) return { used, total, gpu: g[0]?.device ?? '' };
		}
		return undefined;
	},

	cpuTemp: (s: Sensors) =>
		pick(cpu(s), 'temperature', [
			'Core (Tctl/Tdie)',
			'Core (Tdie)',
			'Core (Tctl)',
			'CPU Package',
			'Core Max',
			'Core Average',
			'CPU Core'
		]),

	cpuPower: (s: Sensors) => pick(cpu(s), 'power', ['Package', 'CPU Package']),

	gpuPower: (s: Sensors) =>
		pick(gpu(s), 'power', ['GPU Package', 'GPU Power', 'GPU PPT', 'GPU Board Power', 'GPU Core']),

	/** CPU + GPU power. Either one alone when the other is not reported. */
	totalPower(s: Sensors) {
		const c = read.cpuPower(s);
		const g = read.gpuPower(s);
		return c == null && g == null ? undefined : (c ?? 0) + (g ?? 0);
	},

	gpuHotSpot: (s: Sensors) => pick(gpu(s), 'temperature', ['GPU Hot Spot']),

	/** NVIDIA's memory junction, or AMD's memory temperature. */
	gpuMemoryTemp: (s: Sensors) => pick(gpu(s), 'temperature', ['GPU Memory Junction', 'GPU Memory']),

	/** CPU core clocks in MHz: the average and the fastest core. */
	cpuClocks(s: Sensors) {
		const cores = cpu(s)
			.filter((x) => x.type === 'clock' && CORE_CLOCK.test(x.name))
			.map((x) => x.value);
		return { average: mean(cores), fastest: max(cores) };
	},

	gpuCoreClock: (s: Sensors) => pick(gpu(s), 'clock', ['GPU Core']),
	gpuMemoryClock: (s: Sensors) => pick(gpu(s), 'clock', ['GPU Memory']),

	/** The fastest GPU fan, in RPM. */
	gpuFan: (s: Sensors) => max(gpu(s).filter((x) => x.type === 'fan').map((x) => x.value)),

	/** The fastest motherboard (CPU and case) fan, in RPM. */
	systemFan: (s: Sensors) =>
		max(s.filter((x) => x.kind === 'board' && x.type === 'fan' && (x.value ?? 0) > 0).map((x) => x.value)),

	/** The busiest core's load, in %. */
	coreMax(s: Sensors) {
		const c = cpu(s).filter((x) => x.type === 'load');
		return (
			pick(c, 'load', ['CPU Core Max']) ??
			max(c.filter((x) => /^CPU Core #\d+/.test(x.name)).map((x) => x.value))
		);
	},

	/**
	 * The hottest drive's temperature, and its name. Each drive counts its main reading: NVMe's
	 * "Composite Temperature", or "Temperature", over its other sensors (such as the controller).
	 */
	driveTemp(s: Sensors): { value: number; drive: string } | undefined {
		const drives = new Map<string, Sensors>();
		for (const x of s) {
			if (x.kind !== 'storage' || x.type !== 'temperature' || !has(x)) continue;
			drives.set(x.hardware, [...(drives.get(x.hardware) ?? []), x]);
		}
		let best: { value: number; drive: string } | undefined;
		for (const temps of drives.values()) {
			const value =
				pick(temps, 'temperature', ['Composite Temperature', 'Temperature']) ??
				max(temps.map((x) => x.value))!;
			if (!best || value > best.value) best = { value, drive: temps[0].device };
		}
		return best;
	},

	cpuVoltage(s: Sensors) {
		const c = cpu(s);
		return (
			pick(c, 'voltage', ['CPU Core', 'Core (SVI2 TFN)', 'Core VIDs']) ??
			pick(
				s.filter((x) => x.kind === 'board'),
				'voltage',
				['Vcore', 'CPU Core', 'CPU VCORE', 'VCore']
			) ??
			max(c.filter((x) => x.type === 'voltage' && /VID$/.test(x.name)).map((x) => x.value))
		);
	}
};

/** What went wrong on the last read, to tell the user how to fix it. */
export type LhmError = 'unreachable' | null;

/**
 * Asks LibreHardwareMonitor's web server for its sensors. Never throws: a failed read returns
 * `null` with the reason.
 */
export async function fetchSensors(
	api: WidgetApi,
	url: string
): Promise<{ sensors: Sensors | null; error: LhmError }> {
	try {
		const response = await Promise.race([
			api.fetch(url, { method: 'GET' }),
			new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 900))
		]);
		if (!response.ok) return { sensors: null, error: 'unreachable' };
		return { sensors: readSensors((await response.json()) as LhmNode), error: null };
	} catch {
		return { sensors: null, error: 'unreachable' };
	}
}
