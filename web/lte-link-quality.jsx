import { useState, useRef, useCallback, useEffect } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";

const DEFAULTS = {
  target: "https://1.1.1.1",
  count: 50,
  interval: 500,
  timeout: 5000,
};

const THRESHOLDS = {
  latency:    { excellent: 80, good: 150, fair: 300 },
  jitter:     { excellent: 15, good: 30,  fair: 60 },
  packetLoss: { excellent: 0.5, good: 1.5, fair: 3 },
};

const ratingColor = (val, metric) => {
  const t = THRESHOLDS[metric];
  if (val <= t.excellent) return "#22c55e";
  if (val <= t.good) return "#84cc16";
  if (val <= t.fair) return "#f59e0b";
  return "#ef4444";
};

const ratingLabel = (val, metric) => {
  const t = THRESHOLDS[metric];
  if (val <= t.excellent) return "EXCELLENT";
  if (val <= t.good) return "GOOD";
  if (val <= t.fair) return "FAIR";
  return "POOR";
};

const overallQuality = (lat, jit, loss) => {
  if (lat === null) return { label: "—", color: "#555", detail: "No data" };
  const scores = [
    lat <= THRESHOLDS.latency.excellent ? 4 : lat <= THRESHOLDS.latency.good ? 3 : lat <= THRESHOLDS.latency.fair ? 2 : 1,
    jit <= THRESHOLDS.jitter.excellent ? 4 : jit <= THRESHOLDS.jitter.good ? 3 : jit <= THRESHOLDS.jitter.fair ? 2 : 1,
    loss <= THRESHOLDS.packetLoss.excellent ? 4 : loss <= THRESHOLDS.packetLoss.good ? 3 : loss <= THRESHOLDS.packetLoss.fair ? 2 : 1,
  ];
  const avg = scores.reduce((a, b) => a + b, 0) / 3;
  if (avg >= 3.5) return { label: "DMVPN READY", color: "#22c55e", detail: "Link quality supports tunnel establishment" };
  if (avg >= 2.5) return { label: "MARGINAL", color: "#f59e0b", detail: "Tunnel may be unstable — monitor closely" };
  if (avg >= 1.5) return { label: "DEGRADED", color: "#ff6b35", detail: "Expect NHRP timeouts and SA renegotiations" };
  return { label: "UNSUITABLE", color: "#ef4444", detail: "Link quality insufficient for reliable DMVPN" };
};

const StatCard = ({ label, value, unit, rating, color }) => (
  <div style={{
    background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
    border: "1px solid #334155",
    borderRadius: 8,
    padding: "16px 20px",
    flex: 1,
    minWidth: 180,
  }}>
    <div style={{ fontSize: 11, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
      {label}
    </div>
    <div style={{ fontSize: 32, fontWeight: "700", fontFamily: "'JetBrains Mono', monospace", color: color || "#e2e8f0", marginBottom: 4 }}>
      {value !== null ? `${value}${unit}` : "—"}
    </div>
    {rating && (
      <div style={{ fontSize: 11, color: color || "#64748b", fontWeight: "600" }}>
        {rating}
      </div>
    )}
  </div>
);

const ProbeLog = ({ results }) => (
  <div style={{
    background: "#0f172a",
    border: "1px solid #1e293b",
    borderRadius: 8,
    padding: 16,
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 12,
    maxHeight: 300,
    overflowY: "auto",
  }}>
    {results.slice(-15).reverse().map((r, i) => (
      <div key={i} style={{
        padding: "4px 8px",
        borderBottom: i < results.slice(-15).length - 1 ? "1px solid #1e293b" : "none",
        color: r.success ? "#94a3b8" : "#ef4444",
      }}>
        <span style={{ color: "#64748b" }}>[{r.seq.toString().padStart(4, " ")}]</span>
        {" "}
        {r.success ? `${r.rtt.toFixed(1).padStart(7, " ")} ms ${r.rtt > 300 ? "▲ HIGH" : "✓"}` : `TIMEOUT  ✗  (${DEFAULTS.timeout}ms exceeded)`}
      </div>
    ))}
  </div>
);

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div style={{
      background: "#1e293b",
      border: "1px solid #334155",
      borderRadius: 6,
      padding: "8px 12px",
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 11,
    }}>
      <div style={{ color: "#e2e8f0" }}>Probe #{d.seq}</div>
      <div style={{ color: payload[0].color }}>{d.rtt !== null ? `${d.rtt.toFixed(1)} ms` : "TIMEOUT"}</div>
    </div>
  );
};

export default function LTELinkQuality() {
  const [config, setConfig] = useState({ ...DEFAULTS });
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState([]);
  const [chartData, setChartData] = useState([]);
  const abortRef = useRef(false);
  const runningRef = useRef(false);

  const stats = useCallback(() => {
    if (results.length === 0) return { avg: null, jitter: null, loss: null, min: null, max: null };
    const successful = results.filter(r => r.success);
    const rtts = successful.map(r => r.rtt);
    const loss = ((results.length - successful.length) / results.length) * 100;
    if (rtts.length === 0) return { avg: null, jitter: null, loss, min: null, max: null };
    const avg = rtts.reduce((a, b) => a + b, 0) / rtts.length;
    const min = Math.min(...rtts);
    const max = Math.max(...rtts);
    let jitter = 0;
    if (rtts.length > 1) {
      const diffs = rtts.slice(1).map((v, i) => Math.abs(v - rtts[i]));
      jitter = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    }
    return { avg, jitter, loss, min, max };
  }, [results]);

  const s = stats();
  const quality = overallQuality(s.avg, s.jitter ?? 0, s.loss ?? 0);

  const runTest = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    abortRef.current = false;
    setIsRunning(true);
    setResults([]);
    setChartData([]);

    for (let i = 0; i < config.count; i++) {
      if (abortRef.current) break;

      const start = performance.now();
      let success = false;
      let rtt = null;

      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), config.timeout);
        await fetch(config.target, { mode: "no-cors", cache: "no-store", signal: controller.signal });
        clearTimeout(tid);
        rtt = performance.now() - start;
        success = true;
      } catch (e) {
        if (e.name !== "AbortError") {
          rtt = performance.now() - start;
          if (rtt < config.timeout) success = true;
        }
      }

      const result = { success, rtt: success ? rtt : null, seq: i + 1, ts: Date.now() };

      setResults(prev => [...prev, result]);
      setChartData(prev => [...prev, { seq: i + 1, rtt: success ? rtt : null }]);

      if (i < config.count - 1) await new Promise(r => setTimeout(r, config.interval));
    }

    setIsRunning(false);
    runningRef.current = false;
  }, [config]);

  const stopTest = () => {
    abortRef.current = true;
    setIsRunning(false);
    runningRef.current = false;
  };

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
            background: "linear-gradient(135deg, #60a5fa 0%, #a78bfa 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            marginBottom: 8,
          }}>
            LTE Link Quality Probe
          </h1>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>
            DMVPN Pre-Deployment Assessment
          </p>
        </div>

        <div style={{
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 12,
          padding: 24,
          marginBottom: 24,
        }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 20 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Target URL</label>
              <input
                type="text"
                value={config.target}
                onChange={e => setConfig({ ...config, target: e.target.value })}
                disabled={isRunning}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 6,
                  color: "#e2e8f0",
                  fontSize: 14,
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Probe Count</label>
              <input
                type="number"
                value={config.count}
                onChange={e => setConfig({ ...config, count: parseInt(e.target.value) || 50 })}
                disabled={isRunning}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 6,
                  color: "#e2e8f0",
                  fontSize: 14,
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Interval (ms)</label>
              <input
                type="number"
                value={config.interval}
                onChange={e => setConfig({ ...config, interval: parseInt(e.target.value) || 500 })}
                disabled={isRunning}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 6,
                  color: "#e2e8f0",
                  fontSize: 14,
                }}
              />
            </div>
          </div>
          <button
            onClick={isRunning ? stopTest : runTest}
            style={{
              width: "100%",
              padding: "12px 24px",
              background: isRunning
                ? "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                : "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
              border: "none",
              borderRadius: 8,
              color: "#fff",
              fontSize: 16,
              fontWeight: "600",
              cursor: "pointer",
              transition: "transform 0.1s",
            }}
            onMouseDown={e => e.currentTarget.style.transform = "scale(0.98)"}
            onMouseUp={e => e.currentTarget.style.transform = "scale(1)"}
          >
            {isRunning ? "⏹ Stop Test" : "▶ Start Test"}
          </button>
        </div>

        {results.length > 0 && (
          <>
            <div style={{
              background: quality.color,
              padding: "16px 24px",
              borderRadius: 12,
              textAlign: "center",
              marginBottom: 24,
              boxShadow: `0 4px 20px ${quality.color}40`,
            }}>
              <div style={{ fontSize: 20, fontWeight: "700", color: "#fff", marginBottom: 4 }}>
                {quality.label}
              </div>
              <div style={{ fontSize: 13, color: "#ffffffe0" }}>
                {quality.detail}
              </div>
            </div>

            <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
              <StatCard
                label="Latency (avg)"
                value={s.avg !== null ? s.avg.toFixed(1) : null}
                unit="ms"
                rating={s.avg !== null ? ratingLabel(s.avg, "latency") : null}
                color={s.avg !== null ? ratingColor(s.avg, "latency") : null}
              />
              <StatCard
                label="Jitter"
                value={s.jitter !== null ? s.jitter.toFixed(1) : null}
                unit="ms"
                rating={s.jitter !== null ? ratingLabel(s.jitter, "jitter") : null}
                color={s.jitter !== null ? ratingColor(s.jitter, "jitter") : null}
              />
              <StatCard
                label="Packet Loss"
                value={s.loss !== null ? s.loss.toFixed(1) : null}
                unit="%"
                rating={s.loss !== null ? ratingLabel(s.loss, "packetLoss") : null}
                color={s.loss !== null ? ratingColor(s.loss, "packetLoss") : null}
              />
            </div>

            <div style={{
              background: "#1e293b",
              border: "1px solid #334155",
              borderRadius: 12,
              padding: 24,
              marginBottom: 24,
            }}>
              <h3 style={{ fontSize: 16, fontWeight: "600", marginBottom: 16, color: "#e2e8f0" }}>
                RTT Over Time
              </h3>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="seq" stroke="#64748b" />
                  <YAxis stroke="#64748b" />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine y={THRESHOLDS.latency.excellent} stroke="#22c55e" strokeDasharray="3 3" />
                  <ReferenceLine y={THRESHOLDS.latency.good} stroke="#84cc16" strokeDasharray="3 3" />
                  <ReferenceLine y={THRESHOLDS.latency.fair} stroke="#f59e0b" strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="rtt" stroke="#3b82f6" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <ProbeLog results={results} />
          </>
        )}
      </div>
    </div>
  );
}
