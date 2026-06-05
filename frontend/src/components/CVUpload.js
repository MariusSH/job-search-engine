import React, { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import axios from "axios";
import toast from "react-hot-toast";

const API = process.env.REACT_APP_API_URL || "";

export default function CVUpload({ onUploaded }) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setUploading(true);
    const formData = new FormData();
    formData.append("cv", file);

    try {
      // Fast upload: text extraction + heuristic basics only, no AI parse
      const { data } = await axios.post(`${API}/api/cv/upload?skipParse=1`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("CV uploaded — analyzing in background");

      // Kick off AI parse in parallel (do NOT await — pass the Promise up)
      const parsePromise = axios
        .post(`${API}/api/cv/parse`, { rawText: data.rawText })
        .then((r) => r.data.parsedCV)
        .catch((err) => {
          console.error("Background parse failed", err);
          toast.error("CV analysis failed: " + (err.response?.data?.error || err.message));
          return null;
        });

      // Move on instantly with heuristic data + the in-flight parse promise
      onUploaded({
        parsedCV: data.parsedCV,
        rawText: data.rawText,
        rawHtml: data.rawHtml || null,
        fileId: data.fileId,
        parsePromise,
      });
    } catch (err) {
      toast.error(err.response?.data?.error || "Upload failed");
    } finally {
      setUploading(false);
    }
  }, [onUploaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"], "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"], "text/plain": [".txt"] },
    maxFiles: 1,
    disabled: uploading,
  });

  return (
    <div className="card">
      <h2 className="card-title">Upload Your CV</h2>
      <p className="card-subtitle">
        We'll extract the text instantly and analyze it in the background while you set your preferences.
      </p>

      <div
        {...getRootProps()}
        style={{
          border: `2px dashed ${isDragActive ? "var(--accent)" : "var(--border)"}`,
          borderRadius: "var(--radius-lg)",
          padding: "60px 40px",
          textAlign: "center",
          cursor: uploading ? "not-allowed" : "pointer",
          background: isDragActive ? "var(--accent-glow)" : "var(--bg-elevated)",
          transition: "all 0.2s",
        }}
      >
        <input {...getInputProps()} />
        {uploading ? (
          <div className="flex flex-col items-center gap-3">
            <div className="spinner" style={{ width: 32, height: 32 }} />
            <p style={{ color: "var(--text-secondary)" }}>Uploading…</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <span style={{ fontSize: 48 }}>📄</span>
            <p style={{ fontFamily: "Syne, sans-serif", fontWeight: 600, fontSize: 16 }}>
              {isDragActive ? "Drop your CV here" : "Drag & drop your CV"}
            </p>
            <p className="text-sm text-muted">or click to browse — PDF, DOCX, TXT</p>
          </div>
        )}
      </div>
    </div>
  );
}
