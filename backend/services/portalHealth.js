/**
 * portalHealth.js
 *
 * In-memory tracker for per-portal call stats. Backs the /api/portals/health
 * endpoint and the UI status dashboard.
 *
 * Stats are intentionally process-local (resets on restart) — the goal is a
 * live "what's working right now" signal, not historical analytics. For
 * historical tracking, persist these to a real metrics store (Prometheus,
 * Datadog, …) — out of scope for this project.
 */

const stats = new Map(); // portalId -> { calls, successes, failures, lastSuccessAt, lastFailureAt, lastError, totalLatencyMs, totalResults }

function _get(portalId) {
  if (!stats.has(portalId)) {
    stats.set(portalId, {
      calls: 0,
      successes: 0,
      failures: 0,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      totalLatencyMs: 0,
      totalResults: 0,
    });
  }
  return stats.get(portalId);
}

/**
 * Wrap a portal-adapter call: record latency, success/failure, result count.
 * Returns the adapter's resolved value unchanged.
 *
 *   await track("jobs.ch", () => searchJobsCh(...))
 */
async function track(portalId, fn) {
  const s = _get(portalId);
  s.calls++;
  const t0 = Date.now();
  try {
    const out = await fn();
    const dt = Date.now() - t0;
    s.totalLatencyMs += dt;
    s.successes++;
    s.lastSuccessAt = Date.now();
    s.totalResults += Array.isArray(out) ? out.length : 0;
    return out;
  } catch (err) {
    const dt = Date.now() - t0;
    s.totalLatencyMs += dt;
    s.failures++;
    s.lastFailureAt = Date.now();
    s.lastError = (err && err.message) ? err.message.slice(0, 200) : "unknown error";
    throw err;
  }
}

/**
 * Snapshot all known portal stats, sorted by portal id.
 * Returns an array suitable for direct JSON serialisation.
 */
function snapshot() {
  return Array.from(stats.entries())
    .map(([portalId, s]) => {
      const successRate = s.calls > 0 ? s.successes / s.calls : null;
      const avgLatencyMs = s.calls > 0 ? Math.round(s.totalLatencyMs / s.calls) : null;
      const avgResults   = s.successes > 0 ? +(s.totalResults / s.successes).toFixed(1) : null;
      let health = "unknown";
      if (s.calls > 0) {
        if (s.failures === s.calls) health = "down";
        else if (s.lastFailureAt && s.lastSuccessAt && s.lastFailureAt > s.lastSuccessAt) health = "degraded";
        else if (successRate >= 0.9) health = "ok";
        else if (successRate >= 0.5) health = "degraded";
        else health = "down";
      }
      return {
        portalId,
        health,
        calls: s.calls,
        successes: s.successes,
        failures: s.failures,
        successRate,
        avgLatencyMs,
        avgResults,
        lastSuccessAt: s.lastSuccessAt,
        lastFailureAt: s.lastFailureAt,
        lastError: s.lastError,
      };
    })
    .sort((a, b) => a.portalId.localeCompare(b.portalId));
}

function reset() {
  stats.clear();
}

module.exports = { track, snapshot, reset };
