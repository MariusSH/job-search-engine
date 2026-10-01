require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const rateLimit = require("express-rate-limit");

const cvRoutes = require("./routes/cv");
const jobRoutes = require("./routes/jobs");
const applicationRoutes = require("./routes/applications");
const documentRoutes = require("./routes/documents");
const portalRoutes = require("./routes/portals");

const app = express();
const PORT = process.env.PORT || 3001;

// Ensure upload/output directories exist
["uploads", "outputs"].forEach((dir) => {
  const fullPath = path.join(__dirname, dir);
  if (!fs.existsSync(fullPath)) fs.mkdirSync(fullPath, { recursive: true });
});

// Middleware
app.use(cors({ origin: "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: { error: "Too many requests, please try again later." },
  // The portal health panel polls these every few seconds — counting them would
  // exhaust the budget within minutes and 429 every real request.
  skip: (req) => req.method === "GET" && /^\/portals\/(health|status)\/?$/.test(req.path),
});
app.use("/api/", limiter);

// Cached third-party pages must only be served via /api/jobs/:id/cached-page,
// which sandboxes them with a CSP. Never serve them raw from the static dir.
app.use(["/outputs/page-cache", "/api/outputs/page-cache"], (req, res) => res.status(404).end());

// Serve uploaded/generated files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/outputs", express.static(path.join(__dirname, "outputs")));
// Also serve under /api/ for CRA proxy compatibility
app.use("/api/outputs", express.static(path.join(__dirname, "outputs")));
app.use("/api/uploads", express.static(path.join(__dirname, "uploads")));

// Routes
app.use("/api/cv", cvRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/applications", applicationRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/portals", portalRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error("Server error:", err);
  res.status(err.status || 500).json({
    error: err.message || "Internal server error",
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Job Search Engine API running on http://localhost:${PORT}`);
  console.log(`📁 Uploads: ${path.join(__dirname, "uploads")}`);
  console.log(`📄 Outputs: ${path.join(__dirname, "outputs")}`);
});

module.exports = app;
