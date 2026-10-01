import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import toast from "react-hot-toast";

const API = process.env.REACT_APP_API_URL || "";

const STATUS_LABELS = {
  pending: { label: "Pending", color: "var(--text-muted)" },
  generating: { label: "Generating docs...", color: "var(--accent-bright)" },
  ready: { label: "Ready to apply", color: "var(--warning)" },
  filling: { label: "Auto-filling form...", color: "var(--accent-bright)" },
  awaiting_confirmation: { label: "Awaiting your review", color: "var(--warning)" },
  submitted: { label: "Submitted ✓", color: "var(--success)" },
  error: { label: "Error", color: "var(--danger)" },
  skipped: { label: "Skipped", color: "var(--text-muted)" },
};

const TERMINAL_STATUSES = new Set(["submitted", "skipped"]);

function ApplicationRow({ job, material, cvData, initialStatus, onStatusChange }) {
  const [status, setStatus] = useState(initialStatus || (material ? "ready" : "pending"));
  const [applicationId, setApplicationId] = useState(null);
  const [showCoverLetter, setShowCoverLetter] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [docLinks, setDocLinks] = useState({});

  const updateStatus = (s) => {
    setStatus(s);
    onStatusChange(job.id, s);
  };

  const downloadDocs = async () => {
    if (!material) {
      toast.error("Generate materials first");
      return;
    }
    try {
      const clRes = await axios.post(`${API}/api/documents/cover-letter`, {
        coverLetter: material.coverLetter,
        cvData,
        jobTitle: job.title,
        company: job.company,
      });
      const cvRes = await axios.post(`${API}/api/documents/adapted-cv`, {
        adaptedCV: material.adaptedCV,
        changes: material.cvChanges,
        originalCV: cvData,
      });
      setDocLinks({
        coverLetter: `${API}${clRes.data.downloadPath}`,
        adaptedCV: `${API}${cvRes.data.downloadPath}`,
        cvChangesCount: cvRes.data.changesCount,
      });
      toast.success("Documents ready to download!");
    } catch (err) {
      toast.error("Document generation failed");
    }
  };

  const startAutoFill = async () => {
    if (!job.applyUrl) {
      toast.error("No application URL found for this job");
      return;
    }
    updateStatus("filling");
    try {
      const { data } = await axios.post(`${API}/api/applications/auto-fill`, {
        job,
        cvData,
        coverLetter: material?.coverLetter || "",
      });
      setApplicationId(data.applicationId);
      updateStatus(data.status || "awaiting_confirmation");
      if (data.screenshotPath) {
        toast.success("Form filled! Please review the browser window and confirm.");
      }
    } catch (err) {
      toast.error("Auto-fill failed: " + (err.response?.data?.error || err.message));
      updateStatus("error");
    }
  };

  const confirmSubmit = async () => {
    try {
      await axios.post(`${API}/api/applications/confirm-submit/${applicationId}`);
      updateStatus("submitted");
      toast.success(`Application submitted to ${job.company}!`);
    } catch (err) {
      toast.error("Submission failed");
      updateStatus("error");
    }
  };

  const markAsApplied = () => {
    updateStatus("submitted");
    toast.success(`Marked as applied to ${job.company}`);
  };

  const skip = async () => {
    if (applicationId) {
      await axios.delete(`${API}/api/applications/cancel/${applicationId}`).catch(() => {});
    }
    updateStatus("skipped");
  };

  const statusInfo = STATUS_LABELS[status] || STATUS_LABELS.pending;

  return (
    <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "20px", marginBottom: 12 }}>
      <div className="flex items-center justify-between gap-3">
        <div style={{ flex: 1 }}>
          <div className="flex items-center gap-2">
            <p style={{ fontFamily: "Syne, sans-serif", fontWeight: 600 }}>{job.title}</p>
            <span className="tag" style={{ fontSize: 11 }}>{job.company}</span>
          </div>
          <p className="text-sm" style={{ color: statusInfo.color, marginTop: 4 }}>
            ● {statusInfo.label}
          </p>
        </div>

        <div className="flex gap-2 wrap">
          {material && (
            <>
              <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => setShowCoverLetter((v) => !v)}>
                {showCoverLetter ? "Hide" : "View"} Cover Letter
              </button>
              {material.cvChanges?.length > 0 && (
                <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => setShowChanges((v) => !v)}>
                  {material.cvChanges.length} CV Changes
                </button>
              )}
              {!docLinks.coverLetter && (
                <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={downloadDocs}>
                  📥 Download Docs
                </button>
              )}
            </>
          )}

          {docLinks.coverLetter && (
            <>
              <a href={docLinks.coverLetter} download className="btn btn-secondary" style={{ fontSize: 12 }}>📄 Cover Letter</a>
              <a href={docLinks.adaptedCV} download className="btn btn-secondary" style={{ fontSize: 12 }}>
                📋 Adapted CV{docLinks.cvChangesCount > 0 ? ` (${docLinks.cvChangesCount} edits)` : ""}
              </a>
            </>
          )}

          {(status === "ready" || status === "error") && job.applyUrl && (
            <button className="btn btn-primary" style={{ fontSize: 12 }} onClick={startAutoFill}>
              {status === "error" ? "🔄 Retry Auto-Apply" : "🤖 Auto-Apply"}
            </button>
          )}

          {(status === "ready" || status === "error") && (
            <a href={job.applyUrl || job.url} target="_blank" rel="noreferrer" className="btn btn-secondary" style={{ fontSize: 12 }}>
              Apply Manually ↗
            </a>
          )}

          {(status === "ready" || status === "error") && (
            <button className="btn btn-success" style={{ fontSize: 12 }} onClick={markAsApplied} title="If you applied through the portal yourself">
              ✓ Mark as applied
            </button>
          )}

          {status === "awaiting_confirmation" && (
            <>
              <button className="btn btn-success" style={{ fontSize: 12 }} onClick={confirmSubmit}>
                ✓ Confirm Submit
              </button>
              <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={skip}>
                Cancel
              </button>
            </>
          )}

          {(status === "pending" || status === "error") && (
            <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={skip}>
              Skip
            </button>
          )}
        </div>
      </div>

      {showCoverLetter && material?.coverLetter && (
        <div style={{ marginTop: 16, padding: 16, background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border)" }}>
          <p style={{ fontFamily: "Syne, sans-serif", fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Cover Letter Preview</p>
          <p style={{ fontSize: 13, color: "var(--text-secondary)", whiteSpace: "pre-wrap", lineHeight: 1.7 }}>
            {material.coverLetter}
          </p>
        </div>
      )}

      {showChanges && material?.cvChanges?.length > 0 && (
        <div style={{ marginTop: 16, padding: 16, background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border)" }}>
          <p style={{ fontFamily: "Syne, sans-serif", fontWeight: 600, fontSize: 13, marginBottom: 12 }}>
            CV Adaptations ({material.cvChanges.length} changes — highlighted in yellow in DOCX)
          </p>
          {material.cvChanges.map((change, i) => (
            <div key={i} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: i < material.cvChanges.length - 1 ? "1px solid var(--border)" : "none" }}>
              <span className="tag tag-warning" style={{ fontSize: 11, marginBottom: 6 }}>{change.field}</span>
              <p className="text-sm text-muted" style={{ marginTop: 4 }}>{change.reason}</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
                <div style={{ padding: "8px 12px", background: "rgba(239,68,68,0.08)", borderRadius: 6, fontSize: 12, color: "var(--text-muted)" }}>
                  <p style={{ fontWeight: 600, marginBottom: 4, color: "var(--danger)" }}>Before</p>
                  {String(change.original).substring(0, 150)}{change.original?.length > 150 ? "..." : ""}
                </div>
                <div style={{ padding: "8px 12px", background: "rgba(16,185,129,0.08)", borderRadius: 6, fontSize: 12, color: "var(--text-muted)" }}>
                  <p style={{ fontWeight: 600, marginBottom: 4, color: "var(--success)" }}>After</p>
                  {String(change.adapted).substring(0, 150)}{change.adapted?.length > 150 ? "..." : ""}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const OUTCOME_OPTIONS = [
  { id: "interview",   label: "📞 Interview",   color: "#1e40af", bg: "rgba(30,64,175,0.10)"  },
  { id: "offer",       label: "🎉 Offer",       color: "#047857", bg: "rgba(4,120,87,0.10)"   },
  { id: "rejected",    label: "❌ Rejected",    color: "#b91c1c", bg: "rgba(185,28,28,0.10)"  },
  { id: "ghosted",     label: "👻 Ghosted",     color: "#7c2d12", bg: "rgba(124,45,18,0.10)"  },
  { id: "no_response", label: "🤷 No response", color: "#6b7280", bg: "rgba(107,114,128,0.10)"},
];

function SubmittedCard({ job, application, onBackToList, otherPending, onRecordOutcome }) {
  const appliedAt = application?.appliedAt;
  const outcome   = application?.outcome;
  const outcomes  = application?.outcomes || {};
  const when = appliedAt ? new Date(appliedAt).toLocaleString() : "just now";
  const outcomeMeta = OUTCOME_OPTIONS.find((o) => o.id === outcome);

  return (
    <div style={{
      background: outcomeMeta ? outcomeMeta.bg : "linear-gradient(135deg, rgba(16,185,129,0.10), rgba(79,109,245,0.06))",
      border: `1px solid ${outcomeMeta ? outcomeMeta.color : "rgba(16,185,129,0.4)"}`,
      borderRadius: "var(--radius)",
      padding: "20px 22px", marginBottom: 12,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: outcomeMeta ? outcomeMeta.color : "#1e7e34", fontFamily: "Syne, sans-serif" }}>
            {outcomeMeta ? `${outcomeMeta.label} — ${job.company}` : `🎉 Applied to ${job.company}`}
          </div>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            {job.title} — submitted {when}
            {outcome && outcomes[outcome] && (
              <> · marked {outcomeMeta?.label.replace(/^.\s/, "")?.toLowerCase()} on {new Date(outcomes[outcome]).toLocaleDateString()}</>
            )}
          </div>
          {otherPending > 0 && !outcome && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              You still have {otherPending} other selected job{otherPending !== 1 ? "s" : ""} to apply to.
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn btn-primary"
            style={{ fontSize: 13, padding: "8px 18px", fontWeight: 700, background: "#1e7e34" }}
            onClick={onBackToList}
            autoFocus
          >
            ← Back to job list
          </button>
        </div>
      </div>

      {/* Outcome controls — appears after submission so user can track what happened next */}
      {onRecordOutcome && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid rgba(0,0,0,0.06)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 }}>
            {outcome ? "Update outcome:" : "What happened next?"}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {OUTCOME_OPTIONS.map((opt) => {
              const isOn = outcome === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => onRecordOutcome(job.id, opt.id)}
                  style={{
                    fontSize: 12, padding: "5px 11px", borderRadius: 100, cursor: "pointer",
                    border: `1px solid ${isOn ? opt.color : "var(--border)"}`,
                    background: isOn ? opt.bg : "var(--bg-elevated)",
                    color: isOn ? opt.color : "var(--text-muted)",
                    fontWeight: isOn ? 600 : 400,
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ApplicationManager({ selectedJobs, generatedMaterials, cvData, applications, onRecordApplication, onRecordOutcome, onClearHistory, onBack }) {
  // Seed local statuses from persisted applications so revisiting the screen keeps state
  const [statuses, setStatuses] = useState(() => {
    const seed = {};
    selectedJobs.forEach((j) => {
      const persisted = applications?.[j.id]?.status;
      if (persisted) seed[j.id] = persisted;
    });
    return seed;
  });
  const [redirectCountdown, setRedirectCountdown] = useState(null);
  const redirectTimerRef = useRef(null);

  const handleStatusChange = (jobId, status) => {
    setStatuses((prev) => ({ ...prev, [jobId]: status }));
    const job = selectedJobs.find((j) => j.id === jobId);
    if (job && onRecordApplication) onRecordApplication(job, status);
  };

  const effectiveStatus = (job) =>
    statuses[job.id] || applications?.[job.id]?.status || (generatedMaterials[job.id] ? "ready" : "pending");

  const submittedCount = selectedJobs.filter((j) => effectiveStatus(j) === "submitted").length;
  const allTerminal = selectedJobs.length > 0 && selectedJobs.every((j) => TERMINAL_STATUSES.has(effectiveStatus(j)));
  const pendingCount = selectedJobs.filter((j) => !TERMINAL_STATUSES.has(effectiveStatus(j))).length;

  // Auto-redirect once every selected job is terminal
  useEffect(() => {
    if (!allTerminal || submittedCount === 0) return;
    setRedirectCountdown(5);
    const tick = setInterval(() => {
      setRedirectCountdown((c) => {
        if (c === null) return null;
        if (c <= 1) { clearInterval(tick); onBack(); return null; }
        return c - 1;
      });
    }, 1000);
    redirectTimerRef.current = tick;
    return () => clearInterval(tick);
  }, [allTerminal, submittedCount, onBack]);

  const cancelRedirect = () => {
    if (redirectTimerRef.current) clearInterval(redirectTimerRef.current);
    setRedirectCountdown(null);
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="card-title">Apply to Jobs</h2>
            <p className="card-subtitle" style={{ marginBottom: 0 }}>
              {submittedCount > 0
                ? `${submittedCount} of ${selectedJobs.length} applications submitted`
                : `${selectedJobs.length} job${selectedJobs.length > 1 ? "s" : ""} ready to apply`}
            </p>
          </div>
          {submittedCount > 0 && (
            <span className="tag tag-success">🎉 {submittedCount} submitted</span>
          )}
        </div>
      </div>

      {redirectCountdown !== null && (
        <div style={{
          background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.4)",
          borderRadius: "var(--radius)", padding: "12px 16px", marginBottom: 14,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
        }}>
          <div style={{ fontSize: 13, color: "var(--text-primary)" }}>
            All done — returning to job list in <strong>{redirectCountdown}</strong>s
          </div>
          <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={cancelRedirect}>
            Stay here
          </button>
        </div>
      )}

      <div style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "var(--radius)", padding: "14px 18px", marginBottom: 20 }}>
        <p className="text-sm" style={{ color: "var(--warning)" }}>
          ⚠️ <strong>Auto-Apply note:</strong> The browser will open and fill forms automatically.
          You'll always see a preview and confirm before anything is submitted.
          Some portals (notably Workday) may require manual steps.
        </p>
      </div>

      {selectedJobs.map((job) => {
        const cur = effectiveStatus(job);
        if (cur === "submitted") {
          return (
            <SubmittedCard
              key={job.id}
              job={job}
              application={applications?.[job.id]}
              onBackToList={onBack}
              otherPending={pendingCount}
              onRecordOutcome={onRecordOutcome}
            />
          );
        }
        return (
          <ApplicationRow
            key={job.id}
            job={job}
            material={generatedMaterials[job.id]}
            cvData={cvData}
            initialStatus={cur}
            onStatusChange={handleStatusChange}
          />
        );
      })}

      <div className="flex gap-3 mt-4" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <button className="btn btn-ghost" onClick={onBack}>← Back to Results</button>
        {onClearHistory && Object.keys(applications || {}).length > 0 && (
          <button
            className="btn btn-ghost"
            style={{ fontSize: 12, color: "var(--danger)" }}
            onClick={onClearHistory}
            title={`Clear application history for ${cvData?.name || "this CV"}`}
          >
            🗑 Clear history for this CV
          </button>
        )}
      </div>
    </div>
  );
}
