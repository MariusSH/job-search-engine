const express = require("express");
const portalHealth = require("../services/portalHealth");

const router = express.Router();
const SERVER_START = new Date().toISOString();

/**
 * GET /api/portals/health
 * Per-portal live stats: success rate, last success, avg latency, last error.
 * Process-local — resets on server restart.
 *
 * Note: there is intentionally no portal login / authenticated scraping. Job
 * data only comes from official or public APIs — see README "Engineering decisions".
 */
router.get("/health", (req, res) => {
  res.json({ portals: portalHealth.snapshot(), serverStartedAt: SERVER_START });
});

module.exports = router;
