const express = require("express");
const { autoFillApplication } = require("../services/applicationService");
const { isSafeHttpUrl } = require("../services/safePath");

const router = express.Router();

// In-memory store for pending applications (use Redis/DB in production)
const pendingApplications = new Map();

/**
 * POST /api/applications/auto-fill
 * Start auto-filling an application on an external portal
 */
router.post("/auto-fill", async (req, res) => {
  const { job, cvData, coverLetter } = req.body;

  if (!job || !cvData || !coverLetter) {
    return res.status(400).json({
      error: "job, cvData, and coverLetter are required",
    });
  }

  if (!job.applyUrl) {
    return res.status(400).json({
      error: "Job must have an applyUrl to auto-fill",
    });
  }

  // The browser fills this page with the user's personal data — only ever open
  // public http(s) URLs, never file://, localhost or the LAN.
  if (!isSafeHttpUrl(job.applyUrl)) {
    return res.status(400).json({ error: "applyUrl must be a public http(s) link" });
  }

  try {
    const headless = process.env.BROWSER_HEADLESS === "true";
    const result = await autoFillApplication(job, cvData, coverLetter, { headless });

    // Store browser/page reference for later submission
    if (result.browser && result.page) {
      const applicationId = `app_${Date.now()}`;
      pendingApplications.set(applicationId, {
        browser: result.browser,
        page: result.page,
        job,
        timestamp: Date.now(),
      });

      // Clean up sensitive refs from response
      const { browser, page, ...responseResult } = result;
      res.json({ ...responseResult, applicationId });
    } else {
      res.json(result);
    }
  } catch (err) {
    res.status(500).json({
      error: "Auto-fill failed: " + err.message,
    });
  }
});

/**
 * POST /api/applications/confirm-submit/:applicationId
 * User confirmed — proceed to submit the pre-filled application
 */
router.post("/confirm-submit/:applicationId", async (req, res) => {
  const { applicationId } = req.params;
  const pending = pendingApplications.get(applicationId);

  if (!pending) {
    return res.status(404).json({
      error: "Application session not found or expired",
    });
  }

  try {
    const { submitApplication } = require("../services/applicationService");
    const result = await submitApplication(
      pending.browser,
      pending.page,
      pending.job
    );
    pendingApplications.delete(applicationId);
    res.json(result);
  } catch (err) {
    pendingApplications.delete(applicationId);
    res.status(500).json({ error: "Submission failed: " + err.message });
  }
});

/**
 * DELETE /api/applications/cancel/:applicationId
 * Cancel a pending application (close browser)
 */
router.delete("/cancel/:applicationId", async (req, res) => {
  const pending = pendingApplications.get(req.params.applicationId);
  if (pending) {
    await pending.browser.close().catch(() => {});
    pendingApplications.delete(req.params.applicationId);
  }
  res.json({ success: true });
});

// Clean up stale sessions (older than 10 minutes)
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [id, app] of pendingApplications.entries()) {
    if (app.timestamp < cutoff) {
      app.browser.close().catch(() => {});
      pendingApplications.delete(id);
    }
  }
}, 60 * 1000);

module.exports = router;
