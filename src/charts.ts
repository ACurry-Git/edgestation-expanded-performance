import type { SystemInfo, WidgetSettingValues } from '@edgestation/sdk';
import { celsius, gigabytes, gigahertz, megahertz, percent, rpm, speed, volts, watts } from './format.ts';
import { read, type Sensors } from './lhm.ts';

/** A reading of the machine, plus LibreHardwareMonitor's sensors when the metric needs them. */
export type Reading = SystemInfo & { lhm?: Sensors | null };

/** One line of the chart. `icon` marks the value of the line if the chart has two lines. */
interface Series {
	icon?: string;
	read: (reading: Reading) => number | undefined;
}

interface Chart {
	label: string;
	/** A shorter label, for the one line of closed Ambient. */
	short: string;
	format: (value: number) => string;
	/** Top of the chart. If not set, the top is the highest value shown, but not below `min`. */
	max?: number;
	min?: number;
	series: Series[];
	/** The number of programs with the highest load to show over the chart. */
	top?: number;
	/** The metric reads LibreHardwareMonitor's sensors. */
	lhm?: boolean;
	/** The top of the chart from the latest reading, such as the card's total memory. */
	maxOf?: (reading: Reading) => number | undefined;
	/** Added to the label from the latest reading, such as the hottest drive's name. */
	detail?: (reading: Reading) => string | undefined;
}

/** The sensors of a reading, or none. */
const lhm = (r: Reading): Sensors => r.lhm ?? [];

type Period = Exclude<keyof SystemInfo['net'], 'down' | 'up'>;

/** The width of the chart in readings, one each poll (1 minute at the default 1 second). */
export const HISTORY = 60;

/** The choices of the "Update every" setting, in milliseconds. */
export const POLL_RATES = [500, 1000, 2000, 5000, 10000];

/** The milliseconds between readings of a `pollRate` setting. 1 second if it is not a choice. */
export function pollInterval(value: unknown): number {
	const ms = Number(value);
	return POLL_RATES.includes(ms) ? ms : 1000;
}

const PERIODS: Record<string, string> = {
	now: '',
	avg1m: ' · 1 min avg',
	avg5m: ' · 5 min avg',
	avg15m: ' · 15 min avg'
};
const DIRECTIONS: Record<string, string> = { down: 'Download', up: 'Upload', both: 'Internet' };
/**
 * In closed Ambient, the arrows tell that the values are speeds, so the label of an average names
 * only its period. Two speeds leave little room for it.
 */
const SHORT_PERIODS: Record<string, string> = {
	now: 'Net',
	avg1m: '1 min',
	avg5m: '5 min',
	avg15m: '15 min'
};

/** Returns the chart of a numeric metric. `undefined` for text metrics (Wi-Fi, machine name). */
export function numeric({
	metric,
	direction,
	period,
	top,
	vramShow
}: Readonly<WidgetSettingValues>): Chart | undefined {
	switch (metric) {
		case 'cpuLoad':
			return {
				label: 'CPU load',
				short: 'CPU',
				format: percent.format,
				max: 100,
				series: [{ read: (r) => r.cpu.load }],
				top: Number(top)
			};
		case 'memory':
			return {
				label: 'Memory usage',
				short: 'Memory',
				format: percent.format,
				max: 100,
				series: [{ read: (r) => (r.memory.used / r.memory.total) * 100 }]
			};
		case 'gpuLoad':
			return {
				label: 'GPU load',
				short: 'GPU',
				format: percent.format,
				max: 100,
				series: [{ read: (r) => r.gpu?.load }]
			};
		case 'gpuTemp':
			return {
				label: 'GPU temperature',
				short: 'GPU temp',
				format: celsius.format,
				max: 100,
				series: [{ read: (r) => r.gpu?.temperature }]
			};
		case 'gpuMemory': {
			const vram = (r: Reading) => read.vram(lhm(r));
			const total = (r: Reading) => {
				const v = vram(r);
				return v && gigabytes(v.total);
			};
			return vramShow === 'percent'
				? {
						label: 'GPU memory',
						short: 'VRAM',
						format: percent.format,
						max: 100,
						lhm: true,
						detail: total,
						series: [
							{
								read: (r) => {
									const v = vram(r);
									return v && (v.used / v.total) * 100;
								}
							}
						]
					}
				: {
						label: 'GPU memory',
						short: 'VRAM',
						format: gigabytes,
						min: 1024 ** 3,
						lhm: true,
						// The top of the chart is the card's total memory.
						maxOf: (r) => vram(r)?.total,
						detail: total,
						series: [{ read: (r) => vram(r)?.used }]
					};
		}
		case 'cpuTemp':
			return {
				label: 'CPU temperature',
				short: 'CPU temp',
				format: celsius.format,
				max: 100,
				lhm: true,
				series: [{ read: (r) => read.cpuTemp(lhm(r)) }]
			};
		case 'cpuPower':
			return {
				label: 'CPU power',
				short: 'CPU W',
				format: watts,
				min: 50,
				lhm: true,
				series: [{ read: (r) => read.cpuPower(lhm(r)) }]
			};
		case 'gpuPower':
			return {
				label: 'GPU power',
				short: 'GPU W',
				format: watts,
				min: 50,
				lhm: true,
				series: [{ read: (r) => read.gpuPower(lhm(r)) }]
			};
		case 'totalPower':
			return {
				label: 'CPU + GPU power',
				short: 'Power',
				format: watts,
				min: 100,
				lhm: true,
				series: [{ read: (r) => read.totalPower(lhm(r)) }]
			};
		case 'gpuHotSpot':
			return {
				label: 'GPU hot spot · memory',
				short: 'GPU hot',
				format: celsius.format,
				max: 110,
				lhm: true,
				series: [
					{ icon: 'Hot spot', read: (r) => read.gpuHotSpot(lhm(r)) },
					{ icon: 'Memory', read: (r) => read.gpuMemoryTemp(lhm(r)) }
				]
			};
		case 'cpuClock':
			return {
				label: 'CPU clock',
				short: 'CPU GHz',
				format: gigahertz,
				min: 1000,
				lhm: true,
				series: [
					{ icon: 'Avg', read: (r) => read.cpuClocks(lhm(r)).average },
					{ icon: 'Max', read: (r) => read.cpuClocks(lhm(r)).fastest }
				]
			};
		case 'gpuClock':
			return {
				label: 'GPU clock',
				short: 'GPU MHz',
				format: megahertz,
				min: 1000,
				lhm: true,
				series: [
					{ icon: 'Core', read: (r) => read.gpuCoreClock(lhm(r)) },
					{ icon: 'Memory', read: (r) => read.gpuMemoryClock(lhm(r)) }
				]
			};
		case 'fans':
			return {
				label: 'Fan speeds',
				short: 'Fans',
				format: rpm,
				min: 1000,
				lhm: true,
				series: [
					{ icon: 'GPU', read: (r) => read.gpuFan(lhm(r)) },
					{ icon: 'System', read: (r) => read.systemFan(lhm(r)) }
				]
			};
		case 'coreMax':
			return {
				label: 'CPU busiest core · total',
				short: 'Core max',
				format: percent.format,
				max: 100,
				lhm: true,
				series: [
					{ icon: 'Core', read: (r) => read.coreMax(lhm(r)) },
					{ icon: 'Total', read: (r) => r.cpu.load }
				]
			};
		case 'driveTemp':
			return {
				label: 'Drive temperature',
				short: 'SSD temp',
				format: celsius.format,
				max: 90,
				lhm: true,
				detail: (r) => read.driveTemp(lhm(r))?.drive,
				series: [{ read: (r) => read.driveTemp(lhm(r))?.value }]
			};
		case 'cpuVoltage':
			return {
				label: 'CPU core voltage',
				short: 'Vcore',
				format: volts,
				min: 1.5,
				lhm: true,
				series: [{ read: (r) => read.cpuVoltage(lhm(r)) }]
			};
		case 'net': {
			const rate = (r: SystemInfo) => (period === 'now' ? r.net : r.net[period as Period]);
			const down: Series = { icon: '↓', read: (r) => rate(r).down };
			const up: Series = { icon: '↑', read: (r) => rate(r).up };
			const series: Record<string, Series[]> = { down: [down], up: [up], both: [down, up] };
			return {
				label: DIRECTIONS[direction] + PERIODS[period],
				short: SHORT_PERIODS[period],
				format: speed,
				// No fixed `max`. The minimum top is 100 kb/s (in bytes), so the line of an idle
				// network stays flat.
				min: 12_500,
				series: series[direction]
			};
		}
	}
}
