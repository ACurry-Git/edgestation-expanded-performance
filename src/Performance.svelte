<script lang="ts">
	import type { ProgramUsage, WidgetApi } from '@edgestation/sdk';
	import { HISTORY, numeric, pollInterval, type Reading } from './charts.ts';
	import { percent } from './format.ts';
	import { fetchSensors, type LhmError } from './lhm.ts';
	import LineChart from './LineChart.svelte';
	import Programs from './Programs.svelte';

	let props: { api: WidgetApi } = $props();
	// `api` does not change. A changed setting mounts the widget again.
	// svelte-ignore state_referenced_locally
	const { api } = props;
	const { metric } = api.settings;
	const chart = numeric(api.settings);
	const ambient = api.surface === 'ambient';
	const lhmUrl = String(api.settings.lhmUrl || 'http://localhost:8085/data.json').trim();
	/** Milliseconds between readings, from the "Update every" setting. 1 second if unset or invalid. */
	const pollMs = pollInterval(api.settings.pollRate);

	/** Readings after the widget mounted, one each `pollMs`, newest last. */
	let readings = $state.raw<Reading[]>([]);
	let lhmError = $state<LhmError>(null);
	let programs = $state.raw<ProgramUsage[]>([]);
	const latest = $derived(readings.at(-1));
	/** The values of each series, in the same order as `readings`. */
	const history = $derived(chart?.series.map((s) => readings.map(s.read)) ?? []);
	const max = $derived(
		chart?.max ??
			(latest && chart?.maxOf?.(latest)) ??
			Math.max(chart?.min ?? 0, ...history.flat().map((v) => v ?? 0)) * 1.15
	);
	/** The label, with a detail of the latest reading: the card's total memory, the drive's name. */
	const label = $derived.by(() => {
		const detail = latest && chart?.detail?.(latest);
		return detail ? `${chart?.label} · ${detail}` : (chart?.label ?? '');
	});
	/** LibreHardwareMonitor answers, but reports none of the metric's sensors on this PC. */
	const notReported = $derived(
		!!chart?.lhm && !!latest?.lhm && history.every((h) => h.at(-1) == null)
	);
	const hint = $derived(
		!chart?.lhm || !latest
			? ''
			: lhmError === 'unreachable'
				? 'Start LibreHardwareMonitor and its web server'
				: notReported
					? "This PC's sensors don't report it"
					: ''
	);
	/** The text of a missing value. */
	const missing = $derived(chart?.lhm && !lhmError ? 'Not reported' : 'Unavailable');

	/** A read in progress. A slow read (LibreHardwareMonitor can take up to 900 ms) skips the next tick. */
	let busy = false;
	const refresh = api.guard(async () => {
		if (busy) return;
		busy = true;
		try {
			await poll();
		} finally {
			busy = false;
		}
	});
	async function poll() {
		const [reading, top, sensors] = await Promise.all([
			api.system(),
			chart?.top ? api.topPrograms(chart.top) : [],
			chart?.lhm ? fetchSensors(api, lhmUrl) : undefined
		]);
		readings = [...readings.slice(1 - HISTORY), { ...reading, lhm: sensors?.sensors }];
		programs = top;
		lhmError = sensors?.error ?? null;
	}
	api.every(pollMs, refresh);
	refresh();
</script>

<!-- `el` is the size container, so its padding cannot use cqh or cqw. Put the layout in it. -->
{#if ambient}
	<!-- Closed Ambient: one line with a short label and the value, then a small chart of the last
	     minute. With top programs, the busiest program takes the place of the chart. Download and
	     upload together leave no room for it. Wi-Fi network and machine name show their text. -->
	<div class="closed" class:both={chart && chart.series.length > 1}>
		{#if chart}
			<span class="tag">{chart.short}</span>
			{#each chart.series as series, i}
				{@const value = history[i].at(-1)}
				<span class="reading s{i}">
					{#if series.icon}<span class="icon" class:word={series.icon.length > 1}>{series.icon}</span>{/if}<span
						class="number"
						class:unavailable={latest && value == null}
						>{!latest ? '…' : value == null ? missing : chart.format(value)}</span
					>
				</span>
			{/each}
			{#if chart.top}
				{@const busiest = programs[0]}
				<span class="busiest">
					{#if busiest}
						<span class="name">{busiest.name.replace(/\.exe$/i, '')}</span>
						{percent.format(busiest.cpu)}
					{/if}
				</span>
			{:else if chart.series.length === 1}
				<div class="spark"><LineChart {history} {max} /></div>
			{/if}
		{:else}
			<span class="tag">{metric === 'wifi' ? 'Wi-Fi' : 'Machine'}</span>
			<span class="detail">
				{!latest ? '…' : metric === 'wifi' ? (latest.wifi ?? 'Not connected') : latest.hostname}
			</span>
		{/if}
	</div>
{:else if chart}
	<div class="body" class:net={metric === 'net'} class:both={chart.series.length > 1}>
		<p class="label">{label}</p>
		<div class="values">
			{#each chart.series as series, i}
				{@const value = history[i].at(-1)}
				<p class="value s{i}">
					{#if series.icon}<span class="icon" class:word={series.icon.length > 1}>{series.icon}</span>{/if}<span
						class="number"
						class:unavailable={latest && value == null}
						>{!latest ? '…' : value == null ? missing : chart.format(value)}</span
					>
				</p>
			{/each}
		</div>
		<LineChart {history} {max} />
		{#if hint}
			<p class="hint">{hint}</p>
		{/if}
		{#if chart.top}
			<Programs top={chart.top} {programs} />
		{/if}
	</div>
{:else}
	<div class="body text">
		<p class="label">{metric === 'wifi' ? 'Wi-Fi' : 'Machine name'}</p>
		<p class="value">
			{!latest ? '…' : metric === 'wifi' ? (latest.wifi ?? 'Not connected') : latest.hostname}
		</p>
	</div>
{/if}

<style>
	/* cqh and cqw are relative to the cell of the widget, so all parts grow with the cell. */
	.body {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr);
		gap: 3cqh;
		height: 100%;
		padding: min(7cqh, 7cqw);
	}

	.label {
		margin: 0;
		overflow: hidden;
		font-size: min(8cqh, 7cqw);
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--muted-foreground);
	}

	.hint {
		grid-area: 3 / 1;
		align-self: end;
		margin: 0;
		font-size: min(6.5cqh, 5.5cqw);
		color: var(--muted-foreground);
	}

	.values {
		display: flex;
		flex-wrap: wrap;
		column-gap: 1em;
	}

	.value {
		margin: 0;
		font-size: min(26cqh, 21cqw);
		font-weight: 600;
		line-height: 1.05;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	/* Speeds have long units ("Mbit/s" in some languages). A smaler font lets them fit in a
	   1×1 cell. */
	.net .value {
		font-size: min(20cqh, 14cqw);
	}

	.both .value {
		font-size: min(14cqh, 10.5cqw);
	}

	.icon {
		margin-right: 0.15em;
	}

	/* A word ("Hot spot", "Avg") names a value more quietly than an arrow. */
	.icon.word {
		margin-right: 0.3em;
		font-size: 0.45em;
		font-weight: 500;
		color: var(--muted-foreground);
	}

	.unavailable {
		font-size: 0.5em;
		font-weight: 500;
		color: var(--muted-foreground);
	}

	/* Series colors. The chart uses the same colors, so each arrow has the color of its line. */
	:where(.body, .closed) :global(.s0) {
		color: var(--chart-1);
	}

	:where(.body, .closed) :global(.s1) {
		color: var(--chart-2);
	}

	.number {
		color: var(--card-foreground);
	}

	/* Wi-Fi network and machine name show only text, in the vertical center. */
	.text {
		grid-template-rows: auto auto;
		align-content: center;
	}

	.text .value {
		display: -webkit-box;
		overflow: hidden;
		font-size: min(14cqh, 11cqw);
		white-space: normal;
		overflow-wrap: anywhere;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
	}

	/* The height of closed Ambient sets the size of all parts, because it is much wider than it is
	   high. The label gives way first when the line is full. */
	.closed {
		display: flex;
		align-items: center;
		gap: 18cqh;
		height: 100%;
		padding: 0 30cqh;
		white-space: nowrap;
	}

	.tag,
	.busiest,
	.detail {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tag {
		flex: 0 1 auto;
		font-size: 30cqh;
		color: var(--muted-foreground);
	}

	.reading {
		flex: none;
		font-size: 40cqh;
		font-weight: 600;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}

	.both .reading {
		font-size: 34cqh;
	}

	.closed .unavailable {
		font-size: 0.75em;
	}

	.spark {
		flex: 1;
		min-width: 0;
		height: 60cqh;
	}

	.busiest {
		flex: 1;
		font-size: 30cqh;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.busiest .name {
		color: var(--muted-foreground);
	}

	.detail {
		flex: 1;
		font-size: 36cqh;
		font-weight: 600;
	}
</style>
