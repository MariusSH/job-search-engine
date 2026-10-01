import React, { useState, useEffect } from "react";
import { Toaster, default as toast } from "react-hot-toast";
import CVUpload from "./components/CVUpload";
import JobPreferences from "./components/JobPreferences";
import JobResults from "./components/JobResults";
import ApplicationManager from "./components/ApplicationManager";
import StepIndicator from "./components/StepIndicator";
import "./App.css";

// Review now happens inside the Results step (MaterialsPanel preview phase), so the
// dedicated "Review CV" wizard step has been removed.
const STEPS = [
  { id: "upload",      label: "Upload CV" },
  { id: "preferences", label: "Job Preferences" },
  { id: "results",     label: "Search & Match" },
  { id: "apply",       label: "Apply" },
];

// v2 schema: applications are namespaced by user (CV identity) so testing with
// different CVs in the same browser doesn't leak history between profiles.
// Shape: { [userId]: { [jobId]: { status, appliedAt, jobSnapshot } } }
const APPLICATIONS_KEY = "jobai.applications.v2";

function loadAllApplications() {
  try {
    const raw = localStorage.getItem(APPLICATIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// Derive a stable per-CV identifier. Prefer the uploaded fileId; fall back to
// a hash of name+email so the same person uploading twice still shares history.
function cvIdentity(cvData) {
  if (!cvData) return null;
  if (cvData._fileId) return cvData._fileId;
  const key = `${cvData.name || ""}|${cvData.email || ""}`.trim();
  if (!key || key === "|") return null;
  // Simple deterministic hash (DJB2) — collision-safe enough for localStorage scoping
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return `cv_${Math.abs(h).toString(36)}`;
}

// "Seen" job IDs are stored per user so we can mark newly appearing results as NEW
// on subsequent searches. This gives a return-visit hook without needing a server-side
// cron: the diff between "this search" and "seen set" is the value.
const SEEN_KEY = "jobai.seenJobs.v1";
function loadSeenAll() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const [currentStep, setCurrentStep] = useState("upload");
  const [cvData,      setCVData]      = useState(null);
  const [fileId,      setFileId]      = useState(null);
  const [parsing,     setParsing]     = useState(false);
  const [parsePromise, setParsePromise] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [selectedJobs,       setSelectedJobs]       = useState([]);
  const [generatedMaterials, setGeneratedMaterials] = useState({});
  // allApps: { [userId]: { [jobId]: { status, appliedAt, jobSnapshot } } }
  const [allApps, setAllApps] = useState(loadAllApplications);

  useEffect(() => {
    try { localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(allApps)); } catch {}
  }, [allApps]);

  const userId       = cvIdentity(cvData);
  const applications = userId ? (allApps[userId] || {}) : {};

  const recordApplication = (job, status) => {
    if (!userId) return;
    setAllApps((prev) => {
      const userApps = prev[userId] || {};
      return {
        ...prev,
        [userId]: {
          ...userApps,
          [job.id]: {
            ...(userApps[job.id] || {}),
            status,
            appliedAt: status === "submitted" ? Date.now() : userApps[job.id]?.appliedAt,
            jobSnapshot: { id: job.id, title: job.title, company: job.company, source: job.source, url: job.url, applyUrl: job.applyUrl },
          },
        },
      };
    });
  };

  // Record a post-submission outcome (interview / offer / rejected / ghosted / no_response).
  // Each outcome is timestamped so we can later compute time-to-interview etc. for the eval notebook.
  const recordOutcome = (jobId, outcome) => {
    if (!userId) return;
    setAllApps((prev) => {
      const userApps = prev[userId] || {};
      const existing = userApps[jobId] || {};
      const outcomes = { ...(existing.outcomes || {}), [outcome]: Date.now() };
      return {
        ...prev,
        [userId]: {
          ...userApps,
          [jobId]: { ...existing, outcome, outcomes },
        },
      };
    });
  };

  // "Seen" job IDs per user. When Results renders, it compares fetched job IDs
  // against this set — anything not in it gets a NEW badge. Commit-on-visit:
  // once you've viewed the results screen, subsequent visits treat everything
  // then-shown as seen.
  const [seenAll, setSeenAll] = useState(loadSeenAll);
  useEffect(() => {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seenAll)); } catch {}
  }, [seenAll]);
  const seenJobIds = userId ? (seenAll[userId] || []) : [];
  const commitSeen = (jobIds) => {
    if (!userId || !Array.isArray(jobIds) || jobIds.length === 0) return;
    setSeenAll((prev) => {
      const merged = new Set([...(prev[userId] || []), ...jobIds]);
      return { ...prev, [userId]: Array.from(merged).slice(-500) }; // cap to 500 IDs to keep localStorage lean
    });
  };

  const clearApplicationHistory = () => {
    if (!userId) return;
    if (!window.confirm("Clear all application history for this CV?")) return;
    setAllApps((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  };

  const handleCVUploaded = ({ parsedCV, rawText, rawHtml, fileId, parsePromise: incomingPromise }) => {
    setCVData({ ...parsedCV, _fileId: fileId, _rawText: parsedCV._rawText || rawText, _rawHtml: rawHtml || null });
    setFileId(fileId);
    setCurrentStep("preferences");

    if (incomingPromise) {
      setParsing(true);
      const wrapped = incomingPromise.then((aiParsed) => {
        if (aiParsed) {
          setCVData((prev) => ({
            ...aiParsed,
            _fileId: fileId,
            _rawText: aiParsed._rawText || prev?._rawText || rawText,
            _rawHtml: prev?._rawHtml || rawHtml || null,
          }));
          toast.success("CV analysis complete");
        }
        setParsing(false);
        return aiParsed;
      });
      setParsePromise(wrapped);
    }
  };

  const handlePreferencesSet = (prefs) => {
    setPreferences(prefs);
    setCurrentStep("results");
  };

  // Review happens inside Results (MaterialsPanel). Apply button there goes straight here.
  const handleProceedToApply = (jobs, mats) => {
    setSelectedJobs(jobs);
    setGeneratedMaterials(mats);
    setCurrentStep("apply");
  };

  return (
    <div className="app">
      <Toaster position="top-right" />
      <header className="app-header">
        <div className="app-logo">
          <span className="logo-icon">⚡</span>
          <span className="logo-text">JobAI</span>
        </div>
        <p className="app-tagline">AI-powered job search &amp; application engine</p>
      </header>
      <StepIndicator steps={STEPS} currentStep={currentStep} />
      <main className="app-main">
        {currentStep === "upload" && (
          <CVUpload onUploaded={handleCVUploaded} />
        )}
        {currentStep === "preferences" && cvData && (
          <JobPreferences
            cvData={cvData}
            parsing={parsing}
            parsePromise={parsePromise}
            onSubmit={handlePreferencesSet}
            onBack={() => setCurrentStep("upload")}
          />
        )}
        {currentStep === "results" && cvData && preferences && (
          <JobResults
            cvData={cvData}
            cvFileId={fileId}
            parsePromise={parsePromise}
            preferences={preferences}
            applications={applications}
            seenJobIds={seenJobIds}
            onCommitSeen={commitSeen}
            onJobsSelected={handleProceedToApply}
            onBack={() => setCurrentStep("preferences")}
          />
        )}
        {currentStep === "apply" && (
          <ApplicationManager
            selectedJobs={selectedJobs}
            generatedMaterials={generatedMaterials}
            cvData={cvData}
            applications={applications}
            onRecordApplication={recordApplication}
            onRecordOutcome={recordOutcome}
            onClearHistory={clearApplicationHistory}
            onBack={() => setCurrentStep("results")}
          />
        )}
      </main>
    </div>
  );
}
