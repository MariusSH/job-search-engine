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
  const [data, setData]         = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [loginFor, setLoginFor] = useState(null);

  useEffect(() => {
    let alive = true;
    const fetchOnce = () =>
      Promise.all([
        axios.get(`${API}/api/portals/health`).catch(() => ({ data: null })),
        axios.get(`${API}/api/portals/status`).catch(() => ({ data: { portals: [] } })),
      ]).then(([h, s]) => {
        if (!alive) return;
        setData(h.data);
        setSessions(s.data?.portals || []);
        setLoading(false);
      });
    fetchOnce();
    const t = setInterval(fetchOnce, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const revokeSession = async (portalId) => {
    if (!window.confirm(`Disconnect from ${portalId}?`)) return;
    try {
      await axios.delete(`${API}/api/portals/${portalId}/session`);
      setSessions((prev) => prev.map((p) => p.id === portalId ? { ...p, connected: false, expired: false, sessionAgeDays: null } : p));
    } catch {}
  };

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

      {/* Authenticated session section — small, only shows if any auth portals are configured */}
      {sessions.length > 0 && (
        <div style={{ marginBottom: 14, padding: 10, background: "var(--bg-elevated)", borderRadius: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: ".05em" }}>
            Authenticated sessions
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {sessions.map((s) => {
              const dot = !s.connected ? "#9ca3af" : s.expired ? "#dc2626" : "#16a34a";
              const text = !s.connected ? "Not connected"
                : s.expired ? `Expired (${s.sessionAgeDays}d old — needs re-login)`
                : `Connected (${s.sessionAgeDays}d ago)`;
              return (
                <div key={s.id} style={{
                  display: "inline-flex", alignItems: "center", gap: 8,
                  padding: "5px 10px", borderRadius: 6, border: "1px solid var(--border)",
                  background: "var(--bg-card)", fontSize: 12,
                }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: dot }} />
                  <span style={{ fontWeight: 600 }}>{s.name}</span>
                  <span style={{ color: "var(--text-muted)" }}>{text}</span>
                  {!s.connected || s.expired
                    ? <button className="btn btn-ghost" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => setLoginFor(s)}>
                        {s.expired ? "Re-login" : "Login"}
                      </button>
                    : <button className="btn btn-ghost" style={{ fontSize: 11, padding: "2px 8px", color: "#b91c1c" }} onClick={() => revokeSession(s.id)}>
                        Disconnect
                      </button>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loginFor && <LoginModal portal={loginFor} onClose={(updated) => { setLoginFor(null); if (updated) setSessions((prev) => prev.map((p) => p.id === updated.id ? { ...p, ...updated } : p)); }} />}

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

function LoginModal({ portal, onClose }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy]         = useState(false);
  const [err, setErr]           = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await axios.post(`${API}/api/portals/login`, { portal: portal.id, username, password });
      onClose({ id: portal.id, connected: true, expired: false, sessionAgeDays: 0 });
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
      setBusy(false);
    }
  };

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 999,
      display: "flex", alignItems: "center", justifyContent: "center",
    }} onClick={() => !busy && onClose(null)}>
      <form onClick={(e) => e.stopPropagation()} onSubmit={submit} style={{
        background: "var(--bg-card)", border: "1px solid var(--border)",
        borderRadius: 8, padding: 22, width: 360, maxWidth: "90vw",
      }}>
        <div style={{ fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 16, marginBottom: 6 }}>
          Login to {portal.name}
        </div>
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 14 }}>
          Credentials are used once to obtain a session cookie; we never store them.
          A browser window will open for the login flow.
        </div>
        <input className="input" type="email" placeholder="Email" autoFocus required
               value={username} onChange={(e) => setUsername(e.target.value)}
               style={{ marginBottom: 8, width: "100%" }} disabled={busy} />
        <input className="input" type="password" placeholder="Password" required
               value={password} onChange={(e) => setPassword(e.target.value)}
               style={{ marginBottom: 14, width: "100%" }} disabled={busy} />
        {err && <div style={{ color: "#b91c1c", fontSize: 12, marginBottom: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost" onClick={() => onClose(null)} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <><span className="spinner" /> Connecting…</> : "Login"}
          </button>
        </div>
      </form>
    </div>
  );
}
