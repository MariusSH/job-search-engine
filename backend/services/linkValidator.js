/**
 * linkValidator.js
 *
 * Checks whether a job listing URL is still active.
 *
 * Strategy (in order):
 *  1. HEAD request — fast, no body download
 *  2. If 200, GET and scan for expiry phrases in the HTML
 *  3. Detect redirects to homepages (means the listing is gone)
 *
 * Results are cached for 2 hours to avoid hammering portals.
 */

const axios = require("axios");
const { isSafeHttpUrl } = require("./safePath");

// Abort any redirect that leads off the public internet (localhost, LAN, file:).
function blockUnsafeRedirect(options) {
  if (!isSafeHttpUrl(`${options.protocol}//${options.hostname}/`)) {
    throw new Error("Redirect to a non-public address blocked");
  }
}

// In-memory cache: url → { status, checkedAt }
const cache = new Map();
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

// Phrases that appear on "job no longer available" pages
// English · French · German · Italian (Swiss national languages)
const EXPIRY_PHRASES = [
  // English
  "job no longer available",
  "this job has expired",
  "this position has been filled",
  "this listing is no longer active",
  "this job is no longer accepting applications",
  "job expired", "position filled",
  "no longer accepting",
  "posting has been removed",
  "job listing removed",
  "this role has been closed",
  // French (jobup.ch, WTTJ, France Travail)
  "offre expirée",
  "cette offre n'est plus disponible",
  "cette annonce a expiré",
  "poste pourvu",
  "offre clôturée",
  "candidature n'est plus acceptée",
  "offre n'est plus en ligne",
  "cette offre a été pourvue",
  // German (jobs.ch, JobScout24, Job-Room)
  "stelle nicht mehr verfügbar",
  "diese stelle ist nicht mehr",
  "stellenangebot abgelaufen",
  "die stelle wurde besetzt",
  "das stellenangebot ist nicht mehr aktiv",
  "stelle ist besetzt",
  "stellenangebot wurde entfernt",
  "bewerbungen werden nicht mehr",
  "angebot ist abgelaufen",
  "diese vakanz ist nicht mehr",
  "jobangebot abgelaufen",
  // Italian (Ticino, ICTjobs)
  "offerta scaduta",
  "posizione non più disponibile",
  "questa offerta non è più attiva",
  "posto occupato",
  // Dutch (Arbeitnow)
  "vacature is verlopen",
  "deze vacature is niet meer",
];

// Domains that indicate a redirect to a homepage (listing gone)
const HOME_REDIRECT_PATTERNS = [
  /^https?:\/\/(www\.)?indeed\.com\/?(\?.*)?$/,
  /^https?:\/\/(www\.)?linkedin\.com\/(home|login|feed)\/?/,
  /^https?:\/\/(www\.)?glassdoor\.com\/?(\?.*)?$/,
  /^https?:\/\/(www\.)?welcometothejungle\.com\/?(\?.*)?$/,
  /^https?:\/\/(www\.)?monster\.com\/?(\?.*)?$/,
  /^https?:\/\/(www\.)?adzuna\.com\/?(\?.*)?$/,
  /^https?:\/\/[^/]+\/?(\?.*)?$/, // Bare domain with no path = homepage
];

function isHomepageUrl(url) {
  try {
    const u = new URL(url);
    // No meaningful path = homepage
    if (u.pathname === "/" || u.pathname === "") return true;
    return HOME_REDIRECT_PATTERNS.some((re) => re.test(url));
  } catch {
    return false;
  }
}

function containsExpiryPhrase(html) {
  const lower = html.toLowerCase();
  return EXPIRY_PHRASES.some((phrase) => lower.includes(phrase));
}

/**
 * Check a single URL.
 * Returns: "active" | "expired" | "unknown"
 */
async function checkUrl(url) {
  if (!url) return "unknown";
  // Never probe localhost / the LAN / non-http schemes on the caller's behalf.
  if (!isSafeHttpUrl(url)) return "unknown";

  // Cache hit
  const cached = cache.get(url);
  if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) {
    return cached.status;
  }

  let status = "unknown";

  try {
    // Step 1 — HEAD request
    const headRes = await axios.head(url, {
      timeout: 8000,
      maxRedirects: 5,
      beforeRedirect: blockUnsafeRedirect,
      validateStatus: () => true,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; JobAI-LinkChecker/1.0; +https://github.com/jobai)",
      },
    });

    const finalUrl = headRes.request?.res?.responseUrl || url;

    if (headRes.status === 404 || headRes.status === 410) {
      status = "expired";
    } else if (headRes.status >= 500) {
      status = "unknown";
    } else if (isHomepageUrl(finalUrl)) {
      status = "expired"; // Redirected to homepage → listing gone
    } else if (headRes.status === 200 || headRes.status === 301 || headRes.status === 302) {
      // Step 2 — GET and scan content for expiry phrases
      const getRes = await axios.get(finalUrl, {
        timeout: 10000,
        maxRedirects: 5,
      beforeRedirect: blockUnsafeRedirect,
        validateStatus: () => true,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        // Only read first 50KB — enough to detect expiry messages
        responseType: "text",
        maxContentLength: 50000,
      }).catch(() => null);

      if (!getRes) {
        status = "unknown";
      } else if (isHomepageUrl(getRes.request?.res?.responseUrl || finalUrl)) {
        status = "expired";
      } else if (containsExpiryPhrase(getRes.data || "")) {
        status = "expired";
      } else {
        status = "active";
      }
    }
  } catch (err) {
    // Network error, timeout → mark as unknown rather than expired
    status = "unknown";
    console.warn(`[linkValidator] ${url}:`, err.message);
  }

  cache.set(url, { status, checkedAt: Date.now() });
  return status;
}

/**
 * Check multiple URLs in parallel (max 5 concurrent).
 * Returns: { [url]: "active" | "expired" | "unknown" }
 */
async function checkUrls(urls) {
  const unique = [...new Set(urls.filter(Boolean))];
  const results = {};

  // Batch in groups of 5
  for (let i = 0; i < unique.length; i += 5) {
    const batch = unique.slice(i, i + 5);
    const settled = await Promise.allSettled(
      batch.map((u) => checkUrl(u).then((s) => [u, s]))
    );
    settled.forEach((r) => {
      if (r.status === "fulfilled") results[r.value[0]] = r.value[1];
    });
  }

  return results;
}

/**
 * Get cached status without triggering a new check.
 */
function getCached(url) {
  const entry = cache.get(url);
  if (!entry) return null;
  if (Date.now() - entry.checkedAt > CACHE_TTL_MS) return null;
  return entry.status;
}

/**
 * Clear all cached results.
 */
function clearCache() {
  cache.clear();
}

module.exports = { checkUrl, checkUrls, getCached, clearCache };
