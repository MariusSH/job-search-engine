const express = require("express");
const {
  loginPortal,
  fetchJobAuthenticated,
  getPortalStatuses,
  revokeSession,
} = require("../services/portalSessionService");

const router = express.Router();

/**
 * GET /api/portals/status
 * Returns which portals have active sessions.
 */
router.get("/status", (req, res) => {
  res.json({ portals: getPortalStatuses() });
});

/**
 * POST /api/portals/login
 * Log in to a portal and store encrypted session cookies.
 *
 * Body: { portal: "glassdoor"|"welcometothejungle"|..., username, password }
 *
 * ⚠️  Credentials are used once to obtain cookies and are NEVER stored.
 */
router.post("/login", async (req, res) => {
  const { portal, username, password } = req.body;

  if (!portal || !username || !password) {
    return res.status(400).json({ error: "portal, username and password are required" });
  }

  try {
    const headless = process.env.BROWSER_HEADLESS !== "false";
    const result = await loginPortal(portal, { username, password }, headless);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

/**
 * POST /api/portals/fetch-job
 * Fetch a job page using the stored authenticated session.
 *
 * Body: { portal: "glassdoor"|"welcometothejungle"|..., jobUrl: "https://..." }
 *
 * Note: LinkedIn and Indeed are NOT supported. Both prohibit automated access
 * in their Terms of Service — see README "Excluded portals".
 */
router.post("/fetch-job", async (req, res) => {
  const { portal, jobUrl } = req.body;

  if (!portal || !jobUrl) {
    return res.status(400).json({ error: "portal and jobUrl are required" });
  }

  try {
    const headless = process.env.BROWSER_HEADLESS !== "false";
    const data = await fetchJobAuthenticated(portal, jobUrl, headless);
    res.json(data);
  } catch (err) {
    res.status(err.message.includes("No active session") ? 401 : 500).json({
      error: err.message,
    });
  }
});

/**
 * DELETE /api/portals/:portal/session
 * Revoke and delete a stored portal session.
 */
router.delete("/:portal/session", (req, res) => {
  revokeSession(req.params.portal);
  res.json({ success: true });
});

module.exports = router;
