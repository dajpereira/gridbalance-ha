# Privacy and reporting

The simulator works offline with synthetic inputs. It needs no credentials, Home Assistant access, network endpoints, analytics or persistent browser storage. A CSV is created only on request. Values entered into the simulator can be reflected in the download, so review it before sharing.

Please never upload private configurations, real histories, tokens, backups, logs, serial numbers or screenshots of a live dashboard. Use an invented example. If a concern contains sensitive information, use GitHub private vulnerability reporting when available. Otherwise, request a private contact channel without disclosing details.

The simulator models decisions under simplifying assumptions. It should not be used as an electrical protection system or as a source of commands for equipment.

The separate dashboard card runs in the Home Assistant frontend. It reads configured states and stores entity IDs in the dashboard configuration. It does not send telemetry or invoke services. As with all custom cards, install only reviewed code and restrict dashboard access appropriately.

The optional GridBalance Night integration can issue local commands when activated outside simulation. Restrict access to its switch and settings. Use mock devices during development. See [operating limits](docs/automatic.md).
