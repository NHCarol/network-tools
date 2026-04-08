# CLI Tools

Command-line diagnostic tools that run on Linux servers behind DMVPN spokes.

## Tools

- **dmvpn_probe.py** - Firewall port/protocol testing (requires root for ESP)
- **lte-probe.py** - Latency, jitter, packet loss measurement (requires root for ICMP)
- **mtu-check.sh** - Path MTU discovery with DMVPN overhead calculation (requires root)

## Requirements

- Python 3.8+ (standard library only - no pip installs needed)
- Bash (for mtu-check.sh)
- Root/sudo access (for raw sockets)

## Quick Usage

```bash
# Firewall check
sudo python3 dmvpn_probe.py <hub-ip>

# Link quality
sudo python3 lte-probe.py -t <hub-ip> -c 100

# MTU discovery
sudo ./mtu-check.sh <hub-ip>
```

All tools include `--help` for detailed options.
