# DMVPN Field Tools

A collection of diagnostic and troubleshooting utilities for Cisco DMVPN spoke deployments, purpose-built for field installation teams.

These tools help installers quickly validate connectivity, measure link quality, and diagnose common issues when standing up DMVPN spokes — especially behind LTE connections and restrictive customer firewalls.

## Tools

### CLI Tools

| Tool | Purpose | Requirements |
|------|---------|--------------|
| [`dmvpn_probe.py`](cli/dmvpn_probe.py) | Test firewall readiness for DMVPN (UDP/500, UDP/4500, ESP) | Python 3.8+, root for ESP test |
| [`lte-probe.py`](cli/lte-probe.py) | Measure latency, jitter, and packet loss via ICMP | Python 3.8+, root |
| [`mtu-check.sh`](cli/mtu-check.sh) | Discover path MTU and calculate DMVPN tunnel/MSS values | Bash, root |

### Web Dashboards

| Tool | Purpose | Requirements |
|------|---------|--------------|
| [`lte-link-quality.jsx`](web/lte-link-quality.jsx) | Visual link quality measurement with real-time charts | React environment |
| [`multicast-verifier.jsx`](web/multicast-verifier.jsx) | Guided multicast flow diagnostic checklist | React environment |

## Quick Start

### Firewall Port Check

```bash
# Basic check (UDP/500 and UDP/4500 only)
python3 cli/dmvpn_probe.py <hub-ip>

# Full check including ESP protocol 50 (requires root)
sudo python3 cli/dmvpn_probe.py <hub-ip>

# With longer timeout for high-latency links
sudo python3 cli/dmvpn_probe.py <hub-ip> --timeout 5
```

### LTE Link Quality

```bash
# Quick 50-ping test
python3 cli/lte-probe.py

# Target your hub, export results
sudo python3 cli/lte-probe.py -t <hub-ip> -c 100 --export

# Monitor continuously during spoke configuration
sudo python3 cli/lte-probe.py -t <hub-ip> --continuous
```

### MTU Discovery

```bash
# Discover MTU to hub
sudo ./cli/mtu-check.sh <hub-ip>

# Verbose mode — shows overhead breakdown and Cisco config snippet
sudo ./cli/mtu-check.sh -v <hub-ip>
```

## Installation

```bash
git clone https://github.com/YOUR-USERNAME/dmvpn-tools.git
cd dmvpn-tools

# CLI tools are ready to use
chmod +x cli/mtu-check.sh

# Verify
python3 cli/dmvpn_probe.py --help
```

## DMVPN Quality Thresholds

All tools share these thresholds, calibrated for DMVPN over LTE:

| Metric | Excellent | Good | Fair | Poor |
|--------|-----------|------|------|------|
| Latency | ≤80 ms | ≤150 ms | ≤300 ms | >300 ms |
| Jitter | ≤15 ms | ≤30 ms | ≤60 ms | >60 ms |
| Packet Loss | ≤0.5% | ≤1.5% | ≤3% | >3% |

## Contributing

Contributions welcome! Please open an issue or pull request.

## License

MIT License - see [LICENSE](LICENSE) for details.

## Author

Carol Gardner - Network Architect  
https://github.com/carolgardner-git
