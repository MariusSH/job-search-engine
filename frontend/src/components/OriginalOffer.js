import React, { useState, useEffect } from "react";
import axios from "axios";

const API = process.env.REACT_APP_API_URL || "";

/**
 * OriginalOffer
 *
 * Shows the cached original job page fetched at search time.
 * Three view modes:
 *   1. Cached full page  — served from our backend (always works)
 *   2. Screenshot        — PNG of page as it looked when fetched
 *   3. Live link         — direct portal URL (may have expired)
 *
 * Props:
 *   job        — full job object with id, url, source, etc.
 *   linkStatus — "active" | "expired" | "pending" | "unknown"
 */
export default function OriginalOffer({ job, linkStatus }) {
  const [open,        setOpen]       = useState(false);
  const [view,        setView]       = useState("cached"); // "cached" | "screenshot" | "live"
  const [cacheStatus, setCacheStatus]= useState(null);    // null | { cached, fetchedAt, fallback, hasScreenshot }
  const [caching,     setCaching]    = useState(false);

  // Check cache status when panel opens
  useEffect(() => {
    if (open && cacheStatus === null) {
      axios.get(`${API}/api/jobs/${job.id}/cache-status`)
        .then(({ data }) => setCacheStatus(data))
        .catch(() => setCacheStatus({ cached: false }));
    }
  }, [open, job.id, cacheStatus]);

  const triggerCache = async () => {
    setCaching(true);
    try {
      const { data } = await axios.post(`${API}/api/jobs/${job.id}/cache-now`, job);
      setCacheStatus({
        cached:       data.success,
        fetchedAt:    data.fetchedAt,
        fallback:     data.fallback,
        hasScreenshot:!!data.screenshotPath,
      });
    } catch {
      setCacheStatus({ cached: false });
    } finally {
      setCaching(false);
    }
  };

  const cachedPageUrl     = `${API}/api/jobs/${job.id}/cached-page`;
  const screenshotUrl     = `${API}/api/jobs/${job.id}/screenshot`;
  const fetchedLabel = cacheStatus?.fetchedAt
    ? new Date(cacheStatus.fetchedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : null;

  if (!open) {
    return (
      <button
        className="btn btn-secondary"
        style={{ fontSize: 12 }}
        onClick={() => setOpen(true)}
      >
        🔗 View original offer
      </button>
    );
  }

  return (
    <div style={{
      marginTop: 12,
      border: "1px solid var(--border)",
      borderRadius: "var(--radius)",
      overflow: "hidden",
      background: "var(--bg-card)",
    }}>
      {/* Header */}
      <div style={{
        padding: "10px 14px",
        borderBottom: "1px solid var(--border)",
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
      }}>
        <div>
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>
            Original offer
          </span>
          {fetchedLabel && (
            <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 8 }}>
              — fetched {fetchedLabel}
            </span>
          )}
        </div>

        {/* View tabs */}
        <div style={{ display: "flex", gap: 4 }}>
          {[
            { id: "cached",     label: "Cached page" },
            { id: "screenshot", label: "Screenshot",  hidden: !cacheStatus?.hasScreenshot },
            { id: "live",       label: "Live link" },
          ].filter(t => !t.hidden).map((t) => (
            <button
              key={t.id}
              className={`btn ${view === t.id ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: 11, padding: "3px 9px" }}
              onClick={() => setView(t.id)}
            >
              {t.label}
            </button>
          ))}
          <button
            onClick={() => setOpen(false)}
            style={{ background: "none", border: "none", cursor: "pointer",
              color: "var(--text-muted)", fontSize: 15, padding: "2px 4px", lineHeight: 1 }}
          >✕</button>
        </div>
      </div>

      {/* Content */}
      {view === "cached" && (
        <div>
          {cacheStatus === null && (
            <div style={{ padding: "24px", textAlign: "center", color: "var(--text-secondary)" }}>
              <span className="spinner" style={{ marginRight: 8 }} />
              Checking cache…
            </div>
          )}

          {cacheStatus?.cached && (
            <div>
              {/* Status bar */}
              <div style={{
                padding: "8px 14px",
                background: cacheStatus.fallback ? "var(--bg-warning)" : "var(--bg-success)",
                borderBottom: "1px solid var(--border)",
                fontSize: 11,
                color: cacheStatus.fallback ? "var(--warning)" : "var(--success)",
                display: "flex", alignItems: "center", gap: 8,
              }}>
                {cacheStatus.fallback
                  ? "⚠ Page could not be loaded — showing structured content extracted from the listing"
                  : "✓ Original portal page cached at search time"}
                <a
                  href={cachedPageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                  style={{ fontSize: 10, padding: "2px 8px", marginLeft: "auto", textDecoration: "none" }}
                >
                  Open in new tab ↗
                </a>
              </div>

              {/* Inline iframe */}
              <iframe
                src={cachedPageUrl}
                title={`Cached: ${job.title}`}
                style={{
                  width: "100%",
                  height: 520,
                  border: "none",
                  display: "block",
                  background: "#fff",
                }}
                sandbox="allow-same-origin allow-popups"
              />
            </div>
          )}

          {cacheStatus?.cached === false && (
            <div style={{ padding: "24px 20px", textAlign: "center" }}>
              <div style={{ fontSize: 28, marginBottom: 10 }}>⏳</div>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)", marginBottom: 6 }}>
                Page not cached yet
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 16, lineHeight: 1.6 }}>
                The cached page is normally fetched automatically in the background.<br />
                Click below to fetch it now.
              </div>
              <button
                className="btn btn-primary"
                onClick={triggerCache}
                disabled={caching}
                style={{ fontSize: 12 }}
              >
                {caching ? <><span className="spinner" /> Fetching…</> : "⬇ Fetch & cache now"}
              </button>
            </div>
          )}
        </div>
      )}

      {view === "screenshot" && cacheStatus?.hasScreenshot && (
        <div>
          <div style={{
            padding: "7px 14px", borderBottom: "1px solid var(--border)",
            fontSize: 11, color: "var(--text-secondary)",
            display: "flex", alignItems: "center", justifyContent: "space-between",
          }}>
            <span>Full-page screenshot taken at fetch time</span>
            <a href={screenshotUrl} target="_blank" rel="noreferrer"
              className="btn btn-secondary" style={{ fontSize: 10, padding: "2px 8px", textDecoration: "none" }}>
              Open full size ↗
            </a>
          </div>
          <div style={{ overflow: "auto", maxHeight: 520 }}>
            <img
              src={screenshotUrl}
              alt={`Screenshot of ${job.title} at ${job.company}`}
              style={{ width: "100%", display: "block" }}
            />
          </div>
        </div>
      )}

      {view === "live" && (
        <div style={{ padding: "16px 20px" }}>
          {linkStatus === "active" ? (
            <div style={{
              padding: "10px 14px", background: "var(--bg-success)",
              border: "1px solid var(--success)", borderRadius: "var(--radius)",
              marginBottom: 12, fontSize: 12, color: "var(--success)",
            }}>
              ✓ Link verified live — should open correctly
            </div>
          ) : linkStatus === "expired" ? (
            <div style={{
              padding: "10px 14px", background: "var(--bg-warning)",
              border: "1px solid var(--warning)", borderRadius: "var(--radius)",
              marginBottom: 12, fontSize: 12, color: "var(--warning)", lineHeight: 1.55,
            }}>
              ⚠ This link is likely expired. Job portals remove listings once filled.<br />
              Use the "Cached page" tab instead — it always works.
            </div>
          ) : null}

          <div style={{
            background: "var(--bg-elevated)", border: "1px solid var(--border)",
            borderRadius: "var(--radius)", padding: "10px 13px",
            fontFamily: "var(--font-mono, monospace)", fontSize: 11,
            color: "var(--text-secondary)", wordBreak: "break-all", marginBottom: 12,
          }}>
            {job.url}
          </div>

          <a
            href={job.url}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary"
            style={{ fontSize: 12, textDecoration: "none" }}
          >
            Open on {job.source} ↗
          </a>

          <div style={{ marginTop: 10, fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>
            Opens in a new tab. If the page is blank or redirects to the portal homepage,
            switch to the "Cached page" tab — your cached copy is always available.
          </div>
        </div>
      )}
    </div>
  );
}
