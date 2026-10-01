import React, { useState, useEffect } from "react";
import axios from "axios";

const API = process.env.REACT_APP_API_URL || "";

/**
 * OfferViewer — replaces the broken fallback chain.
 *
 * Single source of truth: the job content was fetched from the portal
 * API at search time and is always available via our backend.
 *
 * Three actions:
 *  1. "View full offer"  → opens /api/jobs/:id/cached-page in a new tab
 *                          (full original portal HTML, or clean fallback)
 *  2. "Screenshot"       → inline image preview of the page as it looked
 *  3. "Download PDF"     → browser print-to-PDF of the cached page
 *
 * Props:
 *  job        — full job object (must have .id)
 *  linkStatus — "active" | "expired" | "unknown" | "pending"
 */
export default function OfferViewer({ job, linkStatus }) {
  const [cacheStatus, setCacheStatus] = useState(null); // null | { cached, fetchedAt, hasScreenshot }
  const [loading,     setLoading]     = useState(true);
  const [screenshot,  setScreenshot]  = useState(false);

  // Check if this job's page is already cached
  useEffect(() => {
    if (!job?.id) return;
    axios.get(`${API}/api/jobs/${job.id}/cache-status`)
      .then(({ data }) => setCacheStatus(data))
      .catch(() => setCacheStatus({ cached: false }))
      .finally(() => setLoading(false));
  }, [job?.id]);

  // Trigger caching on demand if not yet cached
  const triggerCache = async () => {
    setLoading(true);
    try {
      await axios.post(`${API}/api/jobs/${job.id}/cache-now`, job);
      const { data } = await axios.get(`${API}/api/jobs/${job.id}/cache-status`);
      setCacheStatus(data);
    } catch {
      setCacheStatus({ cached: false, error: true });
    } finally {
      setLoading(false);
    }
  };

  const offerUrl    = `${API}/api/jobs/${job.id}/cached-page`;
  const shotUrl     = `${API}/api/jobs/${job.id}/screenshot`;
  const isExpired   = linkStatus === "expired";
  const fetchedDate = cacheStatus?.fetchedAt
    ? new Date(cacheStatus.fetchedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : null;

  return (
    <div style={styles.wrap}>
      {/* Header */}
      <div style={styles.hdr}>
        <div>
          <div style={styles.hdrTitle}>Original offer</div>
          <div style={styles.hdrSub}>
            {loading
              ? "Checking cache…"
              : cacheStatus?.cached
              ? `Captured from ${job.source || "portal"} on ${fetchedDate}${isExpired ? " — link since expired, content preserved" : ""}`
              : isExpired
              ? "Link expired — content captured at search time"
              : "Content fetched from portal at search time"}
          </div>
        </div>
        {/* Status dot */}
        {!loading && (
          <span style={{
            ...styles.badge,
            background: cacheStatus?.cached ? "var(--color-background-success)" : "var(--color-background-secondary)",
            borderColor: cacheStatus?.cached ? "var(--color-border-success)" : "var(--color-border-secondary)",
            color: cacheStatus?.cached ? "var(--color-text-success)" : "var(--color-text-tertiary)",
          }}>
            {cacheStatus?.cached ? "✓ Cached" : "Fetching…"}
          </span>
        )}
      </div>

      {/* Actions */}
      <div style={styles.actions}>
        {/* Always-available escape hatch: open the live portal URL directly.
            This works even when our cache is empty/broken/bot-blocked. */}
        {job?.url && (
          <a
            href={job.url}
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: "none" }}
          >
            <button style={{ ...styles.btn, ...styles.btnPrimary }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
              </svg>
              View on {job.source || "portal"} ↗
            </button>
          </a>
        )}

        {/* Cached copy — the one served by our backend */}
        {cacheStatus?.cached ? (
          <a
            href={offerUrl}
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: "none" }}
          >
            <button style={{ ...styles.btn, ...styles.btnSecondary }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>
                <line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/>
              </svg>
              View cached copy
            </button>
          </a>
        ) : (
          <button
            style={{ ...styles.btn, ...styles.btnSecondary }}
            onClick={triggerCache}
            disabled={loading}
          >
            {loading ? <><span className="spinner" />Fetching…</> : "Fetch cached copy"}
          </button>
        )}

        {/* Screenshot preview toggle */}
        {cacheStatus?.hasScreenshot && (
          <button
            style={{ ...styles.btn, ...styles.btnSecondary }}
            onClick={() => setScreenshot(!screenshot)}
          >
            {screenshot ? "Hide screenshot" : "Page screenshot"}
          </button>
        )}

        {/* Print to PDF */}
        {cacheStatus?.cached && (
          <a
            href={`${offerUrl}?print=1`}
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: "none" }}
          >
            <button style={{ ...styles.btn, ...styles.btnSecondary }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/>
                <rect x="6" y="14" width="12" height="8"/>
              </svg>
              Save as PDF
            </button>
          </a>
        )}
      </div>

      {/* Explanation box */}
      <div style={styles.infoBox}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-tertiary)" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}>
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <span>
          {isExpired
            ? "The portal URL has expired but the full offer was saved at search time. \"View full offer\" opens our cached copy — identical to the original."
            : "We fetch and cache the complete job page when you search. \"View full offer\" always opens it from our server — independent of whether the portal link is still live."}
        </span>
      </div>

      {/* Inline screenshot */}
      {screenshot && cacheStatus?.hasScreenshot && (
        <div style={styles.shotWrap}>
          <img
            src={shotUrl}
            alt="Job page screenshot"
            style={styles.shot}
            onError={() => setScreenshot(false)}
          />
        </div>
      )}
    </div>
  );
}

const styles = {
  wrap: {
    marginTop: 12,
    background: "var(--color-background-secondary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: "var(--border-radius-md)",
    overflow: "hidden",
  },
  hdr: {
    padding: "10px 13px",
    borderBottom: "0.5px solid var(--color-border-tertiary)",
    background: "var(--color-background-primary)",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  hdrTitle: {
    fontSize: 12,
    fontWeight: 500,
    color: "var(--color-text-primary)",
    marginBottom: 2,
  },
  hdrSub: {
    fontSize: 11,
    color: "var(--color-text-secondary)",
    lineHeight: 1.45,
  },
  badge: {
    display: "inline-flex",
    padding: "2px 9px",
    borderRadius: 100,
    fontSize: 10,
    fontWeight: 500,
    border: "0.5px solid",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  actions: {
    padding: "10px 13px",
    display: "flex",
    gap: 7,
    flexWrap: "wrap",
    alignItems: "center",
  },
  btn: {
    padding: "6px 12px",
    borderRadius: "var(--border-radius-md)",
    fontSize: 12,
    fontWeight: 500,
    cursor: "pointer",
    border: "0.5px solid",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    lineHeight: 1,
    transition: "opacity .15s",
    fontFamily: "var(--font-sans)",
  },
  btnPrimary: {
    background: "var(--color-background-info)",
    borderColor: "var(--color-border-info)",
    color: "var(--color-text-info)",
  },
  btnSecondary: {
    background: "transparent",
    borderColor: "var(--color-border-secondary)",
    color: "var(--color-text-primary)",
  },
  infoBox: {
    padding: "8px 13px",
    borderTop: "0.5px solid var(--color-border-tertiary)",
    fontSize: 11,
    color: "var(--color-text-tertiary)",
    lineHeight: 1.5,
    display: "flex",
    gap: 7,
    alignItems: "flex-start",
  },
  shotWrap: {
    borderTop: "0.5px solid var(--color-border-tertiary)",
    overflow: "hidden",
    maxHeight: 320,
  },
  shot: {
    width: "100%",
    display: "block",
    objectFit: "contain",
  },
};
