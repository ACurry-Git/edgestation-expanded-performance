# Performance (Expanded with Libre HW Monitor)

[EdgeStation](https://github.com/chainlist/edgestation)'s built-in Performance widget, plus 12
sensors that EdgeStation does not read on its own, from
[LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)'s local web
server.

## Metrics

Marked **(LHM)** in the widget's settings, these need LibreHardwareMonitor:

| Metric | Shows |
| --- | --- |
| CPU temperature | Tctl/Tdie on AMD, package on Intel |
| CPU busiest core | The busiest core's load next to total load, to spot a maxed-out thread |
| CPU clock | Average and fastest core, in GHz |
| CPU power | Package power, in W |
| CPU core voltage | Vcore, in V |
| GPU hot spot and memory temperature | Hot spot, and memory junction (NVIDIA) or memory (AMD) |
| GPU memory used | In GB (with the card's total) or % |
| GPU clock | Core and memory, in MHz |
| GPU power | In W |
| CPU + GPU power | The two added up |
| Fan speeds | Fastest GPU fan and fastest CPU/case fan, in RPM |
| Drive temperature | The hottest drive, with its name |

The built-in metrics are all still here: CPU load (with top programs), GPU load, GPU temperature,
memory usage, internet usage, Wi-Fi network and machine name. One widget can replace the built-in
one.

Which sensors exist depends on the PC: CPU/case fans and voltages need LibreHardwareMonitor to
support the motherboard's sensor chip, and memory junction temperature is on some NVIDIA cards
only. A metric the PC doesn't report says so.

## Setup

1. Install LibreHardwareMonitor, for example with
   `winget install --id LibreHardwareMonitor.LibreHardwareMonitor -e`, and start it as
   administrator (CPU power, clocks and voltages need it).
2. In LibreHardwareMonitor, turn on **Options → Remote Web Server → Run** (port 8085), and
   **Options → Run On Windows Startup** so it is always there.
3. Add the widget to a page and choose a metric.
4. Optionally, pick how often it reads with **Update every** (0.5, 1, 2, 5 or 10 seconds; 1 second
   by default). The chart always holds the last 60 readings, so a slower rate shows a longer span,
   for example 5 minutes at 5 seconds.

The widget only connects to `http://localhost:8085/data.json` on your own PC (you can change the
address in its settings). If Windows Firewall asks about LibreHardwareMonitor, you can cancel:
local connections still work. If LibreHardwareMonitor isn't running, the widget says so.

## Build

```sh
npm ci
npm run build   # dist/main.js
```

Releases are built by `.github/workflows/release.yml`: bump `version` in `manifest.json`, then push
a tag such as `v1.1.1`.

## License

GPL-3.0. Based on the Performance widget of [EdgeStation](https://github.com/chainlist/edgestation),
which is GPL-3.0.
