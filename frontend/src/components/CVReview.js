import React, { useState, useRef } from "react";
import axios from "axios";
import toast from "react-hot-toast";

const API = process.env.REACT_APP_API_URL || "";

// ── Change data shape ─────────────────────────────────────────────────────
// Each change: { id, field, section, label, original, adapted, reason, index? }

function buildChanges(originalCV, adaptedCV, cvChanges) {
  // Use AI-provided changes if present, otherwise fall back to structural diff
  if (cvChanges?.length) {
    return cvChanges.map((c, i) => ({
      id: String(i),
      field: c.field?.toLowerCase().replace(/\s+/g, "_") || `change_${i}`,
      section: guessSection(c.field),
      label: c.field,
      original: c.original,
      adapted: c.adapted,
      reason: c.reason,
    }));
  }

  const changes = [];
  let id = 0;

  if (originalCV.summary !== adaptedCV.summary) {
    changes.push({
      id: String(id++), field: "summary", section: "summary",
      label: "Summary rewrite",
      original: originalCV.summary,
      adapted: adaptedCV.summary,
      reason: "Repositioned to better match the target role.",
    });
  }

  const origSkills = (originalCV.skills || []).join(", ");
  const adaptSkills = (adaptedCV.skills || []).join(", ");
  if (origSkills !== adaptSkills) {
    changes.push({
      id: String(id++), field: "skills", section: "skills",
      label: "Skills reordered / added",
      original: origSkills,
      adapted: adaptSkills,
      reason: "Most relevant skills moved to the front.",
    });
  }

  (adaptedCV.experience || []).forEach((exp, i) => {
    const orig = (originalCV.experience || [])[i];
    if (orig && orig.description !== exp.description) {
      changes.push({
        id: String(id++), field: `experience_${i}`, section: "experience",
        label: `${exp.company} description`,
        original: orig.description,
        adapted: exp.description,
        reason: "Emphasised achievements most relevant to this role.",
        index: i,
      });
    }
  });

  (adaptedCV.education || []).forEach((edu, i) => {
    const orig = (originalCV.education || [])[i];
    if (orig) {
      const origDetail = orig.details || "";
      const adaptDetail = edu.details || "";
      if (origDetail !== adaptDetail && adaptDetail) {
        changes.push({
          id: String(id++), field: `education_${i}`, section: "education",
          label: `${edu.institution} detail`,
          original: origDetail || "(none)",
          adapted: adaptDetail,
          reason: "Added coursework relevant to the role.",
          index: i,
        });
      }
    }
  });

  return changes;
}

function guessSection(field = "") {
  const f = field.toLowerCase();
  if (f.includes("summ")) return "summary";
  if (f.includes("skill")) return "skills";
  if (f.includes("exp") || f.includes("company") || f.includes("role")) return "experience";
  if (f.includes("edu") || f.includes("degree")) return "education";
  return "other";
}

// ── Single change block ───────────────────────────────────────────────────
function ChangeBlock({ change, decision, onDecide, highlight }) {
  const isPending  = decision === "pending";
  const isAccepted = decision === "accepted";
  const isRejected = decision === "rejected";

  const blockStyle = {
    borderRadius: 6,
    padding: "6px 8px",
    margin: "-6px -8px",
    transition: "background .2s, border .2s",
    border: `1px solid ${isPending ? "var(--warning-border)" : isAccepted ? "var(--ok-border)" : "var(--danger-border)"}`,
    background: isPending ? "var(--warning-bg)" : isAccepted ? "var(--ok-bg)" : "var(--danger-bg)",
    display: "inline",
  };

  const displayed = isRejected ? change.original : change.adapted;

  return (
    <span id={`cb-${change.id}`} style={blockStyle}>
      {/* Show strikethrough original only while pending */}
      {isPending && (
        <span style={{ textDecoration: "line-through", color: "var(--danger-text)", fontSize: 13, marginRight: 6 }}>
          {change.original}
        </span>
      )}

      {/* New/kept text */}
      <span style={{ color: isRejected ? "var(--text-secondary)" : isAccepted ? "var(--ok-text)" : "var(--ok-text)" }}>
        {displayed}
      </span>

      {/* Action buttons (pending) */}
      {isPending && (
        <span style={{ display: "inline-flex", gap: 4, marginLeft: 10, verticalAlign: "middle" }}>
          <button className="btn btn-xs btn-success" onClick={() => onDecide(change.id, "accepted")}>✓ Accept</button>
          <button className="btn btn-xs btn-danger"  onClick={() => onDecide(change.id, "rejected")}>✕ Reject</button>
        </span>
      )}

      {/* Verdict badge */}
      {!isPending && (
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 4,
          marginLeft: 10, fontSize: 11, fontWeight: 500, verticalAlign: "middle",
          color: isAccepted ? "var(--ok-text)" : "var(--danger-text)",
        }}>
          {isAccepted ? "✓ Accepted" : "✕ Rejected — original kept"}
          <button
            style={{ fontSize: 10, background: "none", border: "none", cursor: "pointer",
              color: "var(--text-muted)", textDecoration: "underline", padding: 0 }}
            onClick={() => onDecide(change.id, "pending")}
          >undo</button>
        </span>
      )}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────
export default function CVReview({ originalCV, adaptedCV, cvChanges, job, onBack, onFinished }) {
  const changes = buildChanges(originalCV, adaptedCV, cvChanges);
  const [decisions, setDecisions] = useState(
    Object.fromEntries(changes.map((c) => [c.id, "pending"]))
  );
  const [generating, setGenerating] = useState(false);
  const [downloadLink, setDownloadLink] = useState(null);
  const sidebarRef = useRef(null);

  const decide = (id, value) =>
    setDecisions((prev) => ({ ...prev, [id]: value }));

  const acceptAll = () =>
    setDecisions(Object.fromEntries(changes.map((c) => [c.id, "accepted"])));

  const rejectAll = () =>
    setDecisions(Object.fromEntries(changes.map((c) => [c.id, "rejected"])));

  const counts = {
    pending:  Object.values(decisions).filter((d) => d === "pending").length,
    accepted: Object.values(decisions).filter((d) => d === "accepted").length,
    rejected: Object.values(decisions).filter((d) => d === "rejected").length,
  };

  const allDecided = counts.pending === 0;

  const scrollToChange = (id) => {
    const el = document.getElementById(`cb-${id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const generate = async () => {
    setGenerating(true);
    try {
      const { data } = await axios.post(`${API}/api/documents/review`, {
        originalCV,
        adaptedCV,
        changes,
        decisions,
        jobTitle: job?.title,
        company:  job?.company,
      });
      setDownloadLink(data.downloadPath);
      toast.success(`Final CV ready — ${data.acceptedCount} changes applied`);
      if (onFinished) onFinished(data);
    } catch (err) {
      toast.error("Generation failed: " + (err.response?.data?.error || err.message));
    } finally {
      setGenerating(false);
    }
  };

  // Find the change object for a given field key
  const changeFor = (field) => changes.find((c) => c.field === field);
  const decisionFor = (field) => {
    const c = changeFor(field);
    return c ? decisions[c.id] : null;
  };

  // Resolve a value: use adapted if accepted, original otherwise
  const resolve = (field, originalVal, adaptedVal) => {
    const dec = decisionFor(field);
    if (dec === "accepted") return adaptedVal;
    return originalVal;
  };

  const resolveExpDesc = (i) => {
    const field = `experience_${i}`;
    const c = changes.find((ch) => ch.field === field || (ch.field.startsWith("experience") && ch.index === i));
    if (!c) return originalCV.experience[i]?.description;
    return decisions[c.id] === "accepted" ? adaptedCV.experience[i]?.description : originalCV.experience[i]?.description;
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 240px", gap: 16, alignItems: "start" }}>

      {/* ── Toolbar ── */}
      <div style={{ gridColumn: "1/-1", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "12px 18px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 14, flex: 1 }}>
          CV review — {job?.title} @ {job?.company}
        </span>
        <span className="tag tag-warning">{counts.pending} pending</span>
        <span className="tag tag-success">{counts.accepted} accepted</span>
        <span className="tag tag-danger">{counts.rejected} rejected</span>
        <button className="btn btn-secondary" onClick={acceptAll} style={{ fontSize: 12 }}>Accept all</button>
        <button className="btn btn-secondary" onClick={rejectAll} style={{ fontSize: 12 }}>Reject all</button>
      </div>

      {/* ── CV Document ── */}
      <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "32px 36px", lineHeight: 1.7 }}>

        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ fontFamily: "Syne, sans-serif", fontWeight: 800, fontSize: 24, color: "var(--text-primary)" }}>
            {originalCV.name}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
            {[originalCV.email, originalCV.phone, originalCV.location].filter(Boolean).join("  ·  ")}
          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "0 0 20px" }} />

        {/* Summary */}
        <SectionTitle>Professional summary</SectionTitle>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 20 }}>
          {changeFor("summary") ? (
            <ChangeBlock
              change={changeFor("summary")}
              decision={decisions[changeFor("summary").id]}
              onDecide={decide}
            />
          ) : originalCV.summary}
        </p>

        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "0 0 20px" }} />

        {/* Skills */}
        <SectionTitle>Skills</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 20 }}>
          {(() => {
            const c = changeFor("skills");
            const dec = c ? decisions[c.id] : null;
            const skillsToShow = dec === "accepted" ? adaptedCV.skills : originalCV.skills;
            return (skillsToShow || []).map((s, i) => {
              const isNew  = dec === "accepted" && !(originalCV.skills || []).includes(s);
              const isMoved = dec === "accepted" && i < 2 && !(originalCV.skills || []).slice(0, 2).includes(s);
              return (
                <span key={i} style={{
                  padding: "2px 10px", borderRadius: 100, fontSize: 11, fontWeight: 500,
                  border: `0.5px solid ${isNew ? "var(--success)" : isMoved ? "var(--warning)" : "var(--border)"}`,
                  background: isNew ? "rgba(16,185,129,.1)" : isMoved ? "rgba(245,158,11,.1)" : "var(--bg-elevated)",
                  color: isNew ? "var(--success)" : isMoved ? "var(--warning)" : "var(--text-secondary)",
                }}>
                  {isNew ? "+ " : isMoved ? "↑ " : ""}{s}
                </span>
              );
            });
          })()}
          {changeFor("skills") && decisions[changeFor("skills").id] === "pending" && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 8 }}>
              <span style={{ fontSize: 11, color: "var(--warning)", fontWeight: 500 }}>
                ↑ Reorder + additions proposed
              </span>
              <button className="btn btn-xs btn-success" onClick={() => decide(changeFor("skills").id, "accepted")}>✓</button>
              <button className="btn btn-xs btn-danger"  onClick={() => decide(changeFor("skills").id, "rejected")}>✕</button>
            </span>
          )}
          {changeFor("skills") && decisions[changeFor("skills").id] !== "pending" && (
            <span style={{ fontSize: 11, color: decisions[changeFor("skills").id] === "accepted" ? "var(--success)" : "var(--danger)", marginLeft: 8, fontWeight: 500 }}>
              {decisions[changeFor("skills").id] === "accepted" ? "✓ Applied" : "✕ Original kept"}
              <button style={{ fontSize: 10, background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", textDecoration: "underline", marginLeft: 6 }}
                onClick={() => decide(changeFor("skills").id, "pending")}>undo</button>
            </span>
          )}
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "0 0 20px" }} />

        {/* Experience */}
        <SectionTitle>Experience</SectionTitle>
        {(originalCV.experience || []).map((exp, i) => {
          const adaptedExp = (adaptedCV.experience || [])[i];
          const field = `experience_${i}`;
          const c = changes.find((ch) => ch.field === field || (ch.field.includes("experience") && ch.index === i));
          const desc = resolveExpDesc(i);
          return (
            <div key={i} style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: 500, fontSize: 13, color: "var(--text-primary)" }}>{exp.title}</span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{exp.duration}</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 5 }}>{exp.company}</div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                {c ? (
                  <ChangeBlock change={c} decision={decisions[c.id]} onDecide={decide} />
                ) : desc}
              </div>
            </div>
          );
        })}

        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "0 0 20px" }} />

        {/* Education */}
        <SectionTitle>Education</SectionTitle>
        {(originalCV.education || []).map((edu, i) => {
          const adaptedEdu = (adaptedCV.education || [])[i];
          const field = `education_${i}`;
          const c = changes.find((ch) => ch.field === field || (ch.field.includes("education") && ch.index === i));
          return (
            <div key={i} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: 500, fontSize: 13, color: "var(--text-primary)" }}>{edu.degree}</span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{edu.year}</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>{edu.institution}</div>
              {c && (
                <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  <ChangeBlock change={c} decision={decisions[c.id]} onDecide={decide} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Sidebar ── */}
      <div ref={sidebarRef} style={{ display: "flex", flexDirection: "column", gap: 12 }}>

        {/* Change list */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 16 }}>
          <p style={{ fontSize: 12, fontWeight: 700, fontFamily: "Syne, sans-serif", marginBottom: 12 }}>
            {changes.length} changes to review
          </p>
          {changes.map((c) => {
            const dec = decisions[c.id];
            const borderColor = dec === "accepted" ? "var(--success)" : dec === "rejected" ? "var(--danger)" : "var(--warning)";
            const bg = dec === "accepted" ? "rgba(16,185,129,.07)" : dec === "rejected" ? "rgba(239,68,68,.07)" : "rgba(245,158,11,.07)";
            return (
              <div key={c.id}
                onClick={() => scrollToChange(c.id)}
                style={{ padding: "8px 10px", borderRadius: 6, border: `0.5px solid ${borderColor}`, background: bg,
                  marginBottom: 6, cursor: "pointer", transition: "opacity .15s" }}
              >
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary)" }}>{c.label}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1, textTransform: "capitalize" }}>{c.section}</div>
                <div style={{ fontSize: 11, fontWeight: 500, marginTop: 4,
                  color: dec === "accepted" ? "var(--success)" : dec === "rejected" ? "var(--danger)" : "var(--warning)" }}>
                  {dec === "accepted" ? "✓ Accepted" : dec === "rejected" ? "✕ Rejected" : "● Pending"}
                </div>
              </div>
            );
          })}
        </div>

        {/* Stats + generate */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 14 }}>
            {[["Pending", counts.pending, "var(--warning)"],
              ["Accepted", counts.accepted, "var(--success)"],
              ["Rejected", counts.rejected, "var(--danger)"]].map(([lbl, val, col]) => (
              <div key={lbl} style={{ textAlign: "center", background: "var(--bg-elevated)", borderRadius: 6, padding: "8px 4px" }}>
                <div style={{ fontSize: 20, fontWeight: 700, fontFamily: "Syne, sans-serif", color: col }}>{val}</div>
                <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 1 }}>{lbl}</div>
              </div>
            ))}
          </div>

          {!downloadLink ? (
            <button
              className={`btn ${allDecided ? "btn-primary" : "btn-secondary"}`}
              style={{ width: "100%", justifyContent: "center", fontSize: 13 }}
              disabled={!allDecided || generating}
              onClick={generate}
            >
              {generating ? <><span className="spinner" /> Generating…</> : allDecided ? "⬇ Generate final CV" : `Review ${counts.pending} remaining`}
            </button>
          ) : (
            <a
              href={`${API}${downloadLink}`}
              download
              className="btn btn-success"
              style={{ width: "100%", justifyContent: "center", fontSize: 13, textDecoration: "none" }}
            >
              ⬇ Download DOCX
            </a>
          )}

          {!allDecided && (
            <p style={{ fontSize: 11, color: "var(--text-muted)", textAlign: "center", marginTop: 8 }}>
              Decide all changes to unlock
            </p>
          )}
        </div>

        <button className="btn btn-ghost" onClick={onBack} style={{ fontSize: 12, justifyContent: "center" }}>
          ← Back
        </button>
      </div>

      <style>{`
        .btn-xs{padding:3px 8px;font-size:11px;border-radius:4px;font-weight:500;cursor:pointer;border:none;display:inline-flex;align-items:center;gap:3px}
        .btn-xs.btn-success{background:rgba(16,185,129,.15);color:var(--success)}
        .btn-xs.btn-danger{background:rgba(239,68,68,.15);color:var(--danger)}
        .tag-warning{background:rgba(245,158,11,.1);border-color:var(--warning);color:var(--warning)}
        .tag-danger{background:rgba(239,68,68,.1);border-color:var(--danger);color:var(--danger)}
        --warning-bg:rgba(245,158,11,.08);
        --warning-border:rgba(245,158,11,.5);
        --ok-bg:rgba(16,185,129,.08);
        --ok-border:rgba(16,185,129,.5);
        --ok-text:var(--success);
        --danger-border:rgba(239,68,68,.5);
        --danger-bg:rgba(239,68,68,.06);
        --danger-text:var(--danger);
      `}</style>
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase",
      color: "var(--text-muted)", marginBottom: 10,
      paddingBottom: 4, borderBottom: "1px solid var(--border)",
    }}>
      {children}
    </div>
  );
}
