#!/usr/bin/env python3
"""
LTE Link Quality Probe — CLI Companion
DMVPN Spoke Pre-Deployment Assessment (ICMP)

Usage:
    python3 lte-probe.py                          # defaults: 50 pings to 1.1.1.1
    python3 lte-probe.py -t 10.0.0.1              # target hub management IP
    python3 lte-probe.py -t 10.0.0.1 -c 100 -i 1 # 100 pings, 1s interval
    python3 lte-probe.py --export                  # save results to file
    python3 lte-probe.py --continuous              # run until Ctrl+C
"""

import subprocess
import sys
import os
import re
import time
import argparse
import signal
import platform
from datetime import datetime
from statistics import mean, stdev

# ── ANSI Colors ──────────────────────────────────────────────────────────────

class C:
    RESET   = "\033[0m"
    BOLD    = "\033[1m"
    DIM     = "\033[2m"
    GREEN   = "\033[38;5;82m"
    YELLOW  = "\033[38;5;220m"
    ORANGE  = "\033[38;5;208m"
    RED     = "\033[38;5;196m"
    CYAN    = "\033[38;5;45m"
    BLUE    = "\033[38;5;33m"
    GRAY    = "\033[38;5;240m"
    WHITE   = "\033[38;5;255m"
    BG_GREEN  = "\033[48;5;22m"
    BG_YELLOW = "\033[48;5;94m"
    BG_ORANGE = "\033[48;5;130m"
    BG_RED    = "\033[48;5;52m"

# ── Thresholds (matched to web app) ─────────────────────────────────────────

THRESHOLDS = {
    "latency":     {"excellent": 80, "good": 150, "fair": 300},
    "jitter":      {"excellent": 15, "good": 30,  "fair": 60},
    "packet_loss": {"excellent": 0.5, "good": 1.5, "fair": 3.0},
}

def rate(val, metric):
    t = THRESHOLDS[metric]
    if val <= t["excellent"]: return ("EXCELLENT", C.GREEN)
    if val <= t["good"]:      return ("GOOD",      C.GREEN)
    if val <= t["fair"]:      return ("FAIR",       C.YELLOW)
    return ("POOR", C.RED)

def overall_quality(avg_lat, jitter, loss):
    scores = []
    for val, metric in [(avg_lat, "latency"), (jitter, "jitter"), (loss, "packet_loss")]:
        t = THRESHOLDS[metric]
        if val <= t["excellent"]: scores.append(4)
        elif val <= t["good"]:    scores.append(3)
        elif val <= t["fair"]:    scores.append(2)
        else:                     scores.append(1)
    avg = sum(scores) / 3
    if avg >= 3.5: return ("DMVPN READY",  C.BG_GREEN,  C.GREEN,  "Link quality supports tunnel establishment")
    if avg >= 2.5: return ("MARGINAL",     C.BG_YELLOW, C.YELLOW, "Tunnel may be unstable — monitor closely")
    if avg >= 1.5: return ("DEGRADED",     C.BG_ORANGE, C.ORANGE, "Expect NHRP timeouts and SA renegotiations")
    return ("UNSUITABLE", C.BG_RED, C.RED, "Link quality insufficient for reliable DMVPN")

# ── Ping execution ──────────────────────────────────────────────────────────

def do_ping(target, timeout_sec=5):
    """Send one ICMP ping. Returns RTT in ms or None on failure."""
    is_win = platform.system().lower() == "windows"
    cmd = ["ping", "-n" if is_win else "-c", "1",
           "-w" if is_win else "-W", str(timeout_sec * (1000 if is_win else 1)),
           target]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec + 2)
        match = re.search(r"time[=<]\s*([\d.]+)\s*ms", result.stdout)
        if match:
            return float(match.group(1))
    except (subprocess.TimeoutExpired, Exception):
        pass
    return None

# ── Display helpers ──────────────────────────────────────────────────────────

def banner(target, count, interval):
    print()
    print(f"  {C.CYAN}{C.BOLD}⚡ LTE LINK QUALITY PROBE{C.RESET}  {C.DIM}— ICMP CLI{C.RESET}")
    print(f"  {C.GRAY}{'─' * 48}{C.RESET}")
    print(f"  {C.DIM}Target:{C.RESET}   {C.WHITE}{target}{C.RESET}")
    print(f"  {C.DIM}Probes:{C.RESET}   {C.WHITE}{count if count else '∞ (Ctrl+C to stop)'}{C.RESET}")
    print(f"  {C.DIM}Interval:{C.RESET} {C.WHITE}{interval}s{C.RESET}")
    print(f"  {C.DIM}Started:{C.RESET}  {C.WHITE}{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}{C.RESET}")
    print(f"  {C.GRAY}{'─' * 48}{C.RESET}")
    print()

def print_probe(seq, rtt, running_stats):
    """Print a single probe result with running stats."""
    seq_str = f"[{seq:>4}]"

    if rtt is not None:
        if rtt > THRESHOLDS["latency"]["fair"]:
            color = C.RED
            flag = " ▲ HIGH"
        elif rtt > THRESHOLDS["latency"]["good"]:
            color = C.YELLOW
            flag = " ▲"
        else:
            color = C.GREEN
            flag = ""
        rtt_str = f"{rtt:>8.1f} ms"
        print(f"  {C.GRAY}{seq_str}{C.RESET} {color}{rtt_str}{flag}{C.RESET}", end="")
    else:
        print(f"  {C.GRAY}{seq_str}{C.RESET} {C.RED}{'TIMEOUT':>8}    ✗{C.RESET}", end="")

    if running_stats["count"] >= 3:
        avg = running_stats["avg"]
        jit = running_stats["jitter"]
        loss = running_stats["loss"]
        _, avg_c = rate(avg, "latency")
        _, jit_c = rate(jit, "jitter")
        _, loss_c = rate(loss, "packet_loss")
        print(f"  {C.DIM}│{C.RESET} "
              f"{C.DIM}avg:{C.RESET}{avg_c}{avg:>6.0f}{C.RESET} "
              f"{C.DIM}jit:{C.RESET}{jit_c}{jit:>5.0f}{C.RESET} "
              f"{C.DIM}loss:{C.RESET}{loss_c}{loss:>5.1f}%{C.RESET}", end="")
    print()

def print_summary(results, target):
    """Print final summary report."""
    total = len(results)
    if total == 0:
        print(f"\n  {C.RED}No results collected.{C.RESET}\n")
        return None

    successes = [r for r in results if r is not None]
    failures = total - len(successes)
    loss_pct = (failures / total) * 100

    if len(successes) == 0:
        print(f"\n  {C.RED}All probes failed.{C.RESET}\n")
        return None

    rtts = successes
    avg = mean(rtts)
    minimum = min(rtts)
    maximum = max(rtts)
    stddev = stdev(rtts) if len(rtts) > 1 else 0

    jitter = 0
    if len(rtts) > 1:
        diffs = [abs(rtts[i+1] - rtts[i]) for i in range(len(rtts) - 1)]
        jitter = mean(diffs)

    print()
    print(f"  {C.BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━{C.RESET}")
    print(f"  {C.BOLD}SUMMARY{C.RESET}  {C.DIM}— {target}{C.RESET}")
    print(f"  {C.GRAY}{'─' * 48}{C.RESET}")
    print()

    lat_label, lat_color = rate(avg, "latency")
    jit_label, jit_color = rate(jitter, "jitter")
    loss_label, loss_color = rate(loss_pct, "packet_loss")

    print(f"  {C.DIM}Latency (avg):{C.RESET}   {lat_color}{avg:>6.1f} ms{C.RESET}  {C.DIM}[{lat_label}]{C.RESET}")
    print(f"  {C.DIM}Jitter:{C.RESET}          {jit_color}{jitter:>6.1f} ms{C.RESET}  {C.DIM}[{jit_label}]{C.RESET}")
    print(f"  {C.DIM}Packet Loss:{C.RESET}     {loss_color}{loss_pct:>6.1f} %{C.RESET}  {C.DIM}[{loss_label}]{C.RESET}")
    print()
    print(f"  {C.DIM}Min / Max:{C.RESET}      {minimum:>6.1f} / {maximum:.1f} ms")
    print(f"  {C.DIM}Std Dev:{C.RESET}        {stddev:>6.1f} ms")
    print(f"  {C.DIM}Probes:{C.RESET}         {len(successes)}/{total} successful")
    print()

    quality_label, bg_color, fg_color, detail = overall_quality(avg, jitter, loss_pct)
    print(f"  {bg_color} {quality_label:^14} {C.RESET}  {fg_color}{detail}{C.RESET}")
    print()
    print(f"  {C.GRAY}{'─' * 48}{C.RESET}")
    print()

    return {
        "avg": avg, "jitter": jitter, "loss": loss_pct,
        "min": minimum, "max": maximum, "stddev": stddev,
        "total": total, "successes": len(successes)
    }

def print_histogram(results):
    """Print ASCII histogram of RTT distribution."""
    rtts = [r for r in results if r is not None]
    if len(rtts) < 5:
        return

    print(f"  {C.BOLD}RTT DISTRIBUTION{C.RESET}")
    print(f"  {C.GRAY}{'─' * 48}{C.RESET}")
    print()

    bins = 10
    minimum = min(rtts)
    maximum = max(rtts)
    bin_width = (maximum - minimum) / bins if maximum > minimum else 1
    
    hist = [0] * bins
    for rtt in rtts:
        idx = int((rtt - minimum) / bin_width) if bin_width > 0 else 0
        if idx >= bins:
            idx = bins - 1
        hist[idx] += 1

    max_count = max(hist)
    scale = 30 / max_count if max_count > 0 else 1

    for i in range(bins):
        lower = minimum + i * bin_width
        upper = lower + bin_width
        bar_len = int(hist[i] * scale)
        bar = "█" * bar_len
        print(f"  {lower:>6.0f}-{upper:<6.0f} {C.CYAN}{bar}{C.RESET} {hist[i]}")

    print()

def export_report(results, target, stats, filename=None):
    """Export results to text file."""
    if filename is None:
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"lte_probe_{target.replace('.', '_')}_{timestamp}.txt"

    with open(filename, 'w') as f:
        f.write("=" * 60 + "\n")
        f.write("LTE LINK QUALITY PROBE — REPORT\n")
        f.write("=" * 60 + "\n\n")
        f.write(f"Target:    {target}\n")
        f.write(f"Timestamp: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
        f.write(f"Probes:    {stats['total']} ({stats['successes']} successful)\n\n")
        f.write("-" * 60 + "\n")
        f.write("METRICS\n")
        f.write("-" * 60 + "\n\n")
        f.write(f"Latency (avg):  {stats['avg']:.1f} ms\n")
        f.write(f"Jitter:         {stats['jitter']:.1f} ms\n")
        f.write(f"Packet Loss:    {stats['loss']:.1f} %\n")
        f.write(f"Min / Max:      {stats['min']:.1f} / {stats['max']:.1f} ms\n")
        f.write(f"Std Dev:        {stats['stddev']:.1f} ms\n\n")

        quality_label, _, _, detail = overall_quality(stats['avg'], stats['jitter'], stats['loss'])
        f.write(f"Overall Assessment: {quality_label}\n")
        f.write(f"{detail}\n\n")

        f.write("-" * 60 + "\n")
        f.write("RAW DATA\n")
        f.write("-" * 60 + "\n\n")
        for i, rtt in enumerate(results, 1):
            f.write(f"[{i:>4}] {rtt:.1f if rtt else 'TIMEOUT':>10}\n")

    print(f"  {C.GREEN}✓{C.RESET} Report exported to: {C.WHITE}{filename}{C.RESET}\n")

# ── Main ─────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="LTE Link Quality Probe — ICMP CLI")
    parser.add_argument("-t", "--target", default="1.1.1.1", help="Target IP (default: 1.1.1.1)")
    parser.add_argument("-c", "--count", type=int, default=50, help="Number of probes (default: 50)")
    parser.add_argument("-i", "--interval", type=float, default=0.5, help="Interval between probes in seconds (default: 0.5)")
    parser.add_argument("--timeout", type=int, default=5, help="Timeout per probe in seconds (default: 5)")
    parser.add_argument("--continuous", action="store_true", help="Run continuously until Ctrl+C")
    parser.add_argument("--export", action="store_true", help="Export results to file")
    parser.add_argument("--export-file", metavar="FILE", help="Export results to specific file")
    parser.add_argument("--histogram", action="store_true", help="Show RTT distribution histogram")
    parser.add_argument("--no-color", action="store_true", help="Disable color output")
    args = parser.parse_args()

    if args.no_color:
        for attr in dir(C):
            if not attr.startswith("_"):
                setattr(C, attr, "")

    count = None if args.continuous else args.count
    results = []
    running_stats = {"count": 0, "avg": None, "jitter": None, "loss": None, "min_rtt": None, "max_rtt": None}
    stopped = False

    def handle_sigint(sig, frame):
        nonlocal stopped
        stopped = True
        print(f"\n\n  {C.YELLOW}⚠ Interrupted — computing results...{C.RESET}")

    signal.signal(signal.SIGINT, handle_sigint)

    banner(args.target, count, args.interval)

    seq = 0
    try:
        while not stopped:
            seq += 1
            if count is not None and seq > count:
                break

            rtt = do_ping(args.target, args.timeout)
            results.append(rtt)

            # Update running stats
            successes = [r for r in results if r is not None]
            running_stats["count"] = len(results)
            if successes:
                running_stats["avg"] = mean(successes)
                running_stats["loss"] = ((len(results) - len(successes)) / len(results)) * 100
                if len(successes) > 1:
                    diffs = [abs(successes[i+1] - successes[i]) for i in range(len(successes) - 1)]
                    running_stats["jitter"] = mean(diffs)

            print_probe(seq, rtt, running_stats)

            if (count is None or seq < count) and not stopped:
                time.sleep(args.interval)

    except KeyboardInterrupt:
        print(f"\n\n  {C.YELLOW}⚠ Interrupted — computing results...{C.RESET}")

    stats = print_summary(results, args.target)

    if stats and args.histogram:
        print_histogram(results)

    if stats and (args.export or args.export_file):
        export_report(results, args.target, stats, args.export_file)

if __name__ == "__main__":
    main()
