const unit = (name: string, digits = 0) =>
	new Intl.NumberFormat(undefined, { style: 'unit', unit: name, maximumFractionDigits: digits });
export const percent = unit('percent');
export const celsius = unit('celsius');
const speeds = ['bit', 'kilobit', 'megabit', 'gigabit'];

/** Formats bytes per second as bits per second, with the Task Manager units (kb/s, Mb/s, ...). */
export function speed(bytes: number) {
	let value = bytes * 8;
	let step = 0;
	while (value >= 1000 && step < speeds.length - 1) {
		value /= 1000;
		step++;
	}
	return unit(`${speeds[step]}-per-second`, value < 10 ? 1 : 0).format(value);
}

/** Formats bytes as gigabytes (binary, as Task Manager does), with one decimal below 100 GB. */
export function gigabytes(bytes: number) {
	const value = bytes / 1024 ** 3;
	return unit('gigabyte', value < 100 ? 1 : 0).format(value);
}

const fixed = (digits: number) =>
	new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const whole = fixed(0);
const two = fixed(2);
const three = fixed(3);

/** Watts: "142 W". (`Intl` has no watt unit.) */
export const watts = (value: number) => `${whole.format(value)} W`;
/** CPU clocks, given in MHz, as gigahertz: "4.85 GHz". */
export const gigahertz = (mhz: number) => `${two.format(mhz / 1000)} GHz`;
/** GPU clocks: "2,610 MHz". */
export const megahertz = (value: number) => `${whole.format(value)} MHz`;
/** Fan speeds: "1,240 RPM". */
export const rpm = (value: number) => `${whole.format(value)} RPM`;
/** Voltages: "1.250 V", or "0.95 V" below 1 V. */
export const volts = (value: number) => `${(value < 1 ? two : three).format(value)} V`;
