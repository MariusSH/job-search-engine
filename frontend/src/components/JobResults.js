import React, { useState, useEffect } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import PortalHealthPanel from "./PortalHealthPanel";
import OfferViewer from "./LinkFallback";

const API = process.env.REACT_APP_API_URL || "";

function postedLabel(isoDate) {
  if (!isoDate) return { text: "Unknown", cls: "date-old" };
  const diff = (Date.now() - new Date(isoDate)) / 864e5;
  if (diff < 1)  return { text: "Today",               cls: "date-fresh" };
  if (diff < 4)  return { text: `${Math.round(diff)} days ago`, cls: "date-recent" };
  if (diff < 8)  return { text: `${Math.round(diff)} days ago`, cls: "date-week" };
  if (diff < 31) return { text: `${Math.round(diff)} days ago`, cls: "date-old" };
  return          { text: `${Math.round(diff/7)} weeks ago`,    cls: "date-old" };
}

function relativeFromNow(ts) {
  if (!ts) return "just now";
  const diff = (Date.now() - ts) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  const days = Math.round(diff / 86400);
  if (days < 7) return `${days} day${days !== 1 ? "s" : ""} ago`;
  return new Date(ts).toLocaleDateString();
}

function ScoreBadge({ score }) {
  const cls = score >= 80 ? "score-high" : score >= 65 ? "score-mid" : "score-low";
  return <div className={`score-badge ${cls}`}>{score}%</div>;
}

function JobRow({ job, isActive, isSelected, isNew, onActivate, onToggle, onPrepare, hasMaterials, isGenerating, application }) {
  const date = postedLabel(job.postedAt);
  const isApplied = application?.status === "submitted";
  return (
    <div className={`job-row${isActive?" job-row--active":""}${isSelected?" job-row--selected":""}${isApplied?" job-row--applied":""}${isNew?" job-row--new":""}`}
      onClick={() => onActivate(job.id)}>
      <div className="job-row__main">
        <ScoreBadge score={job.fitScore||0} />
        <div className="job-row__info">
          <div className="job-row__title">
            {job.title}
            {isNew && !isApplied && (
              <span className="new-badge" title="Not shown in your previous searches">
                NEW
              </span>
            )}
            {isApplied && (
              <span className="applied-badge" title={`Applied ${relativeFromNow(application.appliedAt)}`}>
                ✓ Applied
              </span>
            )}
          </div>
          <div className="job-row__meta">
            <span>{job.company}</span><span className="meta-sep">·</span>
            <span>{job.location}</span>
            {job.source&&<span className="portal-chip">{job.source}</span>}
            <span className={`date-chip ${date.cls}`}>{date.text}</span>
            {job.salary&&<span className="salary-chip">{job.salary}</span>}
          </div>
          <div className="job-row__skills">
            {(job.matchedSkills||[]).slice(0,4).map((s,i)=><span key={i} className="skill-chip skill-chip--match">✓ {s}</span>)}
            {(job.missingSkills||[]).slice(0,2).map((s,i)=><span key={i} className="skill-chip skill-chip--miss">{s}</span>)}
          </div>
        </div>
      </div>
      <div className="fit-bar"><div className="fit-bar__fill" style={{width:`${job.fitScore||0}%`,background:job.fitScore>=80?"var(--success)":job.fitScore>=65?"var(--warning)":"var(--danger)"}}/></div>
      <div className="job-row__footer" onClick={e=>e.stopPropagation()}>
        <span className="job-row__reason">
          {isApplied
            ? <>Applied {relativeFromNow(application.appliedAt)}</>
            : job.fitReason}
        </span>
        <div className="job-row__actions">
          {isApplied ? (
            <span className="applied-pill" title="Already applied — this job is part of your application history">
              ✓ Applied
            </span>
          ) : (
            <>
              {hasMaterials && (
                <span style={{ fontSize: 11, color: "#1e7e34", fontWeight: 600 }} title="Application materials ready">✓ Prepared</span>
              )}
              <button className={`btn btn-sm${isSelected?" btn-sm--selected":""}`} onClick={()=>onToggle(job.id)}>
                {isSelected?"✓ Selected":"Select"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function JobDetail({ job, isSelected, onToggle, onPrepare, hasMaterials, isGenerating, onClose, application, onViewMaterials }) {
  const date = postedLabel(job.postedAt);
  const isApplied = application?.status === "submitted";
  return (
    <div className="detail-panel">
      <div className="detail-panel__header">
        <div className="detail-panel__header-top">
          <div>
            <div className="detail-panel__title">{job.title}</div>
            <div className="detail-panel__meta">
              <strong>{job.company}</strong><span className="meta-sep">·</span>
              <span>{job.location}</span>
              {job.remote&&<><span className="meta-sep">·</span><span>{job.remote}</span></>}
            </div>
          </div>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="detail-panel__chips">
          <span className={`date-chip ${date.cls}`}>{date.text}</span>
          {job.source&&<span className="portal-chip">{job.source}</span>}
          {job.salary&&<span className="salary-chip">{job.salary}</span>}
          <div className="detail-fit">
            <span className="detail-fit__label">Fit</span>
            <div className="detail-fit__track"><div className="detail-fit__fill" style={{width:`${job.fitScore||0}%`,background:job.fitScore>=80?"var(--success)":job.fitScore>=65?"var(--warning)":"var(--danger)"}}/></div>
            <span className="detail-fit__score">{job.fitScore}%</span>
          </div>
        </div>
        <div className="detail-panel__source-note">
          {job.linkStatus === "expired"
            ? "Original link has expired — full offer content preserved below."
            : job.linkStatus === "active"
            ? "Link verified live — full offer fetched & cached at search time."
            : "Full offer fetched & cached at search time — always available offline."}
        </div>
      </div>

      <div className="detail-panel__body">
        {job.description&&(
          <section className="detail-section">
            <h3 className="detail-section__title">About the role</h3>
            <p className="detail-section__text">{job.description}</p>
          </section>
        )}
        {job.responsibilities?.length>0&&(
          <section className="detail-section">
            <h3 className="detail-section__title">Responsibilities</h3>
            <ul className="detail-list">{job.responsibilities.map((r,i)=><li key={i}>{r}</li>)}</ul>
          </section>
        )}
        {job.requirements?.length>0&&(
          <section className="detail-section">
            <h3 className="detail-section__title">Requirements</h3>
            <ul className="detail-list">{job.requirements.map((r,i)=><li key={i}>{r}</li>)}</ul>
          </section>
        )}
        {((job.matchedSkills?.length||0)+(job.missingSkills?.length||0))>0&&(
          <section className="detail-section">
            <h3 className="detail-section__title">Your skill match</h3>
            {job.matchedSkills?.length>0&&(
              <div className="skill-group">
                <span className="skill-group__label skill-group__label--ok">✓ You have ({job.matchedSkills.length})</span>
                <div className="skill-group__chips">{job.matchedSkills.map((s,i)=><span key={i} className="skill-chip skill-chip--match">{s}</span>)}</div>
              </div>
            )}
            {job.missingSkills?.length>0&&(
              <div className="skill-group" style={{marginTop:8}}>
                <span className="skill-group__label skill-group__label--miss">Gap ({job.missingSkills.length})</span>
                <div className="skill-group__chips">{job.missingSkills.map((s,i)=><span key={i} className="skill-chip skill-chip--miss">{s}</span>)}</div>
              </div>
            )}
          </section>
        )}
        {!job.description&&!job.responsibilities?.length&&(
          <p className="detail-section__text" style={{color:"var(--text-muted)"}}>Full description not available for this listing.</p>
        )}

        <OfferViewer job={job} linkStatus={job.linkStatus || "pending"} />
      </div>

      <div className="detail-panel__footer">
        {isApplied ? (
          <>
            <span className="applied-pill applied-pill--lg" title={`Applied ${relativeFromNow(application.appliedAt)}`}>
              ✓ Applied {relativeFromNow(application.appliedAt)}
            </span>
            {hasMaterials && (
              <button className="btn btn-secondary" onClick={()=>onViewMaterials && onViewMaterials(job)}>
                View what was sent
              </button>
            )}
          </>
        ) : (
          <>
            <button
              className="btn btn-primary"
              style={{ fontSize: 14, padding: "12px 20px", fontWeight: 700, width: "100%" }}
              onClick={()=>onPrepare(job)}
              disabled={isGenerating}
            >
              {isGenerating
                ? <><span className="spinner"/>Tailoring your CV…</>
                : hasMaterials
                  ? `📝 Review & apply to ${job.company} →`
                  : `✨ Tailor CV & cover letter for ${job.company} →`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Word-level diff — LCS on tokens, then merged into equal/removed/added runs.
     Used inside change cards so a paragraph with two-word edits doesn't render
     as a full strikethrough / full-green rewrite (the old behavior).
     Complexity O(m*n); fine for CV paragraphs (< 500 tokens). */
function wordDiff(before, after) {
  const tokenize = (s) => (s || "").match(/\S+|\s+/g) || [];
  const A = tokenize(before);
  const B = tokenize(after);
  const m = A.length, n = B.length;
  if (m === 0 && n === 0) return [];

  // LCS DP — Uint16Array cap of 65535 tokens is plenty for a CV field.
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = A[i - 1] === B[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const ops = [];
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (A[i - 1] === B[j - 1])       { ops.unshift({ type: "eq",  text: A[i - 1] }); i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) { ops.unshift({ type: "del", text: A[i - 1] }); i--; }
    else                              { ops.unshift({ type: "ins", text: B[j - 1] }); j--; }
  }
  while (i > 0) { ops.unshift({ type: "del", text: A[i - 1] }); i--; }
  while (j > 0) { ops.unshift({ type: "ins", text: B[j - 1] }); j--; }

  // Merge adjacent runs of the same type so we render fewer, cleaner spans.
  const merged = [];
  for (const op of ops) {
    const last = merged[merged.length - 1];
    if (last && last.type === op.type) last.text += op.text;
    else merged.push({ ...op });
  }
  return merged;
}

function UnifiedDiff({ before, after, multiline }) {
  const segs = React.useMemo(() => wordDiff(before, after), [before, after]);
  const styles = {
    eq:  { color: "#222" },
    del: { color: "#c0392b", textDecoration: "line-through", background: "rgba(192,57,43,0.08)", padding: "0 2px", borderRadius: 2 },
    ins: { color: "#1e7e34", background: "rgba(39,174,96,0.14)", padding: "0 2px", borderRadius: 2 },
  };
  return (
    <div style={{ lineHeight: 1.6, whiteSpace: multiline ? "pre-wrap" : "normal", fontSize: 14 }}>
      {segs.map((s, i) => <span key={i} style={styles[s.type]}>{s.text}</span>)}
    </div>
  );
}

/* ── Track-change block styled like Microsoft Word ── */
function TrackChange({ change, decision, onDecide }) {
  const isPending  = decision === "pending";
  const isAccepted = decision === "accepted";
  const isRejected = decision === "rejected";

  const box = {
    position: "relative",
    borderLeft: `3px solid ${isPending ? "#e67e22" : isAccepted ? "#27ae60" : "#c0392b"}`,
    padding: "8px 12px 8px 14px",
    margin: "6px 0",
    background: isPending ? "rgba(230,126,34,0.04)" : isAccepted ? "rgba(39,174,96,0.04)" : "rgba(192,57,43,0.04)",
    borderRadius: "0 6px 6px 0",
  };

  const del = {
    textDecoration: "line-through",
    color: "#c0392b",
    fontSize: 15, lineHeight: 1.7,
  };

  const ins = {
    color: "#27ae60",
    textDecoration: "underline",
    textDecorationColor: "rgba(39,174,96,0.4)",
    fontSize: 15, lineHeight: 1.7,
  };

  const kept = { color: "#333", fontSize: 15, lineHeight: 1.7 };

  const btnBase = {
    padding: "4px 12px", fontSize: 12, fontWeight: 600, border: "none",
    borderRadius: 4, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4,
  };

  return (
    <div style={box}>
      {/* Reason badge */}
      <div style={{ fontSize: 12, color: "#888", fontStyle: "italic", marginBottom: 6 }}>
        {change.reason}
      </div>

      {/* Text diff */}
      <div style={{ marginBottom: 8 }}>
        {isPending && (
          <>
            {change.original && <><span style={del}>{change.original}</span>{" "}</>}
            <span style={ins}>{change.adapted}</span>
          </>
        )}
        {isAccepted && (
          <span style={kept}>{change.adapted}</span>
        )}
        {isRejected && (
          <span style={kept}>{change.original}</span>
        )}
      </div>

      {/* Action buttons */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {isPending && (
          <>
            <button style={{ ...btnBase, background: "rgba(39,174,96,0.12)", color: "#27ae60" }}
              onClick={() => onDecide(change.id, "accepted")}>✓ Accept</button>
            <button style={{ ...btnBase, background: "rgba(192,57,43,0.1)", color: "#c0392b" }}
              onClick={() => onDecide(change.id, "rejected")}>✕ Reject</button>
          </>
        )}
        {isAccepted && (
          <>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#27ae60" }}>✓ Accepted</span>
            <button style={{ fontSize: 11, background: "none", border: "none", cursor: "pointer", color: "#888", textDecoration: "underline" }}
              onClick={() => onDecide(change.id, "pending")}>undo</button>
          </>
        )}
        {isRejected && (
          <>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#c0392b" }}>✕ Rejected — original kept</span>
            <button style={{ fontSize: 11, background: "none", border: "none", cursor: "pointer", color: "#888", textDecoration: "underline" }}
              onClick={() => onDecide(change.id, "pending")}>undo</button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Helper: download a file from backend as blob ── */
async function triggerDownload(filePath) {
  // Rewrite /outputs/file to /api/outputs/file for CRA proxy compatibility
  const apiPath = filePath.replace(/^\/outputs\//, "/api/outputs/");
  const url = `${API}${apiPath}`;
  const resp = await axios.get(url, { responseType: "blob" });
  const blob = new Blob([resp.data]);
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filePath.split("/").pop();
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(blobUrl);
}

/* ── Rich change card: human label + before/after + Accept/Reject/Edit ── */
function ChangeCard({ index, change, decision, label, onDecide, onEdit }) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(change.adapted);

  React.useEffect(() => { setDraft(change.adapted); }, [change.adapted]);

  const save = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const next = (draft || "").trim();
    setEditing(false);
    if (next && next !== change.adapted) {
      onEdit(change.id, next);
      toast.success("Suggestion modified");
    }
  };
  const cancelEdit = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setEditing(false);
    setDraft(change.adapted);
  };
  const startEdit = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setEditing(true);
  };
  const stop = (e) => { if (e && e.stopPropagation) e.stopPropagation(); };

  const isMultiline = /\n/.test(change.original) || /\n/.test(change.adapted);
  const color = decision === "accepted" ? "#27ae60" : decision === "rejected" ? "#c0392b" : "#e67e22";
  const statusLabel = decision === "accepted" ? "Accepted" : decision === "rejected" ? "Rejected" : "Pending";

  const renderText = (text, kind) => {
    if (!text) return null;
    const baseStyle = kind === "del"
      ? { color: "#c0392b", textDecoration: "line-through", whiteSpace: "pre-wrap" }
      : { color: "#1e7e34", whiteSpace: "pre-wrap" };
    if (isMultiline) {
      return (
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {splitBullets(text).map((b, i) => <li key={i} style={{ ...baseStyle, marginBottom: 3, lineHeight: 1.5 }}>{b}</li>)}
        </ul>
      );
    }
    return <div style={{ ...baseStyle, lineHeight: 1.5 }}>{text}</div>;
  };

  // Unified word-level diff — replaces the old "whole thing struck through / whole
  // thing green" view. Neutral text is shown as-is; only the actually-changed
  // words get strikethrough or highlight, so a paragraph that swaps two words
  // no longer looks like a full rewrite.
  const renderUnified = (before, after) => (
    <UnifiedDiff before={before || ""} after={after || ""} multiline={isMultiline} />
  );

  return (
    <div style={{
      background: "#fff", borderRadius: 6, padding: "10px 12px",
      border: `1px solid ${color}`, borderLeft: `4px solid ${color}`,
      opacity: decision === "rejected" ? 0.7 : 1,
    }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <span style={{ width: 18, height: 18, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#fff", background: color, flexShrink: 0 }}>{index + 1}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#222", flex: 1 }}>{label}</span>
        <span style={{ fontSize: 10, color, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{statusLabel}</span>
      </div>

      {/* Reason */}
      {change.reason && (
        <div style={{ fontSize: 11, color: "#888", fontStyle: "italic", marginBottom: 8 }}>
          {change.reason}
        </div>
      )}

      {/* Word-level diff — one unified view instead of two blocks.
          Unchanged words render neutrally; only real edits are marked. */}
      <div style={{ fontSize: 13, marginBottom: 8 }}>
        <div style={{ fontSize: 10, color: "#999", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
          {change.original ? "Suggested change" : "New addition"}
        </div>
        {editing ? (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onClick={stop}
            onMouseDown={stop}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); setEditing(false); setDraft(change.adapted); }
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
            }}
            style={{
              width: "100%", minHeight: isMultiline ? 100 : 60, padding: 8,
              fontSize: 13, lineHeight: 1.5, fontFamily: "inherit",
              border: "2px solid #4f6df5", borderRadius: 4, resize: "vertical",
            }}
            autoFocus
            placeholder={isMultiline ? "One bullet per line. Ctrl+Enter to save, Esc to cancel." : "Ctrl+Enter to save, Esc to cancel."}
          />
        ) : change.original ? (
          renderUnified(change.original, change.adapted)
        ) : (
          renderText(change.adapted, "ins")
        )}
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {editing ? (
          <>
            <button onClick={save} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 600, border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(79,109,245,0.18)", color: "#4f6df5" }}>💾 Save edit</button>
            <button onClick={cancelEdit} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 600, border: "none", borderRadius: 4, cursor: "pointer", background: "#f0f0f0", color: "#666" }}>Cancel</button>
          </>
        ) : decision === "pending" ? (
          <>
            <button onClick={(e) => { stop(e); onDecide(change.id, "accepted"); }} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 600, border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(39,174,96,0.18)", color: "#1e7e34" }}>✓ Accept</button>
            <button onClick={(e) => { stop(e); onDecide(change.id, "rejected"); }} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 600, border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(192,57,43,0.15)", color: "#c0392b" }}>✕ Reject</button>
            <button onClick={startEdit} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 600, border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(79,109,245,0.15)", color: "#4f6df5" }}>✎ Modify</button>
          </>
        ) : (
          <>
            <span style={{ fontSize: 11, color, fontWeight: 600 }}>{statusLabel}</span>
            <button onClick={(e) => { stop(e); onDecide(change.id, "pending"); }} style={{ fontSize: 11, background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer" }}>undo</button>
            {decision === "accepted" && (
              <button onClick={startEdit} style={{ fontSize: 11, background: "none", border: "none", color: "#4f6df5", textDecoration: "underline", cursor: "pointer" }}>modify</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── Highlight occurrences of change.original inside the rendered Word HTML ── */
function highlightChangesInHtml(html, changes, decisions, cvData) {
  if (!html) return { html: "", matched: new Set() };
  let result = html;
  const matched = new Set();
  const sorted = [...changes].sort(
    (a, b) => (String(b.original || "").length) - (String(a.original || "").length)
  );

  const escapeRegex = (s) =>
    s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

  // For a given field path, return an "anchor index" in `result` near which we should
  // look for the match. Returns -1 if no anchor is known.
  const findAnchorIdx = (field) => {
    if (!field) return -1;
    const expMatch = String(field).match(/^experience\[(\d+)\]/i);
    if (expMatch && cvData?.experience) {
      const exp = cvData.experience[parseInt(expMatch[1], 10)];
      if (exp?.company) {
        const re = new RegExp(escapeRegex(exp.company), "i");
        const m = re.exec(result);
        if (m) return m.index;
      }
      if (exp?.title) {
        // For experience entries, even just the title can disambiguate by occurrence index
        return -1;
      }
    }
    const eduMatch = String(field).match(/^education\[(\d+)\]/i);
    if (eduMatch && cvData?.education) {
      const edu = cvData.education[parseInt(eduMatch[1], 10)];
      if (edu?.institution) {
        const re = new RegExp(escapeRegex(edu.institution), "i");
        const m = re.exec(result);
        if (m) return m.index;
      }
    }
    return -1;
  };

  // Wrap an occurrence of `text` in `result`. If `anchorIdx >= 0`, pick the occurrence
  // closest to anchorIdx (within a 2000-char window); otherwise wrap the first match.
  const wrapMatch = (text, changeId, status, anchorIdx = -1) => {
    if (!text || text.length < 4) return false;
    const re = new RegExp(escapeRegex(text), "gi");
    const matches = [];
    let m;
    while ((m = re.exec(result)) !== null) {
      matches.push({ start: m.index, end: m.index + m[0].length, raw: m[0] });
      if (m.index === re.lastIndex) re.lastIndex++; // avoid zero-length infinite loop
    }
    if (matches.length === 0) return false;

    let chosen;
    if (anchorIdx >= 0 && matches.length > 1) {
      // Pick the match closest to (and ideally AFTER) the anchor
      let best = null;
      let bestScore = Infinity;
      for (const cand of matches) {
        // Prefer matches close to the anchor; small penalty for matches before the anchor
        const dist = Math.abs(cand.start - anchorIdx);
        const beforeAnchor = cand.start < anchorIdx - 100;
        const score = dist + (beforeAnchor ? 800 : 0);
        if (score < bestScore) { bestScore = score; best = cand; }
      }
      chosen = best || matches[0];
    } else {
      chosen = matches[0];
    }

    const before = result.slice(0, chosen.start);
    const after = result.slice(chosen.end);
    result = `${before}<mark class="cv-change cv-change-${status}" data-change-id="${changeId}">${chosen.raw}</mark>${after}`;
    return true;
  };

  for (const c of sorted) {
    if (matched.has(c.id)) continue;
    const orig = String(c.original || "").trim();
    if (!orig) continue;
    const status = decisions[c.id] || "pending";
    const anchor = findAnchorIdx(c.field);

    const lines = orig
      .split(/\n+/)
      .map((l) => l.trim().replace(/^[•\-*]\s*/, ""))
      .filter((l) => l.length >= 4);

    if (lines.length > 1) {
      let any = false;
      for (const line of lines) {
        if (wrapMatch(line, c.id, status, anchor)) any = true;
      }
      if (!any) any = wrapMatch(orig, c.id, status, anchor);
      if (any) matched.add(c.id);
    } else {
      if (wrapMatch(orig, c.id, status, anchor)) matched.add(c.id);
    }
  }
  return { html: result, matched };
}

/* ── Build the merged final CV from accepted changes (mirrors backend /review merge) ── */
function buildMergedCV(cvData, changes, decisions, skillsReordered) {
  const merged = JSON.parse(JSON.stringify(cvData || {}));
  const applyAt = (target, field, value) => {
    if (!field) return;
    if (["name", "headline", "summary", "phone", "email", "location"].includes(field)) {
      target[field] = value; return;
    }
    const expM = field.match(/^experience\[(\d+)\]\.(\w+)$/i);
    if (expM) {
      const i = +expM[1], sub = expM[2];
      if (!Array.isArray(target.experience)) target.experience = [];
      if (!target.experience[i]) target.experience[i] = {};
      target.experience[i][sub] = value; return;
    }
    const eduM = field.match(/^education\[(\d+)\]\.(\w+)$/i);
    if (eduM) {
      const i = +eduM[1], sub = eduM[2];
      if (!Array.isArray(target.education)) target.education = [];
      if (!target.education[i]) target.education[i] = {};
      target.education[i][sub] = value; return;
    }
    const projM = field.match(/^projects?\[(\d+)\]\.(\w+)$/i);
    if (projM) {
      const i = +projM[1], sub = projM[2];
      if (!Array.isArray(target.projects)) target.projects = [];
      if (!target.projects[i]) target.projects[i] = {};
      target.projects[i][sub] = value; return;
    }
  };
  for (const c of changes || []) {
    if (decisions[c.id] !== "accepted") continue;
    if (c.field === "skills" || c.field === "skills order") {
      if (Array.isArray(skillsReordered)) merged.skills = skillsReordered;
      continue;
    }
    applyAt(merged, c.field, c.adapted);
  }
  return merged;
}

/* ── Render the merged CV as clean structured HTML (final preview) ── */
function FinalCVPreview({ cv }) {
  const S = {
    doc: { background: "#fff", padding: "32px 44px", maxWidth: 760, margin: "0 auto", color: "#222", lineHeight: 1.6 },
    name: { textAlign: "center", fontWeight: 700, fontSize: 24, marginBottom: 4 },
    headline: { textAlign: "center", fontSize: 13, color: "#555", fontStyle: "italic", marginBottom: 6 },
    contact: { textAlign: "center", fontSize: 12, color: "#666", marginBottom: 4 },
    links: { textAlign: "center", fontSize: 12, color: "#4f6df5", marginBottom: 18 },
    h2: { fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#666", borderBottom: "1px solid #ddd", paddingBottom: 4, marginTop: 18, marginBottom: 10 },
    p: { fontSize: 14, margin: "0 0 6px", lineHeight: 1.6 },
    expTitle: { fontWeight: 600, fontSize: 14 },
    expCompany: { fontSize: 13, color: "#666" },
    expDur: { fontSize: 12, color: "#999" },
    sk: { display: "inline-block", padding: "2px 10px", borderRadius: 100, fontSize: 12, border: "1px solid #ddd", margin: 2 },
  };
  const bulletItems = (text) => splitBullets(text);
  return (
    <div style={S.doc}>
      <div style={S.name}>{cv.name || ""}</div>
      {cv.headline && <div style={S.headline}>{cv.headline}</div>}
      <div style={S.contact}>{[cv.email, cv.phone, cv.location].filter(Boolean).join("  ·  ")}</div>
      {Array.isArray(cv.links) && cv.links.length > 0 && (
        <div style={S.links}>
          {cv.links.map((l, i) => (
            <span key={i}>
              {i > 0 && <span style={{ color: "#ccc", margin: "0 6px" }}>·</span>}
              <a href={l} target="_blank" rel="noreferrer" style={{ color: "#4f6df5", textDecoration: "none" }}>{l.replace(/^https?:\/\/(www\.)?/, "")}</a>
            </span>
          ))}
        </div>
      )}
      {cv.summary && (<><div style={S.h2}>Summary</div><p style={S.p}>{cv.summary}</p></>)}
      {(cv.experience || []).length > 0 && (
        <>
          <div style={S.h2}>Experience</div>
          {cv.experience.map((e, i) => (
            <div key={i} style={{ marginBottom: 14 }}>
              <div style={S.expTitle}>{e.title}</div>
              <div style={S.expCompany}>{e.company} {e.duration && <span style={{ marginLeft: 6 }}>· <span style={S.expDur}>{e.duration}</span></span>}</div>
              {isBulleted(e.description) ? (
                <ul style={{ paddingLeft: 20, margin: "4px 0" }}>{bulletItems(e.description).map((b, j) => <li key={j} style={{ fontSize: 14, marginBottom: 3 }}>{b}</li>)}</ul>
              ) : e.description ? <p style={{ ...S.p, marginTop: 4 }}>{e.description}</p> : null}
            </div>
          ))}
        </>
      )}
      {(cv.education || []).length > 0 && (
        <>
          <div style={S.h2}>Education</div>
          {cv.education.map((e, i) => (
            <div key={i} style={{ marginBottom: 8 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{e.degree}</div>
              <div style={{ fontSize: 13, color: "#666" }}>{e.institution} {e.year && <span style={{ color: "#999" }}>· {e.year}</span>}</div>
              {e.details && <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{e.details}</div>}
            </div>
          ))}
        </>
      )}
      {(cv.projects || []).length > 0 && (
        <>
          <div style={S.h2}>Projects</div>
          {cv.projects.map((p, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</div>
              {p.description && (isBulleted(p.description)
                ? <ul style={{ paddingLeft: 20, margin: "4px 0" }}>{bulletItems(p.description).map((b, j) => <li key={j} style={{ fontSize: 14 }}>{b}</li>)}</ul>
                : <p style={{ ...S.p, marginTop: 2 }}>{p.description}</p>)}
              {Array.isArray(p.technologies) && p.technologies.length > 0 && (
                <div style={{ fontSize: 12, color: "#666", fontStyle: "italic", marginTop: 2 }}>{p.technologies.join("  ·  ")}</div>
              )}
            </div>
          ))}
        </>
      )}
      {(cv.skills || []).length > 0 && (<><div style={S.h2}>Skills</div><div>{cv.skills.map((s, i) => <span key={i} style={S.sk}>{s}</span>)}</div></>)}
      {(cv.languages || []).length > 0 && (<><div style={S.h2}>Languages</div><div style={S.p}>{cv.languages.join("  ·  ")}</div></>)}
      {(cv.certifications || []).length > 0 && (<><div style={S.h2}>Certifications</div><ul style={{ paddingLeft: 20, margin: "4px 0" }}>{cv.certifications.map((c, i) => <li key={i} style={{ fontSize: 14 }}>{c}</li>)}</ul></>)}
      {(cv.awards || []).length > 0 && (<><div style={S.h2}>Awards</div><ul style={{ paddingLeft: 20, margin: "4px 0" }}>{cv.awards.map((a, i) => <li key={i} style={{ fontSize: 14 }}>{a}</li>)}</ul></>)}
      {(cv.publications || []).length > 0 && (<><div style={S.h2}>Publications</div><ul style={{ paddingLeft: 20, margin: "4px 0" }}>{cv.publications.map((p, i) => <li key={i} style={{ fontSize: 14 }}>{p}</li>)}</ul></>)}
      {(cv.extraSections || []).map((s, i) => s && s.content && (
        <React.Fragment key={i}>
          <div style={S.h2}>{s.heading || "Additional"}</div>
          {isBulleted(s.content) ? (
            <ul style={{ paddingLeft: 20, margin: "4px 0" }}>{bulletItems(s.content).map((b, j) => <li key={j} style={{ fontSize: 14 }}>{b}</li>)}</ul>
          ) : <p style={{ ...S.p, whiteSpace: "pre-wrap" }}>{s.content}</p>}
        </React.Fragment>
      ))}
    </div>
  );
}

/* ── Short label for a pin chip — section-focused, ~20 char max ── */
function formatPinLabel(field, cvData) {
  if (!field) return "Note";
  const f = String(field);
  if (f === "name") return "Name";
  if (f === "headline") return "Headline";
  if (f === "summary") return "Summary";
  if (f === "skills") return "Skills";
  const expMatch = f.match(/^experience\[(\d+)\]\.(\w+)$/i);
  if (expMatch) {
    const exp = cvData?.experience?.[parseInt(expMatch[1], 10)] || {};
    const where = exp.company || exp.title || `Role #${parseInt(expMatch[1], 10) + 1}`;
    return where.length > 22 ? where.slice(0, 21) + "…" : where;
  }
  const eduMatch = f.match(/^education\[(\d+)\]\.(\w+)$/i);
  if (eduMatch) {
    const edu = cvData?.education?.[parseInt(eduMatch[1], 10)] || {};
    const where = edu.institution || edu.degree || `Education`;
    return where.length > 22 ? where.slice(0, 21) + "…" : where;
  }
  return f.length > 22 ? f.slice(0, 21) + "…" : f;
}

/* ── PinnedCvView: Word HTML with inline highlights (or PDF iframe + pins fallback) + always-visible card column ── */
function PinnedCvView({ cvData, cvFileId, changes, decisions, onDecide, onEdit }) {
  const [activeId, setActiveId] = React.useState(null);
  const [pulseId, setPulseId] = React.useState(null);
  const cardRefs = React.useRef({});
  const htmlContainerRef = React.useRef(null);

  const fileUrl = (cvData._fileId || cvFileId)
    ? `http://localhost:3001/uploads/${cvData._fileId || cvFileId}`
    : null;

  const useHtmlView = !!cvData._rawHtml;

  const lines = React.useMemo(
    () => String(cvData?._rawText || "").split("\n").map((l) => l.trim()),
    [cvData?._rawText]
  );

  // Compute pin positions; de-collide pins that would stack (used for PDF fallback view)
  const pins = React.useMemo(() => {
    const raw = changes.map((c) => ({
      id: c.id,
      change: c,
      pos: estimatePinPosition(c, lines, cvData),
    }));
    raw.sort((a, b) => a.pos - b.pos);
    const minGap = 0.045;
    for (let i = 1; i < raw.length; i++) {
      if (raw[i].pos - raw[i - 1].pos < minGap) {
        raw[i].pos = Math.min(0.97, raw[i - 1].pos + minGap);
      }
    }
    return raw.map((p, i) => ({ ...p, displayIdx: i + 1 }));
  }, [changes, lines, cvData]);

  // For Word HTML view: pre-process the HTML to wrap matched original text in <mark>
  const { html: highlightedHtml, matched: htmlMatched } = React.useMemo(
    () => useHtmlView ? highlightChangesInHtml(cvData._rawHtml, changes, decisions, cvData) : { html: "", matched: new Set() },
    [cvData._rawHtml, changes, decisions, useHtmlView, cvData]
  );

  const focusChange = React.useCallback((id) => {
    setActiveId(id);
    setPulseId(id);
    setTimeout(() => setPulseId((cur) => (cur === id ? null : cur)), 900);
    const node = cardRefs.current[id];
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    // Also scroll the matching highlighted text into view inside the HTML container
    if (htmlContainerRef.current) {
      const mark = htmlContainerRef.current.querySelector(`mark[data-change-id="${id}"]`);
      if (mark) mark.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, []);

  // Wire click handlers on dynamically-injected <mark> elements
  React.useEffect(() => {
    if (!useHtmlView || !htmlContainerRef.current) return;
    const marks = htmlContainerRef.current.querySelectorAll("mark[data-change-id]");
    const handlers = [];
    marks.forEach((m) => {
      const id = m.getAttribute("data-change-id");
      const fn = () => focusChange(id);
      m.addEventListener("click", fn);
      handlers.push([m, fn]);
    });
    return () => { handlers.forEach(([m, fn]) => m.removeEventListener("click", fn)); };
  }, [highlightedHtml, focusChange, useHtmlView]);

  // Highlight the actively focused mark with a stronger ring
  React.useEffect(() => {
    if (!useHtmlView || !htmlContainerRef.current) return;
    const marks = htmlContainerRef.current.querySelectorAll("mark[data-change-id]");
    marks.forEach((m) => {
      m.classList.toggle("cv-change--active", m.getAttribute("data-change-id") === activeId);
    });
  }, [activeId, highlightedHtml, useHtmlView]);

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "minmax(0, 1fr) 380px",
      gap: 14,
      alignItems: "start",
    }}>
      {/* LEFT: rendered CV — HTML view with inline highlights for Word, PDF iframe + pins for PDF */}
      <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", boxShadow: "0 1px 6px rgba(0,0,0,0.06)" }}>
        <div style={{ padding: "8px 12px", background: "#f8f8f8", borderBottom: "1px solid #eee", fontSize: 11, color: "#666", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>
            {useHtmlView
              ? "Your CV — yellow-highlighted text is being changed. Click a highlight to focus its card."
              : "Your original CV — pins on the right show which section each change affects."}
          </span>
          {fileUrl && (
            <a href={fileUrl} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", textDecoration: "none" }}>
              Open original ↗
            </a>
          )}
        </div>

        {useHtmlView ? (
          /* Word doc: render HTML directly with inline highlights on changed text */
          <div
            ref={htmlContainerRef}
            className="cv-html-view"
            style={{
              padding: "32px 48px",
              height: "82vh",
              overflowY: "auto",
              fontFamily: "'Calibri', 'Segoe UI', Arial, sans-serif",
              fontSize: 14,
              lineHeight: 1.6,
              color: "#222",
            }}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          /* PDF or plain text: original PDF iframe with pin chips along the right edge */
          <div style={{ position: "relative", height: "82vh", background: "#fff" }}>
            {fileUrl ? (
              <iframe
                src={fileUrl}
                title="Your original CV"
                style={{ width: "100%", height: "100%", border: "none", display: "block" }}
              />
            ) : cvData?._rawText ? (
              <div style={{ padding: "32px 40px", fontFamily: "'Calibri', Arial, sans-serif", fontSize: 14, lineHeight: 1.7, color: "#333", whiteSpace: "pre-wrap", height: "100%", overflowY: "auto" }}>
                {cvData._rawText}
              </div>
            ) : (
              <div style={{ padding: 60, textAlign: "center", color: "#999" }}>CV file not available — please re-upload.</div>
            )}

            <div style={{
              position: "absolute", top: 0, right: 0, width: 170, height: "100%",
              background: "linear-gradient(to right, rgba(255,255,255,0), rgba(255,255,255,0.92) 30%)",
              pointerEvents: "none",
            }}>
              {pins.map((p) => {
                const dec = decisions[p.id];
                const color = dec === "accepted" ? "#27ae60" : dec === "rejected" ? "#c0392b" : "#e67e22";
                const isActive = activeId === p.id;
                const label = formatPinLabel(p.change.field, cvData);
                return (
                  <button
                    key={p.id}
                    onClick={() => focusChange(p.id)}
                    title={`${p.displayIdx}. ${formatFieldLabel(p.change.field, cvData)} — ${p.change.reason || ""}`}
                    style={{
                      position: "absolute",
                      top: `calc(${(p.pos * 100).toFixed(2)}% - 14px)`,
                      right: 6,
                      minWidth: 110, maxWidth: 156,
                      height: 26,
                      padding: "0 8px 0 6px",
                      borderRadius: 13,
                      border: isActive ? "2px solid #4f6df5" : `2px solid ${color}`,
                      background: "#fff",
                      color: "#222", fontSize: 11, fontWeight: 600,
                      cursor: "pointer",
                      boxShadow: isActive ? "0 0 0 4px rgba(79,109,245,0.25), 0 2px 6px rgba(0,0,0,0.18)" : "0 2px 6px rgba(0,0,0,0.18)",
                      pointerEvents: "auto",
                      display: "inline-flex", alignItems: "center", gap: 6,
                      transition: "transform 0.12s",
                      transform: isActive ? "scale(1.04)" : "scale(1)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span style={{
                      flexShrink: 0,
                      width: 18, height: 18, borderRadius: "50%",
                      background: color, color: "#fff",
                      fontSize: 10, fontWeight: 700,
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                    }}>
                      {dec === "accepted" ? "✓" : dec === "rejected" ? "✕" : p.displayIdx}
                    </span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
                  </button>
                );
              })}
            </div>

            {pins.length === 0 && (
              <div style={{
                position: "absolute", top: 14, right: 12, padding: "6px 10px",
                background: "rgba(255,255,255,0.95)", border: "1px solid #ddd",
                borderRadius: 6, fontSize: 11, color: "#888", fontStyle: "italic",
                boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
              }}>
                No suggested changes
              </div>
            )}
          </div>
        )}

        {useHtmlView && htmlMatched.size < changes.length && (
          <div style={{ padding: "6px 12px", background: "#fff8e1", borderTop: "1px solid #f0e0a0", fontSize: 11, color: "#7a5b00" }}>
            ⚠ {changes.length - htmlMatched.size} change{(changes.length - htmlMatched.size) !== 1 ? "s" : ""} couldn't be located in the document — review them in the cards on the right.
          </div>
        )}
      </div>

      {/* RIGHT: always-visible cards column */}
      <div style={{
        background: "var(--bg-elevated)", borderRadius: 8,
        border: "1px solid var(--border)", padding: "12px 10px",
        position: "sticky", top: 20,
        maxHeight: "calc(82vh + 36px)", overflowY: "auto",
        display: "flex", flexDirection: "column", gap: 10,
      }}>
        <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "0 4px" }}>
          Click a pin or a card to focus it.
        </div>
        {pins.length === 0 && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontStyle: "italic", padding: "12px 4px" }}>
            No suggested changes for this role.
          </div>
        )}
        {pins.map((p) => {
          const isPulsing = pulseId === p.id;
          const isActive = activeId === p.id;
          return (
            <div
              key={p.id}
              ref={(el) => { cardRefs.current[p.id] = el; }}
              onClick={(e) => {
                // Only focus on plain card clicks — never when the user is hitting a button or typing
                if (e.target.closest("button, textarea, input, a")) return;
                setActiveId(p.id);
              }}
              style={{
                borderRadius: 8,
                outline: isActive ? "2px solid #4f6df5" : "none",
                boxShadow: isPulsing ? "0 0 0 4px rgba(79,109,245,0.35)" : "none",
                transition: "box-shadow 0.4s, outline 0.2s",
              }}
            >
              <ChangeCard
                index={p.displayIdx - 1}
                change={p.change}
                decision={decisions[p.id]}
                label={formatFieldLabel(p.change.field, cvData)}
                onDecide={onDecide}
                onEdit={onEdit}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Estimate a change's vertical position (0..1) within the CV's raw text ── */
function estimatePinPosition(change, lines, cvData) {
  const orig = String(change.original || "").trim();
  if (orig) {
    const probe = orig.slice(0, 40).toLowerCase();
    const idx = lines.findIndex((l) => l.toLowerCase().includes(probe));
    if (idx !== -1) return idx / Math.max(1, lines.length);
  }
  const field = String(change.field || "").toLowerCase();
  if (field.includes("name")) return 0.0;
  if (field.includes("headline")) return 0.03;
  if (field.includes("summary")) return 0.1;
  if (field.includes("experience")) {
    const m = field.match(/\[(\d+)\]/);
    const i = m ? parseInt(m[1], 10) : 0;
    const exp = cvData?.experience?.[i];
    if (exp?.title) {
      const probe = exp.title.toLowerCase().slice(0, 25);
      const lineIdx = lines.findIndex((l) => l.toLowerCase().includes(probe));
      if (lineIdx !== -1) return lineIdx / Math.max(1, lines.length);
    }
    return Math.min(0.65, 0.25 + i * 0.1);
  }
  if (field.includes("education")) return 0.7;
  if (field.includes("skills")) return 0.8;
  if (field.includes("project")) return 0.85;
  return 0.92;
}

/* ── Format an internal field path into a human-readable label ── */
function formatFieldLabel(field, cvData) {
  if (!field) return "General suggestion";
  const f = String(field);
  if (f === "name") return "Name";
  if (f === "headline") return "Headline / Tagline";
  if (f === "summary") return "Professional Summary";
  if (f === "skills") return "Skills — reorder";

  const expMatch = f.match(/^experience\[(\d+)\]\.(\w+)$/i);
  if (expMatch) {
    const idx = parseInt(expMatch[1], 10);
    const sub = expMatch[2].toLowerCase();
    const exp = cvData?.experience?.[idx] || {};
    const where = [exp.title, exp.company].filter(Boolean).join(" at ") || `Role #${idx + 1}`;
    const subLabel = { title: "title", description: "bullets", company: "company" }[sub] || sub;
    return `${where} — ${subLabel}`;
  }

  const eduMatch = f.match(/^education\[(\d+)\]\.(\w+)$/i);
  if (eduMatch) {
    const idx = parseInt(eduMatch[1], 10);
    const sub = eduMatch[2].toLowerCase();
    const edu = cvData?.education?.[idx] || {};
    const where = [edu.degree, edu.institution].filter(Boolean).join(" — ") || `Education #${idx + 1}`;
    return `${where} — ${sub}`;
  }

  const projMatch = f.match(/^projects?\[(\d+)\]\.(\w+)$/i);
  if (projMatch) {
    const idx = parseInt(projMatch[1], 10);
    const sub = projMatch[2].toLowerCase();
    const proj = cvData?.projects?.[idx] || {};
    return `Project: ${proj.name || `#${idx + 1}`} — ${sub}`;
  }

  return f.replace(/_/g, " ");
}

/* ── Bullet helpers ── */
function splitBullets(text) {
  if (!text) return [];
  // Split on newlines, strip leading bullet markers and whitespace
  return String(text)
    .split(/\n+/)
    .map((l) => l.trim().replace(/^[•\-*]\s*/, ""))
    .filter(Boolean);
}
function isBulleted(text) {
  if (!text) return false;
  return /\n/.test(text) || /^[•\-*]\s/m.test(text);
}

/* ── Bullet-aware track-change block: renders multi-bullet original→adapted as two <ul> stacks ── */
function BulletDiffBlock({ change, decision, onDecide, onEdit, registerNode }) {
  const [editing, setEditing] = React.useState(false);
  const editRef = React.useRef(null);
  const containerRef = React.useRef(null);

  React.useEffect(() => {
    if (containerRef.current && registerNode) registerNode(change.id, containerRef.current);
  }, [change.id, registerNode]);

  React.useEffect(() => {
    if (editing && editRef.current) editRef.current.focus();
  }, [editing]);

  const finishEdit = () => {
    const next = editRef.current?.value.trim();
    setEditing(false);
    if (next && next !== change.adapted) onEdit(change.id, next);
  };

  const originalBullets = splitBullets(change.original);
  const adaptedBullets = splitBullets(change.adapted);

  const liBase = { fontSize: 15, lineHeight: 1.6, marginBottom: 4 };
  const ulBase = { paddingLeft: 22, margin: "4px 0" };
  const chipBtn = (bg, color) => ({
    padding: "2px 8px", borderRadius: 3, border: "none", cursor: "pointer",
    background: bg, color, fontWeight: 600, fontSize: 11, marginRight: 4,
  });

  return (
    <div ref={containerRef} data-change-id={change.id} style={{ position: "relative" }}>
      {decision === "pending" && (
        <>
          {originalBullets.length > 0 && (
            <ul style={{ ...ulBase, opacity: 0.7 }}>
              {originalBullets.map((b, i) => (
                <li key={i} style={{ ...liBase, textDecoration: "line-through", color: "#c0392b" }}>{b}</li>
              ))}
            </ul>
          )}
          {editing ? (
            <textarea
              ref={editRef}
              defaultValue={change.adapted}
              onBlur={finishEdit}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finishEdit(); }
              }}
              style={{ width: "100%", minHeight: 80, padding: 8, fontSize: 14, lineHeight: 1.5, border: "2px solid #27ae60", borderRadius: 4, fontFamily: "inherit" }}
              placeholder="One bullet per line. Ctrl+Enter to save, Esc to cancel."
            />
          ) : (
            <ul style={{ ...ulBase, background: "rgba(39,174,96,0.08)", borderRadius: 4, padding: "4px 4px 4px 22px" }}>
              {adaptedBullets.map((b, i) => (
                <li key={i} style={{ ...liBase, color: "#1e7e34" }}>{b}</li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 0 }}>
            <button style={chipBtn("rgba(39,174,96,0.18)", "#1e7e34")} onClick={() => onDecide(change.id, "accepted")}>✓ Accept</button>
            <button style={chipBtn("rgba(192,57,43,0.15)", "#c0392b")} onClick={() => onDecide(change.id, "rejected")}>✕ Reject</button>
            {!editing && <button style={chipBtn("rgba(79,109,245,0.15)", "#4f6df5")} onClick={() => setEditing(true)}>✎ Edit</button>}
            <span style={{ marginLeft: 8, fontSize: 11, color: "#888", fontStyle: "italic" }}>{change.reason}</span>
          </div>
        </>
      )}
      {decision === "accepted" && (
        <>
          <ul style={ulBase}>
            {adaptedBullets.map((b, i) => <li key={i} style={liBase}>{b}</li>)}
          </ul>
          <button style={{ ...chipBtn("transparent", "#888"), fontSize: 10, textDecoration: "underline" }} onClick={() => onDecide(change.id, "pending")}>undo</button>
        </>
      )}
      {decision === "rejected" && (
        <>
          <ul style={ulBase}>
            {originalBullets.map((b, i) => <li key={i} style={liBase}>{b}</li>)}
          </ul>
          <button style={{ ...chipBtn("transparent", "#888"), fontSize: 10, textDecoration: "underline" }} onClick={() => onDecide(change.id, "pending")}>undo</button>
        </>
      )}
    </div>
  );
}

/* ── Inline track-change span: strikethrough original + editable green insert ── */
function InlineDiff({ change, decision, onDecide, onEdit, registerNode }) {
  const [editing, setEditing] = useState(false);
  const editRef = React.useRef(null);
  const containerRef = React.useRef(null);

  React.useEffect(() => {
    if (containerRef.current && registerNode) registerNode(change.id, containerRef.current);
  }, [change.id, registerNode]);

  React.useEffect(() => {
    if (editing && editRef.current) {
      editRef.current.focus();
      // place cursor at end
      const range = document.createRange();
      range.selectNodeContents(editRef.current);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }, [editing]);

  const finishEdit = () => {
    const next = editRef.current?.innerText.trim();
    setEditing(false);
    if (next && next !== change.adapted) onEdit(change.id, next);
  };

  const del = { textDecoration: "line-through", color: "#c0392b" };
  const ins = { color: "#1e7e34", background: "rgba(39,174,96,0.12)", padding: "0 3px", borderRadius: 3, textDecoration: "underline", textDecorationColor: "rgba(39,174,96,0.5)" };
  const kept = { color: "inherit" };

  const chip = {
    display: "inline-flex", gap: 4, marginLeft: 6, verticalAlign: "middle",
    fontSize: 11, lineHeight: 1,
  };
  const chipBtn = (bg, color) => ({
    padding: "2px 7px", borderRadius: 3, border: "none", cursor: "pointer",
    background: bg, color, fontWeight: 600, fontSize: 11,
  });

  return (
    <span ref={containerRef} data-change-id={change.id} style={{ position: "relative" }}>
      {decision === "pending" && (
        <>
          {change.original && <><span style={del}>{change.original}</span>{" "}</>}
          {editing ? (
            <span
              ref={editRef}
              contentEditable
              suppressContentEditableWarning
              style={{ ...ins, outline: "2px solid #27ae60", cursor: "text" }}
              onBlur={finishEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finishEdit(); }
                if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
              }}
            >{change.adapted}</span>
          ) : (
            <span style={ins}>{change.adapted}</span>
          )}
          <span style={chip}>
            <button title="Accept" style={chipBtn("rgba(39,174,96,0.18)", "#1e7e34")} onClick={() => onDecide(change.id, "accepted")}>✓</button>
            <button title="Reject" style={chipBtn("rgba(192,57,43,0.15)", "#c0392b")} onClick={() => onDecide(change.id, "rejected")}>✕</button>
            <button title="Edit" style={chipBtn("rgba(79,109,245,0.15)", "#4f6df5")} onClick={() => setEditing(true)}>✎</button>
          </span>
        </>
      )}
      {decision === "accepted" && <span style={kept}>{change.adapted}</span>}
      {decision === "rejected" && <span style={kept}>{change.original}</span>}
      {(decision === "accepted" || decision === "rejected") && (
        <button
          title="Undo"
          style={{ ...chipBtn("transparent", "#888"), marginLeft: 6, fontSize: 10, textDecoration: "underline" }}
          onClick={() => onDecide(change.id, "pending")}
        >undo</button>
      )}
    </span>
  );
}

/* ── Renders a CV field with optional inline change ── */
function FieldText({ change, decision, onDecide, onEdit, registerNode, fallback, style }) {
  if (change) {
    return (
      <span style={style}>
        <InlineDiff change={change} decision={decision} onDecide={onDecide} onEdit={onEdit} registerNode={registerNode} />
      </span>
    );
  }
  return <span style={style}>{fallback}</span>;
}

/* ── Materials Panel (Cover Letter + Adapted CV with track changes) ── */
function MaterialsPanel({ job, material, cvData, cvFileId, onClose, onRetargetRole, onProceedToApply }) {
  const [tab, setTab] = useState("cv");
  const [coverText, setCoverText] = useState(material.coverLetter || "");
  const [downloading, setDownloading] = useState(null);
  const [showOriginalPdf, setShowOriginalPdf] = useState(false);

  // Target-role retarget
  const initialRole = material.targetRole || job.title;
  const [targetRole, setTargetRole] = useState(initialRole);
  const [retargeting, setRetargeting] = useState(false);

  React.useEffect(() => {
    setTargetRole(material.targetRole || job.title);
    setCoverText(material.coverLetter || "");
  }, [material, job.title]);

  const retarget = async () => {
    const trimmed = targetRole.trim();
    if (!trimmed || trimmed === (material.targetRole || job.title) || retargeting) return;
    setRetargeting(true);
    try {
      await onRetargetRole(trimmed);
      toast.success("CV re-adapted for: " + trimmed);
    } catch (err) {
      toast.error("Re-adapt failed: " + (err.response?.data?.error || err.message));
    } finally {
      setRetargeting(false);
    }
  };

  // Build structured changes from cvChanges
  const buildChanges = (mat) => {
    // Normalise both sides before comparing — the LLM sometimes returns a "change"
    // where original and adapted are byte-identical (or differ only in whitespace),
    // which previously rendered as a fake track-change strikethrough/insert pair.
    const norm = (s) => (s == null ? "" : String(s)).replace(/\s+/g, " ").trim().toLowerCase();
    return (mat.cvChanges || [])
      .map((c, i) => ({
        id: String(i),
        field: c.field || "",
        original: c.original || "",
        adapted: c.adapted || "",
        reason: c.reason || "Adapted for this role",
      }))
      .filter((c) => norm(c.original) !== norm(c.adapted));
  };

  const [changesState, setChangesState] = useState(() => buildChanges(material));
  const changes = changesState;

  const [decisions, setDecisions] = useState(() =>
    Object.fromEntries(changesState.map((c) => [c.id, "pending"]))
  );

  // Reset when material changes (after re-adapt)
  React.useEffect(() => {
    const next = buildChanges(material);
    setChangesState(next);
    setDecisions(Object.fromEntries(next.map((c) => [c.id, "pending"])));
  }, [material]);

  const decide = (id, value) => setDecisions((prev) => ({ ...prev, [id]: value }));
  const editChange = (id, newAdapted) =>
    setChangesState((prev) => prev.map((c) => (c.id === id ? { ...c, adapted: newAdapted } : c)));
  const acceptAll = () => setDecisions(Object.fromEntries(changes.map((c) => [c.id, "accepted"])));
  const rejectAll = () => setDecisions(Object.fromEntries(changes.map((c) => [c.id, "rejected"])));

  const counts = {
    pending:  Object.values(decisions).filter((d) => d === "pending").length,
    accepted: Object.values(decisions).filter((d) => d === "accepted").length,
    rejected: Object.values(decisions).filter((d) => d === "rejected").length,
  };

  // Match a change to a CV field path (e.g. "summary", "experience[0].description", "skills")
  const normaliseField = (raw) => String(raw || "").toLowerCase().replace(/\s+/g, "");
  const findChange = (path) => {
    const target = normaliseField(path);
    return changes.find((c) => normaliseField(c.field) === target);
  };

  // Scroll-to-change: register inline DOM nodes by change id
  const nodeRegistry = React.useRef({});
  const registerNode = (id, node) => {
    nodeRegistry.current[id] = node;
  };
  const scrollToChange = (id) => {
    const node = nodeRegistry.current[id];
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      node.style.transition = "background 0.4s";
      const orig = node.style.background;
      node.style.background = "rgba(255,235,59,0.6)";
      setTimeout(() => { node.style.background = orig; }, 900);
    }
  };

  const reviewPayload = () => ({
    originalCV: cvData,
    adaptedCV: material.adaptedCV,
    changes: changes.map((c, i) => ({ ...c, index: i })),
    decisions,
    jobTitle: job.title,
    company: job.company,
  });

  const coverPayload = () => ({
    coverLetter: coverText,
    cvData,
    jobTitle: job.title,
    company: job.company,
  });

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState(null);

  const downloadCoverLetter = async (format) => {
    setDownloading("cover-" + format);
    try {
      const endpoint = format === "pdf" ? "/api/documents/cover-letter-pdf" : "/api/documents/cover-letter";
      const { data } = await axios.post(`${API}${endpoint}`, coverPayload());
      if (data.isPrintPage) {
        // Fetch the HTML as blob, create object URL for iframe preview
        const apiPath = data.downloadPath.replace(/^\/outputs\//, "/api/outputs/");
        const resp = await axios.get(`${API}${apiPath}`, { responseType: "blob" });
        const blobUrl = URL.createObjectURL(new Blob([resp.data], { type: "text/html" }));
        setPdfPreviewUrl(blobUrl);
        toast.success("PDF preview ready — print to save as PDF");
      } else {
        await triggerDownload(data.downloadPath);
        toast.success("Cover letter saved");
      }
    } catch (err) {
      toast.error("Download failed: " + (err.response?.data?.error || err.message));
    } finally {
      setDownloading(null);
    }
  };

  const [savedOnce, setSavedOnce] = React.useState(false);
  const [phase, setPhase] = React.useState("review"); // "review" | "preview"
  const downloadFinalCV = async (format) => {
    setDownloading("cv-" + format);
    try {
      // Preserve-original path: when the user uploaded a .docx, we edit it
      // in place (fonts, table, bullets — everything she designed). Falls back
      // to the rebuild-from-scratch /review endpoint if the docx adapter
      // can't match any change against the original text, or if the source
      // wasn't a docx (PDF/TXT uploads).
      const isDocxSource = format === "docx"
        && typeof cvData?._fileId === "string"
        && /\.docx?$/i.test(cvData._fileId);

      if (isDocxSource) {
        try {
          const { data } = await axios.post(`${API}/api/documents/adapt-original-cv`, {
            fileId:    cvData._fileId,
            changes:   changes.map((c, i) => ({ ...c, index: i })),
            decisions,
            company:   job.company,
          });
          await triggerDownload(data.downloadPath);
          const warn = (data.unmatched || []).length;
          toast.success(
            `CV saved — ${data.appliedCount} changes applied to your original file` +
            (warn > 0 ? ` (${warn} couldn't be matched and were skipped)` : "")
          );
          setSavedOnce(true);
          return;
        } catch (err) {
          // Soft fallback: rebuild-from-scratch path
          console.warn("[adapt-original-cv] failed, falling back to /review", err?.response?.data || err);
          toast("Couldn't edit your original file — generating a clean rebuild instead", { icon: "ℹ️" });
        }
      }

      const endpoint = format === "pdf" ? "/api/documents/review-pdf" : "/api/documents/review";
      const { data } = await axios.post(`${API}${endpoint}`, reviewPayload());
      if (data.isPrintPage) {
        const apiPath = data.downloadPath.replace(/^\/outputs\//, "/api/outputs/");
        const resp = await axios.get(`${API}${apiPath}`, { responseType: "blob" });
        const blobUrl = URL.createObjectURL(new Blob([resp.data], { type: "text/html" }));
        setPdfPreviewUrl(blobUrl);
        toast.success("PDF preview ready — print to save as PDF");
        setSavedOnce(true);
      } else {
        await triggerDownload(data.downloadPath);
        toast.success(`CV saved — ${data.acceptedCount} changes applied`);
        setSavedOnce(true);
      }
    } catch (err) {
      toast.error("Download failed: " + (err.response?.data?.error || err.message));
    } finally {
      setDownloading(null);
    }
  };

  const adapted = material.adaptedCV || {};

  // Find the change object for a given field
  const changeFor = (field) => changes.find((c) => c.field.toLowerCase().replace(/\s+/g, "_") === field);

  const S = { // shared inline styles for document-like rendering
    doc: { background: "#fff", border: "1px solid var(--border)", borderRadius: 8, padding: "40px 48px", maxWidth: 780, margin: "0 auto", boxShadow: "0 1px 6px rgba(0,0,0,0.06)", color: "#222", lineHeight: 1.7 },
    name: { fontWeight: 700, fontSize: 24, textAlign: "center", marginBottom: 4 },
    contact: { textAlign: "center", fontSize: 14, color: "#666", marginBottom: 24 },
    h2: { fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#888", borderBottom: "1px solid #ddd", paddingBottom: 4, marginTop: 24, marginBottom: 12 },
    p: { fontSize: 15, color: "#333", margin: "0 0 8px", lineHeight: 1.7 },
    expTitle: { fontWeight: 600, fontSize: 16, color: "#222" },
    expCompany: { fontSize: 14, color: "#666", marginBottom: 4 },
    expDur: { fontSize: 13, color: "#999" },
    eduDeg: { fontWeight: 600, fontSize: 15, color: "#222" },
    eduInst: { fontSize: 14, color: "#555" },
    skill: { display: "inline-block", padding: "4px 12px", borderRadius: 100, fontSize: 13, border: "1px solid #ddd", margin: 3, color: "#444" },
    lang: { display: "inline-block", padding: "4px 12px", borderRadius: 6, fontSize: 13, border: "1px solid #ddd", margin: 3, color: "#444", background: "#f8f8f8" },
  };

  return (
    <div>
      {/* Top bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0", marginBottom: 12 }}>
        <button className="btn btn-ghost" onClick={onClose} style={{ fontSize: 14 }}>← Back to results</button>
        <div style={{ fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 16 }}>
          {job.title} — {job.company}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {tab === "cover" ? (
            <>
              <button className="btn btn-primary" onClick={() => downloadCoverLetter("docx")} disabled={!!downloading}>
                {downloading === "cover-docx" ? <><span className="spinner" /> Saving…</> : "Save as Word"}
              </button>
              <button className="btn btn-secondary" onClick={() => downloadCoverLetter("pdf")} disabled={!!downloading}>
                {downloading === "cover-pdf" ? <><span className="spinner" /> Saving…</> : "Save as PDF"}
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => downloadFinalCV("docx")} disabled={!!downloading || counts.pending > 0}>
                {downloading === "cv-docx" ? <><span className="spinner" /> Saving…</> : counts.pending > 0 ? `Review ${counts.pending} changes first` : "Save as Word"}
              </button>
              <button className="btn btn-secondary" onClick={() => downloadFinalCV("pdf")} disabled={!!downloading || counts.pending > 0}>
                {downloading === "cv-pdf" ? <><span className="spinner" /> Saving…</> : "Save as PDF"}
              </button>
              {savedOnce && (
                <button
                  className="btn btn-primary"
                  style={{ background: "#1e7e34", marginLeft: 4 }}
                  onClick={() => setPhase("preview")}
                >
                  Preview & apply →
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 0, borderBottom: "2px solid var(--border)", marginBottom: 20 }}>
        <button onClick={() => setTab("cover")} style={{
          padding: "10px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", background: "none", border: "none",
          borderBottom: tab === "cover" ? "2px solid var(--accent)" : "2px solid transparent",
          color: tab === "cover" ? "var(--accent)" : "var(--text-muted)", marginBottom: -2,
        }}>Cover letter</button>
        <button onClick={() => setTab("cv")} style={{
          padding: "10px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", background: "none", border: "none",
          borderBottom: tab === "cv" ? "2px solid var(--accent)" : "2px solid transparent",
          color: tab === "cv" ? "var(--accent)" : "var(--text-muted)", marginBottom: -2,
        }}>
          Adapted CV {changes.length > 0 && <span style={{ marginLeft: 6, padding: "2px 8px", borderRadius: 100, fontSize: 11, background: "rgba(79,109,245,0.1)", color: "var(--accent)" }}>{changes.length} changes</span>}
        </button>
      </div>

      {/* ── Cover Letter ── */}
      {tab === "cover" && (
        <div style={S.doc}>
          <div contentEditable suppressContentEditableWarning
            style={{ fontSize: 15, lineHeight: 1.8, color: "#222", outline: "none", minHeight: 400, whiteSpace: "pre-wrap" }}
            onBlur={(e) => setCoverText(e.currentTarget.innerText)}
            dangerouslySetInnerHTML={{ __html: coverText.replace(/\n/g, "<br/>") }}
          />
          <div style={{ marginTop: 16, fontSize: 12, color: "#aaa" }}>Click anywhere above to edit. Your changes are preserved when you save.</div>
        </div>
      )}

      {/* ── CV tab: inline track-changes inside a Word-like document ── */}
      {tab === "cv" && phase === "review" && (
        <div>
          {/* Target-role retarget bar */}
          <div style={{
            display: "flex", alignItems: "center", gap: 12, padding: "10px 14px",
            background: "var(--bg-elevated)", border: "1px solid var(--border)",
            borderRadius: 8, marginBottom: 14, flexWrap: "wrap",
          }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>Adapt CV for:</div>
            <input
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") retarget(); }}
              disabled={retargeting}
              style={{
                flex: 1, minWidth: 200, padding: "6px 10px", fontSize: 14, fontWeight: 600,
                border: "1px solid var(--border)", borderRadius: 6, background: "#fff", color: "#222",
              }}
            />
            <button
              className="btn btn-primary"
              style={{ fontSize: 12, padding: "6px 14px" }}
              onClick={retarget}
              disabled={retargeting || !targetRole.trim() || targetRole.trim() === (material.targetRole || job.title)}
            >
              {retargeting ? <><span className="spinner" /> Re-adapting…</> : "Re-adapt"}
            </button>
            <div style={{ fontSize: 11, color: "var(--text-muted)", borderLeft: "1px solid var(--border)", paddingLeft: 12 }}>
              {changes.length} change{changes.length !== 1 ? "s" : ""} —
              <span style={{ color: "#e67e22", fontWeight: 600 }}> {counts.pending} pending</span>,
              <span style={{ color: "#27ae60", fontWeight: 600 }}> {counts.accepted} accepted</span>,
              <span style={{ color: "#c0392b", fontWeight: 600 }}> {counts.rejected} rejected</span>
            </div>
            {counts.pending > 0 && (
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={acceptAll} style={{ fontSize: 11, padding: "4px 10px", border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(39,174,96,0.15)", color: "#1e7e34", fontWeight: 600 }}>Accept all</button>
                <button onClick={rejectAll} style={{ fontSize: 11, padding: "4px 10px", border: "none", borderRadius: 4, cursor: "pointer", background: "rgba(192,57,43,0.12)", color: "#c0392b", fontWeight: 600 }}>Reject all</button>
              </div>
            )}
          </div>

          {/* Completion banner — visible when every change has a decision */}
          {changes.length > 0 && counts.pending === 0 && (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
              padding: "12px 16px", marginBottom: 14, flexWrap: "wrap",
              background: "linear-gradient(135deg, rgba(39,174,96,0.12), rgba(79,109,245,0.10))",
              border: "1px solid rgba(39,174,96,0.4)",
              borderRadius: 8,
            }}>
              <div>
                <div style={{ fontWeight: 700, color: "#1e7e34", fontSize: 14 }}>
                  ✓ All changes reviewed
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  {counts.accepted} accepted, {counts.rejected} rejected.
                  {savedOnce ? " CV saved — continue when you're ready." : " Save your adapted CV, then continue to apply."}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="btn btn-primary"
                  style={{ fontSize: 13, padding: "8px 18px", fontWeight: 600 }}
                  onClick={() => downloadFinalCV("docx")}
                  disabled={!!downloading}
                >
                  {downloading === "cv-docx" ? <><span className="spinner" /> Saving…</> : "💾 Save adapted CV (Word)"}
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ fontSize: 13, padding: "8px 16px" }}
                  onClick={() => downloadFinalCV("pdf")}
                  disabled={!!downloading}
                >
                  {downloading === "cv-pdf" ? <><span className="spinner" /> Saving…</> : "Save as PDF"}
                </button>
                <button
                  className="btn btn-primary"
                  style={{
                    fontSize: 13, padding: "8px 18px", fontWeight: 700,
                    background: savedOnce ? "#1e7e34" : undefined,
                    boxShadow: savedOnce ? "0 0 0 3px rgba(39,174,96,0.25)" : undefined,
                  }}
                  onClick={() => setPhase("preview")}
                >
                  Preview & apply →
                </button>
              </div>
            </div>
          )}

          {/* PDF with floating pins for inline accept/reject */}
          <PinnedCvView
            cvData={cvData}
            cvFileId={cvFileId}
            changes={changes}
            decisions={decisions}
            onDecide={decide}
            onEdit={editChange}
          />

          <div style={{ display: "none" }}>
            {/* legacy hidden block kept to satisfy old JSX nesting */}

            {/* Old structured renderer kept hidden until needed for download preview */}
            <div style={{ display: "none" }}>
              {/* Header */}
              <div style={S.name}>
                <FieldText
                  change={findChange("name")}
                  decision={findChange("name") ? decisions[findChange("name").id] : null}
                  onDecide={decide} onEdit={editChange} registerNode={registerNode}
                  fallback={cvData.name || "Candidate"}
                />
              </div>
              {(cvData.headline || findChange("headline")) && (
                <div style={{ textAlign: "center", fontSize: 14, color: "#444", fontWeight: 500, marginBottom: 8, marginTop: -2 }}>
                  <FieldText
                    change={findChange("headline")}
                    decision={findChange("headline") ? decisions[findChange("headline").id] : null}
                    onDecide={decide} onEdit={editChange} registerNode={registerNode}
                    fallback={cvData.headline}
                  />
                </div>
              )}
              <div style={S.contact}>
                {[cvData.email, cvData.phone, cvData.location].filter(Boolean).join("  ·  ")}
              </div>
              {(cvData.links || []).length > 0 && (
                <div style={{ textAlign: "center", fontSize: 13, color: "#666", marginBottom: 18, marginTop: -10 }}>
                  {cvData.links.map((link, i) => (
                    <span key={i}>
                      {i > 0 && <span style={{ margin: "0 6px", color: "#bbb" }}>·</span>}
                      <a href={link} target="_blank" rel="noreferrer" style={{ color: "#4f6df5", textDecoration: "none" }}>
                        {link.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    </span>
                  ))}
                </div>
              )}

              {/* Summary */}
              {(cvData.summary || findChange("summary")) && (
                <>
                  <div style={S.h2}>Summary</div>
                  <p style={S.p}>
                    <FieldText
                      change={findChange("summary")}
                      decision={findChange("summary") ? decisions[findChange("summary").id] : null}
                      onDecide={decide}
                      onEdit={editChange}
                      registerNode={registerNode}
                      fallback={cvData.summary}
                    />
                  </p>
                </>
              )}

              {/* Experience */}
              {(cvData.experience || []).length > 0 && (
                <>
                  <div style={S.h2}>Experience</div>
                  {cvData.experience.map((exp, i) => {
                    const titleChange = findChange(`experience[${i}].title`);
                    const companyChange = findChange(`experience[${i}].company`);
                    const descChange = findChange(`experience[${i}].description`);
                    return (
                      <div key={i} style={{ marginBottom: 18 }}>
                        <div style={S.expTitle}>
                          <FieldText
                            change={titleChange}
                            decision={titleChange ? decisions[titleChange.id] : null}
                            onDecide={decide} onEdit={editChange} registerNode={registerNode}
                            fallback={exp.title}
                          />
                        </div>
                        <div style={S.expCompany}>
                          <FieldText
                            change={companyChange}
                            decision={companyChange ? decisions[companyChange.id] : null}
                            onDecide={decide} onEdit={editChange} registerNode={registerNode}
                            fallback={exp.company}
                          />
                          {exp.duration && <span style={{ marginLeft: 8 }}>· <span style={S.expDur}>{exp.duration}</span></span>}
                        </div>
                        {(exp.description || descChange) && (() => {
                          const showBullets = isBulleted(exp.description) || (descChange && (isBulleted(descChange.original) || isBulleted(descChange.adapted)));
                          if (descChange && showBullets) {
                            return (
                              <div style={{ marginTop: 6 }}>
                                <BulletDiffBlock
                                  change={descChange}
                                  decision={decisions[descChange.id]}
                                  onDecide={decide} onEdit={editChange} registerNode={registerNode}
                                />
                              </div>
                            );
                          }
                          if (showBullets) {
                            return (
                              <ul style={{ paddingLeft: 22, margin: "6px 0" }}>
                                {splitBullets(exp.description).map((b, j) => (
                                  <li key={j} style={{ fontSize: 15, color: "#333", lineHeight: 1.6, marginBottom: 4 }}>{b}</li>
                                ))}
                              </ul>
                            );
                          }
                          return (
                            <p style={{ ...S.p, marginTop: 6 }}>
                              <FieldText
                                change={descChange}
                                decision={descChange ? decisions[descChange.id] : null}
                                onDecide={decide} onEdit={editChange} registerNode={registerNode}
                                fallback={exp.description}
                              />
                            </p>
                          );
                        })()}
                      </div>
                    );
                  })}
                </>
              )}

              {/* Education */}
              {(cvData.education || []).length > 0 && (
                <>
                  <div style={S.h2}>Education</div>
                  {cvData.education.map((edu, i) => {
                    const degChange = findChange(`education[${i}].degree`);
                    const instChange = findChange(`education[${i}].institution`);
                    return (
                      <div key={i} style={{ marginBottom: 12 }}>
                        <div style={S.eduDeg}>
                          <FieldText
                            change={degChange}
                            decision={degChange ? decisions[degChange.id] : null}
                            onDecide={decide} onEdit={editChange} registerNode={registerNode}
                            fallback={edu.degree}
                          />
                        </div>
                        <div style={S.eduInst}>
                          <FieldText
                            change={instChange}
                            decision={instChange ? decisions[instChange.id] : null}
                            onDecide={decide} onEdit={editChange} registerNode={registerNode}
                            fallback={edu.institution}
                          />
                          {edu.year && <span style={{ marginLeft: 8, color: "#999" }}>· {edu.year}</span>}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {/* Skills — special handling: change applies to whole list */}
              {(cvData.skills || []).length > 0 && (
                <>
                  <div style={S.h2}>Skills</div>
                  {(() => {
                    const skillChange = findChange("skills");
                    if (skillChange) {
                      const dec = decisions[skillChange.id];
                      const adaptedSkills = material.adaptedCV?.skills || cvData.skills;
                      return (
                        <div ref={(node) => registerNode(skillChange.id, node)} style={{ position: "relative" }}>
                          {dec === "pending" && (
                            <>
                              <div style={{ marginBottom: 6, fontSize: 11, color: "#888", fontStyle: "italic" }}>
                                {skillChange.reason} —
                                <button onClick={() => decide(skillChange.id, "accepted")} style={{ marginLeft: 6, padding: "1px 8px", fontSize: 11, border: "none", borderRadius: 3, background: "rgba(39,174,96,0.18)", color: "#1e7e34", cursor: "pointer", fontWeight: 600 }}>✓ Accept new order</button>
                                <button onClick={() => decide(skillChange.id, "rejected")} style={{ marginLeft: 4, padding: "1px 8px", fontSize: 11, border: "none", borderRadius: 3, background: "rgba(192,57,43,0.15)", color: "#c0392b", cursor: "pointer", fontWeight: 600 }}>✕ Reject</button>
                              </div>
                              <div style={{ marginBottom: 4, fontSize: 11, color: "#c0392b" }}>Original order:</div>
                              <div style={{ marginBottom: 8, opacity: 0.6 }}>
                                {cvData.skills.map((s, i) => <span key={i} style={{ ...S.skill, textDecoration: "line-through" }}>{s}</span>)}
                              </div>
                              <div style={{ marginBottom: 4, fontSize: 11, color: "#1e7e34" }}>New order:</div>
                              <div>
                                {adaptedSkills.map((s, i) => <span key={i} style={{ ...S.skill, background: "rgba(39,174,96,0.1)", borderColor: "#27ae60", color: "#1e7e34" }}>{s}</span>)}
                              </div>
                            </>
                          )}
                          {dec === "accepted" && (
                            <div>{adaptedSkills.map((s, i) => <span key={i} style={S.skill}>{s}</span>)}
                              <button onClick={() => decide(skillChange.id, "pending")} style={{ marginLeft: 8, fontSize: 10, background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer" }}>undo</button>
                            </div>
                          )}
                          {dec === "rejected" && (
                            <div>{cvData.skills.map((s, i) => <span key={i} style={S.skill}>{s}</span>)}
                              <button onClick={() => decide(skillChange.id, "pending")} style={{ marginLeft: 8, fontSize: 10, background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer" }}>undo</button>
                            </div>
                          )}
                        </div>
                      );
                    }
                    return <div>{cvData.skills.map((s, i) => <span key={i} style={S.skill}>{s}</span>)}</div>;
                  })()}
                </>
              )}

              {/* Projects */}
              {(cvData.projects || []).length > 0 && (
                <>
                  <div style={S.h2}>Projects</div>
                  {cvData.projects.map((proj, i) => (
                    <div key={i} style={{ marginBottom: 12 }}>
                      <div style={S.expTitle}>{proj.name}</div>
                      {proj.description && (
                        isBulleted(proj.description) ? (
                          <ul style={{ paddingLeft: 22, margin: "4px 0" }}>
                            {splitBullets(proj.description).map((b, j) => (
                              <li key={j} style={{ fontSize: 15, color: "#333", lineHeight: 1.6, marginBottom: 4 }}>{b}</li>
                            ))}
                          </ul>
                        ) : (
                          <p style={{ ...S.p, marginTop: 4 }}>{proj.description}</p>
                        )
                      )}
                      {(proj.technologies || []).length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          {proj.technologies.map((t, k) => <span key={k} style={S.skill}>{t}</span>)}
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}

              {/* Awards */}
              {(cvData.awards || []).length > 0 && (
                <>
                  <div style={S.h2}>Awards</div>
                  <ul style={{ paddingLeft: 20, ...S.p }}>
                    {cvData.awards.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </>
              )}

              {/* Publications */}
              {(cvData.publications || []).length > 0 && (
                <>
                  <div style={S.h2}>Publications</div>
                  <ul style={{ paddingLeft: 20, ...S.p }}>
                    {cvData.publications.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </>
              )}

              {/* Languages */}
              {(cvData.languages || []).length > 0 && (
                <>
                  <div style={S.h2}>Languages</div>
                  <div>{cvData.languages.map((l, i) => <span key={i} style={S.lang}>{l}</span>)}</div>
                </>
              )}

              {/* Certifications */}
              {(cvData.certifications || []).length > 0 && (
                <>
                  <div style={S.h2}>Certifications</div>
                  <ul style={{ paddingLeft: 20, ...S.p }}>{cvData.certifications.map((c, i) => <li key={i}>{c}</li>)}</ul>
                </>
              )}

              {/* Extra / custom sections — anything the AI didn't fit into a standard field */}
              {(cvData.extraSections || []).length > 0 && cvData.extraSections.map((sec, i) => (
                <React.Fragment key={i}>
                  <div style={S.h2}>{sec.heading || "Additional"}</div>
                  {isBulleted(sec.content) ? (
                    <ul style={{ paddingLeft: 22, margin: "4px 0" }}>
                      {splitBullets(sec.content).map((b, j) => (
                        <li key={j} style={{ fontSize: 15, color: "#333", lineHeight: 1.6, marginBottom: 4 }}>{b}</li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ ...S.p, whiteSpace: "pre-wrap" }}>{sec.content}</p>
                  )}
                </React.Fragment>
              ))}

              {/* Unmatched changes (paths the renderer didn't recognize) — show as appendix */}
              {(() => {
                const recognised = new Set();
                const knownFields = new Set(["summary", "skills"]);
                (cvData.experience || []).forEach((_, i) => {
                  knownFields.add(`experience[${i}].title`);
                  knownFields.add(`experience[${i}].company`);
                  knownFields.add(`experience[${i}].description`);
                });
                (cvData.education || []).forEach((_, i) => {
                  knownFields.add(`education[${i}].degree`);
                  knownFields.add(`education[${i}].institution`);
                });
                const known = new Set([...knownFields].map(normaliseField));
                const unmatched = changes.filter((c) => !known.has(normaliseField(c.field)));
                if (unmatched.length === 0) return null;
                return (
                  <>
                    <div style={S.h2}>Additional suggestions</div>
                    {unmatched.map((c) => (
                      <p key={c.id} style={S.p}>
                        <FieldText
                          change={c}
                          decision={decisions[c.id]}
                          onDecide={decide} onEdit={editChange} registerNode={registerNode}
                          fallback={c.original}
                        />
                      </p>
                    ))}
                  </>
                );
              })()}
            </div>

          </div>
        </div>
      )}

      {/* ── CV tab: PREVIEW & APPLY phase ── */}
      {tab === "cv" && phase === "preview" && (
        <div>
          {/* Preview header bar */}
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "10px 14px", background: "var(--bg-elevated)",
            border: "1px solid var(--border)", borderRadius: 8, marginBottom: 14,
            flexWrap: "wrap", gap: 12,
          }}>
            <button
              onClick={() => setPhase("review")}
              style={{ fontSize: 12, padding: "4px 10px", border: "1px solid var(--border)", borderRadius: 4, cursor: "pointer", background: "transparent", color: "var(--text-muted)" }}
            >
              ← Back to changes
            </button>
            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text-primary)" }}>
              Final preview — this is what gets sent
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 12 }}
                onClick={() => downloadFinalCV("docx")}
                disabled={!!downloading}
              >
                {downloading === "cv-docx" ? <><span className="spinner" /> Saving…</> : "💾 Download Word"}
              </button>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 12 }}
                onClick={() => downloadFinalCV("pdf")}
                disabled={!!downloading}
              >
                {downloading === "cv-pdf" ? <><span className="spinner" /> Saving…</> : "Download PDF"}
              </button>
              {onProceedToApply && (
                <button
                  className="btn btn-primary"
                  style={{ fontSize: 13, padding: "8px 18px", fontWeight: 700, background: "#1e7e34" }}
                  onClick={onProceedToApply}
                >
                  Apply to {job.company} →
                </button>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
            {/* Final CV preview */}
            <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: 8, boxShadow: "0 1px 6px rgba(0,0,0,0.06)", maxHeight: "82vh", overflowY: "auto" }}>
              <div style={{ padding: "8px 12px", background: "#f8f8f8", borderBottom: "1px solid #eee", fontSize: 11, color: "#666" }}>
                Adapted CV (final — accepted changes applied)
              </div>
              <FinalCVPreview
                cv={buildMergedCV(cvData, changes, decisions, material.skillsReordered)}
              />
            </div>

            {/* Cover letter — editable */}
            <div style={{ background: "#fff", border: "1px solid var(--border)", borderRadius: 8, boxShadow: "0 1px 6px rgba(0,0,0,0.06)", maxHeight: "82vh", overflowY: "auto" }}>
              <div style={{ padding: "8px 12px", background: "#f8f8f8", borderBottom: "1px solid #eee", fontSize: 11, color: "#666", display: "flex", justifyContent: "space-between" }}>
                <span>Cover letter (editable — click anywhere to revise)</span>
                <button
                  onClick={() => downloadCoverLetter("docx")}
                  disabled={!!downloading}
                  style={{ fontSize: 11, background: "none", border: "none", color: "var(--accent)", cursor: "pointer", textDecoration: "underline" }}
                >
                  {downloading === "cover-docx" ? "Saving…" : "Download Word"}
                </button>
              </div>
              <div
                contentEditable
                suppressContentEditableWarning
                style={{
                  padding: "32px 44px", fontSize: 14, lineHeight: 1.75, color: "#222",
                  outline: "none", minHeight: 500, whiteSpace: "pre-wrap",
                  fontFamily: "'Calibri', 'Segoe UI', Arial, sans-serif",
                }}
                onBlur={(e) => setCoverText(e.currentTarget.innerText)}
                dangerouslySetInnerHTML={{ __html: coverText.replace(/\n/g, "<br/>") }}
              />
            </div>
          </div>

          {/* Bottom apply CTA */}
          {onProceedToApply && (
            <div style={{
              marginTop: 18, padding: "16px 20px",
              background: "linear-gradient(135deg, rgba(39,174,96,0.10), rgba(79,109,245,0.08))",
              border: "1px solid rgba(39,174,96,0.4)", borderRadius: 8,
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
            }}>
              <div>
                <div style={{ fontWeight: 700, color: "#1e7e34", fontSize: 14 }}>Ready to apply</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  Your adapted CV and cover letter are ready. Download what you need, then continue to send the application.
                </div>
              </div>
              <button
                className="btn btn-primary"
                style={{ fontSize: 14, padding: "10px 22px", fontWeight: 700, background: "#1e7e34" }}
                onClick={onProceedToApply}
              >
                Apply to {job.company} →
              </button>
            </div>
          )}
        </div>
      )}

      {/* PDF Preview overlay */}
      {pdfPreviewUrl && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.7)", zIndex: 1000,
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        }}
        onClick={(e) => { if (e.target === e.currentTarget) { setPdfPreviewUrl(null); URL.revokeObjectURL(pdfPreviewUrl); } }}>
          <div style={{ background: "var(--bg-card)", borderRadius: 10, overflow: "hidden", width: "90%", maxWidth: 800, height: "85vh", display: "flex", flexDirection: "column", border: "1px solid var(--border)" }}>
            <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--bg-elevated)" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Save as PDF</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>In the print dialog: select "Save as PDF" and uncheck "Headers and footers"</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button className="btn btn-primary" style={{ fontSize: 12, padding: "4px 14px" }} onClick={() => { const f = document.getElementById("pdf-preview-frame"); if (f) f.contentWindow.print(); }}>Print / Save as PDF</button>
                <button className="close-btn" style={{ fontSize: 18 }} onClick={() => { setPdfPreviewUrl(null); URL.revokeObjectURL(pdfPreviewUrl); }}>✕</button>
              </div>
            </div>
            <iframe id="pdf-preview-frame" src={pdfPreviewUrl} title="PDF Preview" style={{ flex: 1, border: "none", background: "#fff" }} />
          </div>
        </div>
      )}
    </div>
  );
}

export default function JobResults({ cvData, cvFileId, parsePromise, preferences, applications = {}, seenJobIds = [], onCommitSeen, onJobsSelected, onBack }) {
  const [jobs,setJobs]=useState([]);
  const [loading,setLoading]=useState(true);
  const [loadingMsg,setLoadingMsg]=useState("Searching…");
  const [activeId,setActiveId]=useState(null);
  const [selected,setSelected]=useState([]);
  const [showPortalHealth,setShowPortalHealth]=useState(false);
  // Snapshot of the "seen" set at the moment this Results screen mounted.
  // We compare against this so a job doesn't lose its NEW badge mid-view.
  const [seenSnapshot] = useState(() => new Set(seenJobIds));
  const [materials,setMaterials]=useState({});
  const [generatingId,setGeneratingId]=useState(null);
  const [filter,setFilter]=useState("all");
  const [viewingMaterialsFor,setViewingMaterialsFor]=useState(null); // job id

  useEffect(()=>{fetchJobs();},[]);

  const fetchJobs=async()=>{
    setLoading(true);setActiveId(null);setViewingMaterialsFor(null);
    try{
      // If background CV parse is still in flight, wait for it — ranking needs structured skills/experience
      let resolvedCvData = cvData;
      if (parsePromise && cvData?._parsing) {
        setLoadingMsg("Finishing CV analysis…");
        const aiParsed = await parsePromise;
        if (aiParsed) resolvedCvData = { ...aiParsed, _fileId: cvData._fileId, _rawText: aiParsed._rawText || cvData._rawText };
      }
      setLoadingMsg("Searching jobs…");
      const location=Array.isArray(preferences.locations)?preferences.locations.join(", "):preferences.location||"";
      const{data}=await axios.post(`${API}/api/jobs/search`,{
        jobTitles:preferences.jobTitles,location,cvData:resolvedCvData,
        portals:preferences.portals,swissPortals:preferences.swissPortals,
      });
      const withIds=(data.jobs||[]).map((j,i)=>({...j,id:j.id||`job_${i}`}));
      setJobs(withIds);
      if(withIds.length)setActiveId(withIds[0].id);
      // Mark everything we just rendered as seen — but only after we've
      // captured the current-view seenSnapshot above, so NEW badges stick
      // until the next reload/search.
      if (onCommitSeen && withIds.length) onCommitSeen(withIds.map((j) => j.id));
    }catch(err){toast.error("Job search failed: "+(err.response?.data?.error||err.message));}
    finally{setLoading(false);}
  };

  const toggleJob=id=>setSelected(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);
  const activate=id=>{setActiveId(id);setViewingMaterialsFor(null);};

  const prepareApplication=async(job)=>{
    // If materials already exist, just show them
    if(materials[job.id]){
      setActiveId(job.id);
      setViewingMaterialsFor(job.id);
      return;
    }
    // Generate materials
    setGeneratingId(job.id);
    try{
      const{data}=await axios.post(`${API}/api/jobs/generate-materials`,{cvData,job});
      setMaterials(p=>({...p,[job.id]:{...data,targetRole:job.title}}));
      if(!selected.includes(job.id))setSelected(p=>[...p,job.id]);
      setActiveId(job.id);
      setViewingMaterialsFor(job.id);
      toast.success("Application materials ready!");
    }catch(err){toast.error("Preparation failed: "+(err.response?.data?.error||err.message));}
    finally{setGeneratingId(null);}
  };

  const retargetRole=async(job,newRole)=>{
    const{data}=await axios.post(`${API}/api/jobs/generate-materials`,{
      cvData,
      job:{...job,title:newRole},
    });
    setMaterials(p=>({...p,[job.id]:{...data,targetRole:newRole}}));
  };

  const submittedCount = jobs.filter(j => applications[j.id]?.status === "submitted").length;

  const filtered=()=>{
    if(filter==="high")return jobs.filter(j=>(j.fitScore||0)>=80);
    if(filter==="recent")return jobs.filter(j=>j.postedAt&&(Date.now()-new Date(j.postedAt))/864e5<=7);
    if(filter==="new")return jobs.filter(j=>!seenSnapshot.has(j.id));
    if(filter==="sel")return jobs.filter(j=>selected.includes(j.id));
    if(filter==="applied")return jobs.filter(j=>applications[j.id]?.status==="submitted");
    return jobs;
  };

  const newCount = jobs.filter((j) => !seenSnapshot.has(j.id)).length;

  const activeJob=jobs.find(j=>j.id===activeId);

  // If materials panel is open, show it full-page instead of results
  if (viewingMaterialsFor && materials[viewingMaterialsFor] && activeJob) {
    return (
      <div>
        <MaterialsPanel
          job={activeJob}
          material={materials[viewingMaterialsFor]}
          cvData={cvData}
          cvFileId={cvFileId}
          onClose={() => setViewingMaterialsFor(null)}
          onRetargetRole={(newRole) => retargetRole(activeJob, newRole)}
          onProceedToApply={() => {
            const sel = jobs.filter((j) => selected.includes(j.id) || j.id === activeJob.id);
            if (!selected.includes(activeJob.id)) setSelected((p) => [...p, activeJob.id]);
            onJobsSelected(sel, materials);
          }}
        />
      </div>
    );
  }

  return(
    <div>
      <div className="results-toolbar">
        <div>
          <div className="results-toolbar__title">Job matches {!loading&&<span className="results-toolbar__count">{jobs.length}</span>}</div>
          {!loading&&jobs.length>0&&<div className="results-toolbar__sub">{[...new Set(jobs.map(j=>j.source).filter(Boolean))].join(", ")||"Multiple portals"} · {(Array.isArray(preferences.locations)&&preferences.locations.length>0)?preferences.locations.join(", "):(preferences.location||"All locations")}</div>}
        </div>
        <div className="results-toolbar__filters">
          {[
            ["all","All"],
            ["high","Best fit"],
            ["recent","Last 7 days"],
            ...(newCount>0?[["new",`✨ NEW (${newCount})`]]:[]),
            ["sel",`Selected${selected.length?` (${selected.length})`:""}`],
            ...(submittedCount>0?[["applied",`Applied (${submittedCount})`]]:[]),
          ].map(([v,l])=>(
            <button key={v} className={`btn btn-sm${filter===v?" btn-sm--active":""}${v==="applied"?" btn-sm--applied":""}`} onClick={()=>setFilter(v)}>{l}</button>
          ))}
          <button className="btn btn-sm" onClick={()=>setShowPortalHealth(v=>!v)} title="Show per-portal live status — success rate, latency, last error">
            {showPortalHealth ? "✕ Health" : "📊 Health"}
          </button>
          <button className="btn btn-sm" onClick={fetchJobs} disabled={loading}>{loading?<span className="spinner"/>:"↻"}</button>
        </div>
      </div>

      {showPortalHealth && <PortalHealthPanel onClose={()=>setShowPortalHealth(false)} />}

      {loading?(
        <div className="results-loading"><span className="spinner" style={{width:28,height:28}}/><p>{loadingMsg}</p></div>
      ):jobs.length===0?(
        <div className="results-empty"><p>No jobs found. Try different keywords or locations.</p><button className="btn btn-secondary" onClick={onBack}>← Adjust preferences</button></div>
      ):(
        <div className="results-layout">
          <div className="results-list">
            {filtered().length===0
              ?<div className="results-empty-filter">No jobs match this filter.</div>
              :filtered().map(job=>(
                <JobRow key={job.id} job={job} isActive={activeId===job.id} isSelected={selected.includes(job.id)}
                  isNew={!seenSnapshot.has(job.id)}
                  onActivate={activate} onToggle={toggleJob} onPrepare={prepareApplication}
                  hasMaterials={!!materials[job.id]} isGenerating={generatingId===job.id}
                  application={applications[job.id]}/>
              ))}
            <div className="results-nav">
              <button className="btn btn-ghost" onClick={onBack}>← Back</button>
              {selected.length>0&&<button className="btn btn-primary" onClick={()=>onJobsSelected(jobs.filter(j=>selected.includes(j.id)),materials)}>Review CV & apply ({selected.length}) →</button>}
            </div>
          </div>
          {!viewingMaterialsFor && (
            <div className="results-detail">
              {activeJob
                ? <JobDetail job={activeJob} isSelected={selected.includes(activeJob.id)} hasMaterials={!!materials[activeJob.id]}
                    isGenerating={generatingId===activeJob.id} onToggle={toggleJob} onPrepare={prepareApplication} onClose={()=>setActiveId(null)}
                    application={applications[activeJob.id]}
                    onViewMaterials={(j)=>{ setActiveId(j.id); setViewingMaterialsFor(j.id); }}/>
                : <div className="detail-empty"><div className="detail-empty__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M9 12h6M9 16h6M7 4h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2z"/></svg></div><p>Click a job to read the full offer</p></div>}
            </div>
          )}
        </div>
      )}


      <style>{`
        .results-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:12px 16px;margin-bottom:14px}
        .results-toolbar__title{font-family:Syne,sans-serif;font-weight:700;font-size:15px;display:flex;align-items:center;gap:8px;color:var(--text-primary)}
        .results-toolbar__count{background:var(--bg-elevated);border:1px solid var(--border);border-radius:100px;padding:1px 8px;font-size:12px;font-weight:500;color:var(--text-secondary)}
        .results-toolbar__sub{font-size:12px;color:var(--text-muted);margin-top:2px}
        .results-toolbar__filters{display:flex;gap:6px;flex-wrap:wrap}
        .results-layout{display:grid;grid-template-columns:minmax(0,1fr) 370px;gap:12px;align-items:start}
        .results-list{display:flex;flex-direction:column;gap:8px}
        .results-loading,.results-empty{text-align:center;padding:60px 20px;color:var(--text-secondary);display:flex;flex-direction:column;align-items:center;gap:12px}
        .results-empty-filter{text-align:center;padding:28px;color:var(--text-muted);font-size:13px;background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius)}
        .results-nav{display:flex;gap:10px;align-items:center;margin-top:4px}
        .results-detail{position:sticky;top:0}
        .job-row{background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;cursor:pointer;transition:border-color .15s}
        .job-row:hover{border-color:var(--text-muted)}
        .job-row--active{border-color:var(--accent)!important}
        .job-row--selected{border-color:var(--success)!important}
        .job-row__main{display:flex;align-items:flex-start;gap:10px;padding:12px 14px}
        .job-row__info{flex:1;min-width:0}
        .job-row__title{font-size:13px;font-weight:500;color:var(--text-primary);margin-bottom:3px}
        .job-row__meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--text-secondary)}
        .job-row__skills{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
        .job-row__footer{padding:8px 14px;border-top:1px solid var(--border);background:var(--bg-elevated);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .job-row__reason{font-size:11px;color:var(--text-muted);flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .job-row__actions{display:flex;gap:5px;flex-shrink:0}
        .score-badge{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0}
        .score-high{background:rgba(16,185,129,.12);color:var(--success);border:1px solid var(--success)}
        .score-mid{background:rgba(245,158,11,.12);color:var(--warning);border:1px solid var(--warning)}
        .score-low{background:rgba(239,68,68,.12);color:var(--danger);border:1px solid var(--danger)}
        .fit-bar{height:2px;background:var(--border)}
        .fit-bar__fill{height:100%;transition:width .5s}
        .meta-sep{color:var(--border);opacity:.7}
        .portal-chip{padding:1px 6px;border-radius:100px;font-size:10px;border:1px solid var(--border);color:var(--text-muted);background:var(--bg-elevated)}
        .salary-chip{padding:1px 7px;border-radius:100px;font-size:10px;font-weight:500;background:rgba(245,158,11,.1);border:1px solid var(--warning);color:var(--warning)}
        .date-chip{padding:1px 7px;border-radius:100px;font-size:10px;font-weight:500;border:1px solid}
        .date-fresh{background:rgba(16,185,129,.1);border-color:var(--success);color:var(--success)}
        .date-recent,.date-week{background:rgba(99,102,241,.1);border-color:var(--accent);color:var(--accent-bright)}
        .date-old{background:var(--bg-elevated);border-color:var(--border);color:var(--text-muted)}
        .skill-chip{display:inline-flex;padding:2px 8px;border-radius:100px;font-size:10px;border:1px solid}
        .skill-chip--match{background:rgba(16,185,129,.1);border-color:var(--success);color:var(--success)}
        .skill-chip--miss{background:rgba(239,68,68,.08);border-color:var(--danger);color:var(--danger)}
        .skill-group{display:flex;flex-direction:column;gap:5px}
        .skill-group__label{font-size:11px;font-weight:500}
        .skill-group__label--ok{color:var(--success)}
        .skill-group__label--miss{color:var(--danger)}
        .skill-group__chips{display:flex;flex-wrap:wrap;gap:4px}
        .chip{display:inline-flex;padding:3px 10px;border-radius:100px;font-size:11px;font-weight:500;border:1px solid}
        .chip--success{background:rgba(16,185,129,.1);border-color:var(--success);color:var(--success)}
        .detail-panel{background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden}
        .materials-panel{background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);overflow:visible}
        .materials-body{padding:20px;display:flex;flex-direction:column;gap:16px}
        .detail-panel__header{padding:14px 16px;border-bottom:1px solid var(--border)}
        .detail-panel__header-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px}
        .detail-panel__title{font-family:Syne,sans-serif;font-weight:700;font-size:15px;margin-bottom:3px;color:var(--text-primary)}
        .detail-panel__meta{font-size:12px;color:var(--text-secondary);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        .detail-panel__chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px}
        .detail-panel__source-note{font-size:11px;color:var(--text-muted);padding:6px 9px;background:var(--bg-elevated);border-radius:6px;border:1px solid var(--border);line-height:1.5}
        .source-link{color:var(--accent-bright);text-decoration:none}
        .source-link:hover{text-decoration:underline}
        .detail-panel__body{padding:14px 16px;max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:14px}
        .detail-panel__footer{padding:12px 16px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:var(--bg-elevated)}
        .detail-section__title{font-size:10px;font-weight:500;letter-spacing:.07em;text-transform:uppercase;color:var(--text-muted);margin-bottom:7px;padding-bottom:4px;border-bottom:1px solid var(--border)}
        .detail-section__text{font-size:12px;color:var(--text-secondary);line-height:1.65}
        .detail-list{list-style:none;display:flex;flex-direction:column;gap:5px}
        .detail-list li{font-size:12px;color:var(--text-secondary);line-height:1.5;display:flex;gap:6px}
        .detail-list li::before{content:'·';color:var(--text-muted);flex-shrink:0}
        .detail-fit{display:flex;align-items:center;gap:6px;flex:1;min-width:100px}
        .detail-fit__label{font-size:10px;color:var(--text-muted);flex-shrink:0}
        .detail-fit__track{height:4px;background:var(--border);border-radius:2px;flex:1}
        .detail-fit__fill{height:100%;border-radius:2px}
        .detail-fit__score{font-size:11px;font-weight:700;flex-shrink:0;color:var(--text-primary)}
        .detail-empty{background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:40px 20px;text-align:center;color:var(--text-muted);font-size:13px}
        .detail-empty__icon{width:36px;height:36px;border:1px solid var(--border);border-radius:8px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px}
        .close-btn{background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:16px;padding:2px;line-height:1}
        .close-btn:hover{color:var(--text-primary)}
        .btn-sm--active{border-color:var(--accent)!important;color:var(--accent-bright)!important;background:var(--accent-glow)!important}
        .btn-sm--selected{border-color:var(--success)!important;color:var(--success)!important;background:rgba(16,185,129,.1)!important}
        .btn-sm--applied{border-color:var(--success)!important;color:var(--success)!important;background:rgba(16,185,129,.08)!important}
        .btn-success{background:rgba(16,185,129,.1);border-color:var(--success);color:var(--success)}
        .btn-success:hover{background:rgba(16,185,129,.2)}

        /* Applied job indicators */
        .job-row--applied{border-color:rgba(16,185,129,.55)!important;background:linear-gradient(0deg,rgba(16,185,129,.03),rgba(16,185,129,.03)),var(--bg-card)}
        .job-row--applied .job-row__footer{background:rgba(16,185,129,.06)}
        .applied-badge{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:100px;font-size:10px;font-weight:600;background:rgba(16,185,129,.12);color:var(--success);border:1px solid rgba(16,185,129,.4);vertical-align:middle}
        .new-badge{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:100px;font-size:9px;font-weight:700;letter-spacing:.08em;background:linear-gradient(135deg,#4f6df5,#7c5cff);color:#fff;border:1px solid rgba(79,109,245,.5);vertical-align:middle;box-shadow:0 1px 3px rgba(79,109,245,.4)}
        .job-row--new{border-left:3px solid #4f6df5}
        .applied-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:100px;font-size:11px;font-weight:600;background:rgba(16,185,129,.12);color:var(--success);border:1px solid rgba(16,185,129,.4)}
        .applied-pill--lg{padding:6px 14px;font-size:12px}

        /* Materials panel tabs */
        .mat-tabs{display:flex;gap:0;margin-top:10px;border-bottom:1px solid var(--border)}
        .mat-tab{background:none;border:none;padding:8px 16px;font-size:12px;font-weight:500;color:var(--text-muted);cursor:pointer;border-bottom:2px solid transparent;transition:all .15s}
        .mat-tab:hover{color:var(--text-primary)}
        .mat-tab--active{color:var(--accent-bright);border-bottom-color:var(--accent)}
        .mat-tab__badge{margin-left:6px;padding:1px 6px;border-radius:100px;font-size:10px;background:rgba(16,185,129,.1);color:var(--success);border:1px solid rgba(16,185,129,.3)}

        /* Cover letter editor */
        .mat-editor{width:100%;min-height:280px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius);padding:14px;font-size:12px;line-height:1.7;color:var(--text-primary);resize:vertical;font-family:inherit}
        .mat-editor:focus{outline:none;border-color:var(--accent)}
        .mat-cv{display:flex;flex-direction:column;gap:0}

        /* Track changes toolbar */
        .tc-toolbar{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius);margin-bottom:10px}
        .tc-toolbar__counts{display:flex;gap:8px;font-size:11px}
        .tc-toolbar__btns{display:flex;gap:6px}
        .tc-count{font-weight:500}
        .tc-count--pending{color:var(--warning)}
        .tc-count--accepted{color:var(--success)}
        .tc-count--rejected{color:var(--danger)}

        /* Track changes document */
        .tc-document{background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius);padding:20px 22px}
        .tc-section{margin-bottom:16px}
        .tc-section__title{font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid var(--border)}
        .tc-section__text{font-size:12px;color:var(--text-secondary);line-height:1.65;margin:0}

        /* Track change block */
        .tc-block{border-radius:4px;padding:8px 10px;margin:4px 0;border-left:3px solid;transition:all .2s}
        .tc-block--pending{border-left-color:var(--warning);background:rgba(245,158,11,.06)}
        .tc-block--accepted{border-left-color:var(--success);background:rgba(16,185,129,.06)}
        .tc-block--rejected{border-left-color:var(--danger);background:rgba(239,68,68,.04)}
        .tc-block__reason{font-size:10px;color:var(--text-muted);margin-bottom:6px;font-style:italic}
        .tc-block__diff{font-size:12px;line-height:1.65;margin-bottom:6px}
        .tc-block__actions{display:flex;align-items:center;gap:6px}

        /* Deleted / inserted text */
        .tc-del{text-decoration:line-through;color:rgba(239,68,68,.7);background:rgba(239,68,68,.08);padding:0 3px;border-radius:2px}
        .tc-ins{color:var(--success);background:rgba(16,185,129,.08);padding:0 3px;border-radius:2px}
        .tc-kept{color:var(--text-secondary)}

        /* Accept / reject buttons */
        .tc-btn{padding:3px 10px;font-size:11px;font-weight:500;border:none;border-radius:4px;cursor:pointer;display:inline-flex;align-items:center;gap:3px}
        .tc-btn--accept{background:rgba(16,185,129,.15);color:var(--success)}
        .tc-btn--accept:hover{background:rgba(16,185,129,.25)}
        .tc-btn--reject{background:rgba(239,68,68,.12);color:var(--danger)}
        .tc-btn--reject:hover{background:rgba(239,68,68,.2)}
        .tc-btn-undo{font-size:10px;background:none;border:none;cursor:pointer;color:var(--text-muted);text-decoration:underline;padding:0}
        .tc-verdict{font-size:11px;font-weight:500}
        .tc-verdict--accepted{color:var(--success)}
        .tc-verdict--rejected{color:var(--danger)}
      `}</style>
    </div>
  );
}
