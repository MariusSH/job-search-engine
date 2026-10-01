import React, { useEffect, useState } from "react";
import axios from "axios";

const API = process.env.REACT_APP_API_URL || "";

const HEALTH_COLOR = {
  ok:       { dot: "#16a34a", text: "Live"      },
  degraded: { dot: "#f59e0b", text: "Degraded"  },
  down:     { dot: "#dc2626", text: "Down"      },
  unknown:  { dot: "#9ca3af", text: "Untested"  },
};

const relative = (iso) => {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.round(ms/60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.round(ms/3_600_000)}h ago`;
  return `${Math.round(ms/86_400_000)}d ago`;
};

/**
 * Compact portal-health dashboard. Polls /api/portals/health every 5s while open.
 * Use the parent's `onClose` to dismiss. Designed to drop in as an overlay or
 * inline expander — no positioning of its own.
 */
export default function PortalHealthPanel({ onClose }) {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const fetchOnce = () =>
      axios.get(`${API}/api/portals/health`)
        .catch(() => ({ data: null }))
        .then((h) => {
          if (!alive) return;
          setData(h.data);
          setLoading(false);
        });
    fetchOnce();
    const t = setInterval(fetchOnce, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const portals = data?.portals || [];

  return (
    <div style={{
      background: "var(--bg-card)", border: "1px solid var(--border)",
      borderRadius: "var(--radius)", padding: 14, marginBottom: 14,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div>
          <div style={{ fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 14 }}>
            Portal health
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
            {loading ? "Loading…"
              : portals.length === 0 ? "No portal calls yet — run a search to populate stats."
              : `Live since ${data?.serverStartedAt ? new Date(data.serverStartedAt).toLocaleTimeString() : "?"} · auto-refreshes every 5s`}
          </div>
        </div>
        {onClose && (
          <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={onClose}>✕ Hide</button>
        )}
      </div>

      {portals.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ color: "var(--text-muted)", textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                <th style={{ padding: "6px 8px" }}>Portal</th>
                <th style={{ padding: "6px 8px" }}>Status</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Calls</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Success</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Avg latency</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Avg results</th>
                <th style={{ padding: "6px 8px" }}>Last success</th>
                <th style={{ padding: "6px 8px" }}>Last error</th>
              </tr>
            </thead>
            <tbody>
              {portals.map((p) => {
                const h = HEALTH_COLOR[p.health] || HEALTH_COLOR.unknown;
                return (
                  <tr key={p.portalId} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "6px 8px", fontWeight: 500 }}>{p.portalId}</td>
                    <td style={{ padding: "6px 8px" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: h.dot }} />
                        <span>{h.text}</span>
                      </span>
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{p.calls}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>
                      {p.successRate == null ? "—" : `${Math.round(p.successRate * 100)}%`}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>
                      {p.avgLatencyMs == null ? "—" : `${p.avgLatencyMs}ms`}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>
                      {p.avgResults == null ? "—" : p.avgResults}
                    </td>
                    <td style={{ padding: "6px 8px", color: "var(--text-muted)" }}>{relative(p.lastSuccessAt)}</td>
                    <td style={{ padding: "6px 8px", color: "#b91c1c", fontSize: 11, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        title={p.lastError || ""}>
                      {p.lastError || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
