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

const APPLICATIONS_KEY = "jobai.applications.v1";

function loadApplications() {
  try {
    const raw = localStorage.getItem(APPLICATIONS_KEY);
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
  // applications: { [jobId]: { status, appliedAt, jobSnapshot } } — persisted to localStorage
  const [applications, setApplications] = useState(loadApplications);

  useEffect(() => {
    try { localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(applications)); } catch {}
  }, [applications]);

  const recordApplication = (job, status) => {
    setApplications((prev) => ({
      ...prev,
      [job.id]: {
        status,
        appliedAt: status === "submitted" ? Date.now() : prev[job.id]?.appliedAt,
        jobSnapshot: { id: job.id, title: job.title, company: job.company, source: job.source, url: job.url, applyUrl: job.applyUrl },
      },
    }));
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
            onBack={() => setCurrentStep("results")}
          />
        )}
      </main>
    </div>
  );
}
