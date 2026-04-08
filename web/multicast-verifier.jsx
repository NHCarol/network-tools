import { useState } from "react";

const HUBS = [
  { id: "BOS", name: "Boston", ip: "10.201.0.1", tunnels: ["Tunnel100", "Tunnel101", "Tunnel102"] },
  { id: "WLM", name: "Waltham", ip: "10.201.4.1", tunnels: ["Tunnel100", "Tunnel101", "Tunnel102"] },
  { id: "RIN", name: "Richardson", ip: "10.201.8.1", tunnels: ["Tunnel100", "Tunnel101", "Tunnel102"] },
];

const CHECKS = [
  {
    id: "igmp",
    label: "IGMP Groups",
    icon: "G",
    description: "Verify multicast group membership on tunnel interfaces",
    commands: (hub, tunnel) => [
      `show ip igmp groups ${tunnel}`,
      `show ip igmp membership ${tunnel}`,
      `show ip igmp interface ${tunnel}`,
    ],
    whatToLookFor: [
      "Groups should show active membership with recent Last Reporter timestamps",
      "Uptime should be stable — frequent resets indicate flapping",
      "IGMP version should be consistent across hub and spokes (v2 or v3)",
      "If a group shows zero members but traffic is expected → stale IGMP state",
    ],
    redFlags: [
      "Last Reporter shows 0.0.0.0 — spoke never responded to query",
      "Group uptime constantly resetting — IGMP leave/join loop",
      "No groups listed at all — spokes aren't joining multicast",
      "Query interval mismatch between hub and spoke",
    ],
  },
  {
    id: "pim",
    label: "PIM Neighbors",
    icon: "P",
    description: "Check PIM adjacency state on DMVPN tunnel interfaces",
    commands: (hub, tunnel) => [
      `show ip pim neighbor ${tunnel}`,
      `show ip pim interface ${tunnel}`,
      `show ip pim rp mapping`,
    ],
    whatToLookFor: [
      "Each spoke should appear as a PIM neighbor on the tunnel interface",
      "Uptime should be stable — not recently reset",
      "DR priority and election should be correct (hub = DR typically)",
      "RP mapping should point to expected Rendezvous Point",
    ],
    redFlags: [
      "Missing PIM neighbor — spoke may have PIM disabled or filtered",
      "Neighbor flapping — check IPSec SA stability underneath",
      "DR election changing — can cause brief multicast blackhole",
      "No RP mapping — ASM groups won't work without RP",
    ],
  },
  {
    id: "mroute",
    label: "Multicast Routes",
    icon: "M",
    description: "Verify mroute table entries and forwarding state",
    commands: (hub, tunnel) => [
      `show ip mroute ${tunnel}`,
      `show ip mroute count`,
      `show ip mroute active`,
      `show ip rpf <source_ip>`,
    ],
    whatToLookFor: [
      "(*,G) and (S,G) entries should show the tunnel as OIL (Outgoing Interface List)",
      "Incoming interface should match expected RPF path",
      "Packet/byte counters should be incrementing for active streams",
      "Flags: T (SPT), J (Join), C (Connected) are normal healthy states",
    ],
    redFlags: [
      "OIL shows 'Null' — no downstream receivers, traffic gets dropped",
      "RPF failure — source traffic arriving on wrong interface",
      "Counters frozen — multicast forwarding is broken even though entry exists",
      "P flag (Pruned) on an interface that should be forwarding",
    ],
  },
  {
    id: "tunnel_health",
    label: "Tunnel Multicast",
    icon: "T",
    description: "Phase 1 specific: verify hub is forwarding multicast to all spokes",
    commands: (hub, tunnel) => [
      `show interface ${tunnel} | include multicast`,
      `show dmvpn detail | include multicast`,
      `show ip nhrp multicast`,
      `show ip nhrp nhs detail`,
    ],
    whatToLookFor: [
      "NHRP multicast mappings should exist for each active spoke",
      "Tunnel interface should have multicast enabled",
      "DMVPN map-server should be replicating multicast to spokes",
      "Each spoke should appear in the multicast NHRP table",
    ],
    redFlags: [
      "No NHRP multicast mappings — spokes won't receive mcast traffic",
      "Tunnel multicast disabled — check 'ip multicast sparse-mode' config",
      "Spoke appears in NHRP but not in multicast map — registration incomplete",
      "Hub shows multicast forwarding but spoke sees no traffic — IPSec issue",
    ],
  },
  {
    id: "ipsec",
    label: "IPSec Under Multicast",
    icon: "S",
    description: "Verify IPSec SAs are stable underneath the multicast flow",
    commands: (hub, tunnel) => [
      `show crypto ipsec sa | include ${tunnel}`,
      `show crypto ipsec sa peer <spoke-ip>`,
      `show crypto session detail`,
    ],
    whatToLookFor: [
      "IPSec SA should be UP with recent packet activity",
      "Encaps/Decaps counters should be incrementing for multicast traffic",
      "SA lifetime should have reasonable time remaining (not about to expire)",
      "No SPD (Security Policy Database) drops",
    ],
    redFlags: [
      "SA shows UP but encaps counter is zero — SA exists but not forwarding",
      "SA lifetime about to expire — rekey might cause multicast disruption",
      "SPD drops present — multicast traffic hitting wrong policy",
      "Peer IP mismatch between NHRP and IPSec — tunnel/SA out of sync",
    ],
  },
];

const StatusBadge = ({ status, onClick }) => {
  const colors = {
    pass: { bg: "#22c55e", text: "#fff" },
    warn: { bg: "#f59e0b", text: "#fff" },
    fail: { bg: "#ef4444", text: "#fff" },
    na: { bg: "#64748b", text: "#e2e8f0" },
  };
  const c = colors[status];
  const labels = { pass: "PASS", warn: "WARN", fail: "FAIL", na: "N/A" };
  
  return (
    <div
      onClick={onClick}
      style={{
        display: "inline-block",
        padding: "4px 12px",
        background: c.bg,
        color: c.text,
        borderRadius: 4,
        fontSize: 11,
        fontWeight: "700",
        cursor: "pointer",
        userSelect: "none",
        transition: "opacity 0.1s",
      }}
      onMouseEnter={e => e.currentTarget.style.opacity = "0.8"}
      onMouseLeave={e => e.currentTarget.style.opacity = "1"}
    >
      {labels[status]}
    </div>
  );
};

export default function MulticastVerifier() {
  const [selectedHub, setSelectedHub] = useState(HUBS[0]);
  const [selectedTunnel, setSelectedTunnel] = useState(HUBS[0].tunnels[0]);
  const [checkStates, setCheckStates] = useState(
    CHECKS.reduce((acc, c) => ({ ...acc, [c.id]: { status: "na", notes: "" } }), {})
  );

  const updateStatus = (checkId) => {
    const current = checkStates[checkId].status;
    const cycle = { na: "pass", pass: "warn", warn: "fail", fail: "na" };
    setCheckStates({ ...checkStates, [checkId]: { ...checkStates[checkId], status: cycle[current] } });
  };

  const updateNotes = (checkId, notes) => {
    setCheckStates({ ...checkStates, [checkId]: { ...checkStates[checkId], notes } });
  };

  const copyCommand = (cmd) => {
    navigator.clipboard.writeText(cmd);
  };

  const passCount = Object.values(checkStates).filter(s => s.status === "pass").length;
  const warnCount = Object.values(checkStates).filter(s => s.status === "warn").length;
  const failCount = Object.values(checkStates).filter(s => s.status === "fail").length;

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)",
      color: "#e2e8f0",
      padding: "40px 20px",
      fontFamily: "system-ui, -apple-system, sans-serif",
    }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <h1 style={{
            fontSize: 36,
            fontWeight: "800",
            background: "linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            marginBottom: 8,
          }}>
            Multicast Flow Verifier
          </h1>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>
            DMVPN Phase 1 Multicast Diagnostic Workflow
          </p>
        </div>

        <div style={{
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 12,
          padding: 24,
          marginBottom: 24,
        }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Select Hub</label>
              <div style={{ display: "flex", gap: 8 }}>
                {HUBS.map(hub => (
                  <button
                    key={hub.id}
                    onClick={() => {
                      setSelectedHub(hub);
                      setSelectedTunnel(hub.tunnels[0]);
                    }}
                    style={{
                      flex: 1,
                      padding: "10px 16px",
                      background: selectedHub.id === hub.id
                        ? "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)"
                        : "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: 6,
                      color: "#e2e8f0",
                      fontSize: 14,
                      fontWeight: "600",
                      cursor: "pointer",
                      transition: "all 0.1s",
                    }}
                  >
                    {hub.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Select Tunnel</label>
              <select
                value={selectedTunnel}
                onChange={e => setSelectedTunnel(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 6,
                  color: "#e2e8f0",
                  fontSize: 14,
                  fontFamily: "'JetBrains Mono', monospace",
                  cursor: "pointer",
                }}
              >
                {selectedHub.tunnels.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div style={{
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 12,
          padding: 16,
          marginBottom: 24,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}>
          <div style={{ fontSize: 14, color: "#94a3b8" }}>
            Progress: {passCount + warnCount + failCount} / {CHECKS.length} checks completed
          </div>
          <div style={{ display: "flex", gap: 16, fontSize: 13 }}>
            <span style={{ color: "#22c55e" }}>✓ {passCount} Pass</span>
            <span style={{ color: "#f59e0b" }}>⚠ {warnCount} Warn</span>
            <span style={{ color: "#ef4444" }}>✗ {failCount} Fail</span>
          </div>
        </div>

        {CHECKS.map((check, idx) => (
          <div
            key={check.id}
            style={{
              background: "#1e293b",
              border: "1px solid #334155",
              borderRadius: 12,
              padding: 24,
              marginBottom: 24,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: 16 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                  <div style={{
                    width: 32,
                    height: 32,
                    background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: "700",
                    fontSize: 14,
                  }}>
                    {idx + 1}
                  </div>
                  <h3 style={{ fontSize: 18, fontWeight: "600", color: "#e2e8f0", margin: 0 }}>
                    {check.label}
                  </h3>
                </div>
                <p style={{ fontSize: 13, color: "#94a3b8", margin: 0 }}>
                  {check.description}
                </p>
              </div>
              <StatusBadge
                status={checkStates[check.id].status}
                onClick={() => updateStatus(check.id)}
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8, fontWeight: "600" }}>
                Commands to Run:
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {check.commands(selectedHub.ip, selectedTunnel).map((cmd, i) => (
                  <div
                    key={i}
                    onClick={() => copyCommand(cmd)}
                    style={{
                      background: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: 6,
                      padding: "8px 12px",
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 12,
                      color: "#3b82f6",
                      cursor: "pointer",
                      transition: "background 0.1s",
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = "#1e293b"}
                    onMouseLeave={e => e.currentTarget.style.background = "#0f172a"}
                  >
                    {cmd}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 12, color: "#22c55e", marginBottom: 6, fontWeight: "600" }}>
                  ✓ What to Look For:
                </div>
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12, color: "#cbd5e1" }}>
                  {check.whatToLookFor.map((item, i) => (
                    <li key={i} style={{ marginBottom: 4 }}>{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "#ef4444", marginBottom: 6, fontWeight: "600" }}>
                  ✗ Red Flags:
                </div>
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12, color: "#cbd5e1" }}>
                  {check.redFlags.map((item, i) => (
                    <li key={i} style={{ marginBottom: 4 }}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 6, fontWeight: "600" }}>
                Notes:
              </div>
              <textarea
                value={checkStates[check.id].notes}
                onChange={e => updateNotes(check.id, e.target.value)}
                placeholder="Paste command output or observations here..."
                style={{
                  width: "100%",
                  minHeight: 100,
                  padding: 12,
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 6,
                  color: "#e2e8f0",
                  fontSize: 12,
                  fontFamily: "'JetBrains Mono', monospace",
                  resize: "vertical",
                }}
              />
            </div>
          </div>
        ))}

        <div style={{
          background: "linear-gradient(135deg, #7c2d12 0%, #991b1b 100%)",
          border: "1px solid #dc2626",
          borderRadius: 12,
          padding: 24,
        }}>
          <h3 style={{ fontSize: 18, fontWeight: "600", marginBottom: 12, color: "#fff" }}>
            Recovery Sequence (if multicast fails)
          </h3>
          <div style={{ fontSize: 13, color: "#fef2f2", lineHeight: 1.6 }}>
            <p style={{ marginBottom: 8 }}>
              If IGMP/PIM state becomes inconsistent, restart services in this order to avoid cascading failures:
            </p>
            <ol style={{ margin: "8px 0", paddingLeft: 24 }}>
              <li style={{ marginBottom: 4 }}>Restart endpoints (video servers, receivers) — clears stale IGMP leaves</li>
              <li style={{ marginBottom: 4 }}>Restart spoke routers — re-establishes PIM adjacencies cleanly</li>
              <li style={{ marginBottom: 4 }}>Restart hub routers — forces full NHRP/multicast re-registration</li>
            </ol>
            <p style={{ marginTop: 12, fontSize: 12, color: "#fecaca" }}>
              ⚠ Reversing this can cause the hub to prune before spokes re-register.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
