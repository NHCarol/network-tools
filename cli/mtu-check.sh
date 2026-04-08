#!/bin/bash
#
# mtu-check.sh — DMVPN Path MTU Discovery Tool
# Mutualink Field Installation Utility
#
# Performs binary search using ICMP with DF (Don't Fragment) bit set
# to find the maximum unfragmented payload through the DMVPN tunnel,
# then calculates effective MTU and overhead headroom.
#
# Usage:  sudo ./mtu-check.sh <hub-tunnel-ip> [-v] [-i <interface>] [-t <timeout>]
#

set -euo pipefail

# ── Defaults ──────────────────────────────────────────────────────
VERBOSE=0
IFACE=""
TIMEOUT=2
PING_COUNT=1
MIN_PAYLOAD=100
MAX_PAYLOAD=1500

# ── DMVPN Overhead Constants ─────────────────────────────────────
IP_HEADER=20
GRE_HEADER=24
IPSEC_ESP_HEADER=22
IPSEC_ESP_TRAILER=22
IPSEC_OVERHEAD=$((IPSEC_ESP_HEADER + IPSEC_ESP_TRAILER))
TOTAL_DMVPN_OVERHEAD=$((IP_HEADER + GRE_HEADER + IPSEC_OVERHEAD))

# ── Colors ───────────────────────────────────────────────────────
if [ -t 1 ]; then
    RED='\033[0;31m'
    GREEN='\033[0;32m'
    YELLOW='\033[1;33m'
    CYAN='\033[0;36m'
    BOLD='\033[1m'
    DIM='\033[2m'
    RESET='\033[0m'
else
    RED='' GREEN='' YELLOW='' CYAN='' BOLD='' DIM='' RESET=''
fi

# ── Functions ────────────────────────────────────────────────────

usage() {
    cat <<EOF
${BOLD}mtu-check.sh${RESET} — DMVPN Path MTU Discovery

${BOLD}USAGE${RESET}
    sudo ./mtu-check.sh <hub-tunnel-ip> [options]

${BOLD}ARGUMENTS${RESET}
    hub-tunnel-ip    Tunnel IP of the DMVPN hub to probe

${BOLD}OPTIONS${RESET}
    -v               Verbose output (overhead breakdown, search details)
    -i <interface>   Bind to specific interface (e.g., eth0, wwan0)
    -t <timeout>     Ping timeout in seconds (default: 2)
    -h               Show this help

${BOLD}EXAMPLES${RESET}
    sudo ./mtu-check.sh 10.255.0.1
    sudo ./mtu-check.sh 10.255.0.1 -v
    sudo ./mtu-check.sh 10.255.0.1 -v -i wwan0 -t 3

EOF
    exit 0
}

log_verbose() {
    if [ "$VERBOSE" -eq 1 ]; then
        echo -e "${DIM}  $1${RESET}"
    fi
}

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        echo -e "${RED}ERROR:${RESET} This tool requires root privileges (raw ICMP with DF bit)."
        echo "       Run with: sudo ./mtu-check.sh $*"
        exit 1
    fi
}

check_reachable() {
    local target="$1"
    echo -e "${DIM}Checking reachability to ${target}...${RESET}"
    if ! ping -c 1 -W 2 "$target" &>/dev/null; then
        echo -e "${RED}ERROR:${RESET} Target ${target} is not reachable via ICMP."
        echo "       Verify tunnel is up and host responds to ping."
        exit 1
    fi
    echo -e "${GREEN}✓${RESET} Target is reachable"
    echo ""
}

probe_mtu() {
    local target="$1"
    local payload_size="$2"
    local iface_opt=""
    [ -n "$IFACE" ] && iface_opt="-I $IFACE"
    
    ping -M do -s "$payload_size" -c "$PING_COUNT" -W "$TIMEOUT" $iface_opt "$target" &>/dev/null
}

binary_search_mtu() {
    local target="$1"
    local low=$MIN_PAYLOAD
    local high=$MAX_PAYLOAD

    log_verbose "Starting binary search: ${low}-${high} bytes"

    if ! probe_mtu "$target" "$low"; then
        echo -e "${RED}ERROR:${RESET} Even ${low}-byte payload is too large."
        echo "       The path MTU is critically low — check LTE signal or VPN config."
        exit 1
    fi

    while [ $((high - low)) -gt 1 ]; do
        mid=$(( (low + high) / 2 ))
        if probe_mtu "$target" "$mid"; then
            log_verbose "  ${GREEN}✓${RESET} ${mid} bytes — fits"
            low=$mid
        else
            log_verbose "  ${RED}✗${RESET} ${mid} bytes — too large"
            high=$mid
        fi
    done

    echo "$low"
}

# ── Parse Arguments ──────────────────────────────────────────────

if [ $# -lt 1 ] || [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
    usage
fi

TARGET="$1"
shift

while getopts "vi:t:h" opt; do
    case $opt in
        v) VERBOSE=1 ;;
        i) IFACE="$OPTARG" ;;
        t) TIMEOUT="$OPTARG" ;;
        h) usage ;;
        *) usage ;;
    esac
done

# ── Main ─────────────────────────────────────────────────────────

check_root "$TARGET"

echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════╗${RESET}"
echo -e "${BOLD}║   DMVPN Path MTU Discovery — Mutualink      ║${RESET}"
echo -e "${BOLD}╚══════════════════════════════════════════════╝${RESET}"
echo ""
echo -e "  Target:     ${CYAN}${TARGET}${RESET}"
[ -n "$IFACE" ] && echo -e "  Interface:  ${CYAN}${IFACE}${RESET}"
echo -e "  Timeout:    ${TIMEOUT}s per probe"
echo ""

check_reachable "$TARGET"

RESULT=$(binary_search_mtu "$TARGET" | tail -1)
MAX_ICMP_PAYLOAD=$RESULT

IP_HEADER_SIZE=20
ICMP_HEADER_SIZE=8
PATH_MTU=$((MAX_ICMP_PAYLOAD + IP_HEADER_SIZE + ICMP_HEADER_SIZE))

RECOMMENDED_TUNNEL_MTU=$((PATH_MTU - TOTAL_DMVPN_OVERHEAD))
RECOMMENDED_MSS=$((RECOMMENDED_TUNNEL_MTU - 40))

echo ""
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo -e "${BOLD}  RESULTS${RESET}"
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo ""
echo -e "  ${DIM}Path MTU (discovered):${RESET}    ${GREEN}${PATH_MTU}${RESET} bytes"
echo ""

if [ "$VERBOSE" -eq 1 ]; then
    echo -e "  ${BOLD}── DMVPN Overhead Breakdown ──${RESET}"
    echo ""
    echo -e "  ${DIM}Outer IP header:${RESET}           ${IP_HEADER} bytes"
    echo -e "  ${DIM}GRE header (mGRE):${RESET}         ${GRE_HEADER} bytes"
    echo -e "  ${DIM}IPsec ESP (header + trailer):${RESET} ${IPSEC_OVERHEAD} bytes"
    echo -e "  ${DIM}──────────────────────────${RESET}"
    echo -e "  ${DIM}Total DMVPN overhead:${RESET}      ${TOTAL_DMVPN_OVERHEAD} bytes"
    echo ""
fi

echo -e "  ${BOLD}── Recommended Values ──${RESET}"
echo ""
echo -e "  ${DIM}Path MTU:${RESET}                  ${PATH_MTU} bytes"
echo -e "  ${DIM}− DMVPN overhead (${TOTAL_DMVPN_OVERHEAD}):${RESET}       ${RECOMMENDED_TUNNEL_MTU} bytes"
echo -e "  ${DIM}= Tunnel MTU:${RESET}              ${CYAN}${RECOMMENDED_TUNNEL_MTU}${RESET} bytes"
echo ""
echo -e "  ${DIM}Tunnel MTU:${RESET}                ${RECOMMENDED_TUNNEL_MTU} bytes"
echo -e "  ${DIM}− IP+TCP headers (40):${RESET}     ${RECOMMENDED_MSS} bytes"
echo -e "  ${DIM}= TCP MSS:${RESET}                 ${CYAN}${RECOMMENDED_MSS}${RESET} bytes"
echo ""

if [ "$RECOMMENDED_TUNNEL_MTU" -lt 1400 ]; then
    echo -e "  ${YELLOW}⚠  WARNING:${RESET} Tunnel MTU < 1400 — LTE link may be congested"
    echo -e "     ${DIM}Consider checking signal strength or carrier throttling${RESET}"
    echo ""
fi

if [ "$VERBOSE" -eq 1 ]; then
    echo -e "  ${BOLD}── Cisco Config Snippet ──${RESET}"
    echo ""
    echo -e "  ${DIM}interface Tunnel0${RESET}"
    echo -e "  ${DIM} ip mtu ${RECOMMENDED_TUNNEL_MTU}${RESET}"
    echo -e "  ${DIM} ip tcp adjust-mss ${RECOMMENDED_MSS}${RESET}"
    echo ""
fi

echo ""
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo -e "${DIM}  $(date '+%Y-%m-%d %H:%M:%S %Z')${RESET}"
echo ""
