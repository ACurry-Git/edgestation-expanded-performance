# Performance + VRAM for EdgeStation

[EdgeStation](https://github.com/chainlist/edgestation)'s built-in Performance widget, plus one
more metric: **GPU memory used**. EdgeStation reads GPU load and temperature but not GPU memory,
so this widget reads it from [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)'s
local web server.

Every metric of the built-in widget is still here (CPU, CPU temperature, GPU, GPU temperature,
memory, network, disk), so one widget can replace it.

## Setup

1. Install LibreHardwareMonitor, for example with
   `winget install --id LibreHardwareMonitor.LibreHardwareMonitor -e`, and start it.
2. In LibreHardwareMonitor, turn on **Options → Remote Web Server → Run** (port 8085), and
   **Options → Run On Windows Startup** so it is always there.
3. Add **Performance + VRAM** to a page and choose the **GPU memory used** metric.

The widget only connects to `http://localhost:8085/data.json` on your own PC. If Windows Firewall
asks about LibreHardwareMonitor, you can cancel: local connections still work.

### Settings for GPU memory

- **Show as**: gigabytes used (the label shows your card's total) or percent of total.
- **LibreHardwareMonitor address**: change it if you run the web server on another port.

If LibreHardwareMonitor is not running, the metric shows *Unavailable* and a hint.

Works with NVIDIA and AMD cards. On a PC with integrated Intel graphics too, the widget picks the
dedicated card.

## Build

```sh
npm ci
npm run build   # dist/main.js
```

Releases are built by `.github/workflows/release.yml`: bump `version` in `manifest.json`, then push
a tag such as `v1.0.1`.

## License

GPL-3.0. Based on the Performance widget of [EdgeStation](https://github.com/chainlist/edgestation),
which is GPL-3.0.
