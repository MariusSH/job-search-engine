const express = require("express");
const path = require("path");
const { suggestJobTitles, scoreJobFit, generateCoverLetter, adaptCV, rankJobs } = require("../services/claudeService");
const { searchAllPortals } = require("../services/multiPortalSearch");
const { searchSwissPortals, SWISS_PORTALS } = require("../services/swissPortalSearch");
const { checkUrls, checkUrl, getCached } = require("../services/linkValidator");
const { attachFallbackLinks, buildFallbackLinks } = require("../services/fallbackLinks");
const { cachePages, getCachedHtmlPath, getCachedScreenshotPath, getCachedMeta, isCached, cachePage, generateFallbackHtml } = require("../services/pageCache");

const router = express.Router();

// ── Swiss auto-detection ─────────────────────────────────────────────────────
const SWISS_KEYWORDS = [
  "switzerland","schweiz","suisse","svizzera",
  "zurich","zürich","zuerich","geneva","genève","geneve","genf",
  "bern","berne","basel","bâle","lausanne","lugano","lucerne","luzern",
  "winterthur","zug","thun","biel","bienne","st. gallen","st gallen",
  "fribourg","freiburg","neuchâtel","neuchatel","sion","sitten",
  "schaffhausen","aarau","solothurn","chur","frauenfeld",
  "romandie","vaud","aargau","graubünden","ticino","appenzell",
];

function isSwiss(location = "") {
  const l = location.toLowerCase();
  return SWISS_KEYWORDS.some((kw) => l.includes(kw));
}

function countBySource(jobs) {
  return jobs.reduce((acc, j) => {
    acc[j.source] = (acc[j.source] || 0) + 1;
    return acc;
  }, {});
}

// ── Routes ───────────────────────────────────────────────────────────────────

/**
 * GET /api/jobs/portals
 * Returns all available portals (global + Swiss) for the UI picker.
 */
router.get("/portals", (req, res) => {
  res.json({
    global: [
      // Global
      { id: "indeed",        name: "Indeed",                flag: "🌍", countries: ["global","usa","uk","france","germany","canada","netherlands","spain","italy","europe"], note: "Largest job site worldwide" },
      { id: "adzuna",        name: "Adzuna",                flag: "🌍", countries: ["global","uk","usa","germany","france","netherlands","italy","canada","europe"], note: "Aggregator, global coverage", requiresKey: true },
      { id: "linkedin",      name: "LinkedIn Jobs",         flag: "🌍", countries: ["global","usa","uk","france","germany","canada","netherlands","spain","italy","europe"], note: "Professional network" },
      { id: "remotive",      name: "Remotive",              flag: "🌍", countries: ["global"], note: "Remote-only jobs worldwide" },
      { id: "glassdoor",     name: "Glassdoor",             flag: "🌍", countries: ["global","usa","uk","germany","france","canada"], note: "Jobs + company reviews" },
      // Europe
      { id: "arbeitnow",    name: "Arbeitnow",             flag: "🇪🇺", countries: ["europe","germany"], note: "European & German market" },
      { id: "eurojobs",     name: "EuroJobs",              flag: "🇪🇺", countries: ["europe"], note: "Pan-European job board" },
      { id: "eures",        name: "EURES",                 flag: "🇪🇺", countries: ["europe"], note: "EU official job mobility portal" },
      // France
      { id: "francetravail",name: "France Travail",        flag: "🇫🇷", countries: ["france"], note: "French public employment service", requiresKey: true },
      { id: "wttj",         name: "Welcome to the Jungle", flag: "🇫🇷", countries: ["france","europe"], note: "Tech & startups, EU focus" },
      { id: "apec",         name: "APEC",                  flag: "🇫🇷", countries: ["france"], note: "French executive & management jobs" },
      // Germany
      { id: "stepstone",    name: "StepStone",             flag: "🇩🇪", countries: ["germany"], note: "Leading German job board" },
      { id: "xing",         name: "XING Jobs",             flag: "🇩🇪", countries: ["germany","europe"], note: "DACH professional network" },
      { id: "arbeitsagentur",name: "Arbeitsagentur",       flag: "🇩🇪", countries: ["germany"], note: "German federal employment agency" },
      // UK
      { id: "reed",         name: "Reed",                  flag: "🇬🇧", countries: ["uk"], note: "UK's top job site" },
      { id: "totaljobs",    name: "Totaljobs",             flag: "🇬🇧", countries: ["uk"], note: "Major UK job board" },
      { id: "cwjobs",       name: "CWJobs",                flag: "🇬🇧", countries: ["uk"], note: "UK tech & IT jobs" },
      // USA
      { id: "usajobs",      name: "USAJobs",               flag: "🇺🇸", countries: ["usa"], note: "US federal government jobs" },
      { id: "dice",         name: "Dice",                  flag: "🇺🇸", countries: ["usa"], note: "US tech jobs" },
      { id: "ziprecruiter",  name: "ZipRecruiter",         flag: "🇺🇸", countries: ["usa"], note: "US job marketplace" },
      // Canada
      { id: "jobbank",      name: "Job Bank",              flag: "🇨🇦", countries: ["canada"], note: "Canadian government job board" },
      { id: "workopolis",   name: "Workopolis",            flag: "🇨🇦", countries: ["canada"], note: "Canadian job search" },
      // Netherlands
      { id: "nationalevacaturebank", name: "Nationale Vacaturebank", flag: "🇳🇱", countries: ["netherlands"], note: "Largest Dutch job board" },
      { id: "werkennl",     name: "Werk.nl",               flag: "🇳🇱", countries: ["netherlands"], note: "Dutch government job portal" },
      // Spain
      { id: "infojobs",     name: "InfoJobs",              flag: "🇪🇸", countries: ["spain"], note: "Spain's leading job site" },
      { id: "empleate",     name: "Empléate",              flag: "🇪🇸", countries: ["spain"], note: "Spanish public employment" },
      // Italy
      { id: "subito",       name: "Subito Lavoro",         flag: "🇮🇹", countries: ["italy"], note: "Popular Italian job board" },
      { id: "monster_it",   name: "Monster Italy",         flag: "🇮🇹", countries: ["italy"], note: "Monster for the Italian market" },
    ],
    switzerland: SWISS_PORTALS,
    // Country metadata for the UI picker
    countries: [
      { id: "global",      label: "Global",       flag: "🌍" },
      { id: "europe",      label: "Europe",       flag: "🇪🇺" },
      { id: "switzerland", label: "Switzerland",   flag: "🇨🇭" },
      { id: "france",      label: "France",        flag: "🇫🇷" },
      { id: "germany",     label: "Germany",       flag: "🇩🇪" },
      { id: "uk",          label: "United Kingdom", flag: "🇬🇧" },
      { id: "usa",         label: "United States",  flag: "🇺🇸" },
      { id: "canada",      label: "Canada",         flag: "🇨🇦" },
      { id: "netherlands",  label: "Netherlands",   flag: "🇳🇱" },
      { id: "spain",       label: "Spain",          flag: "🇪🇸" },
      { id: "italy",       label: "Italy",          flag: "🇮🇹" },
    ],
  });
});

/**
 * POST /api/jobs/suggest-titles
 */
router.post("/suggest-titles", async (req, res) => {
  const { cvData, userInterests = [] } = req.body;
  if (!cvData)
    return res.status(400).json({ error: "cvData is required" });
  try {
    const suggestions = await suggestJobTitles(cvData, userInterests);
    res.json({ suggestions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/jobs/search
 *
 * Searches global + Swiss portals in parallel.
 * Swiss portals are added automatically when location is in Switzerland.
 * Results are ranked by CV fit; links are validated in the background.
 *
 * Body: {
 *   jobTitles: string[],
 *   location:  string,
 *   cvData:    object,
 *   portals?:  string[],       // global portal ids
 *   swissPortals?: string[],   // swiss portal ids — auto-populated if Swiss location
 * }
 */
router.post("/search", async (req, res) => {
  const { jobTitles, location, cvData, portals, swissPortals } = req.body;
  if (!jobTitles?.length)
    return res.status(400).json({ error: "jobTitles array is required" });

  const useSwiss = isSwiss(location) || (swissPortals && swissPortals.length > 0);

  try {
    const [globalResults, swissResults] = await Promise.all([
      searchAllPortals(
        jobTitles, location,
        portals || ["indeed", "adzuna", "remotive", "arbeitnow", "wttj"]
      ),
      useSwiss
        ? searchSwissPortals(
            jobTitles, location,
            swissPortals || ["jobsch", "jobup", "jobscout24", "jobroom", "swissdev", "ictjobs", "adzunach"]
          )
        : Promise.resolve([]),
    ]);

    // Merge — Swiss results first (higher relevance), then global; deduplicate
    const seen = new Set();
    const raw = [...swissResults, ...globalResults].filter((j) => {
      const key = `${(j.title||"").toLowerCase().slice(0,40)}|${(j.company||"").toLowerCase().slice(0,30)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // Rank by CV fit
    let ranked = raw;
    if (cvData && raw.length > 0) ranked = await rankJobs(raw, cvData);

    // Attach cached link statuses + fallback chain URLs
    ranked = attachFallbackLinks(
      ranked.map((j) => ({ ...j, linkStatus: getCached(j.url) || "pending" }))
    );

    res.json({
      jobs: ranked,
      totalFound: raw.length,
      swissPortalsUsed: useSwiss,
      portalBreakdown: countBySource(ranked),
    });

    // Background tasks (fire & forget)
    const urls = ranked.map((j) => j.url).filter(Boolean);
    if (urls.length) checkUrls(urls).catch(() => {});

    // Cache full pages in background — highest scored jobs first
    const toCacheJobs = ranked
      .filter((j) => j.url && j.id)
      .slice(0, 15); // top 15 only
    if (toCacheJobs.length) {
      cachePages(toCacheJobs).catch((e) =>
        console.warn("[bg page cache]", e.message)
      );
    }
  } catch (err) {
    res.status(500).json({ error: "Job search failed: " + err.message });
  }
});

/**
 * POST /api/jobs/check-links
 * Batch link health check.
 * Body: { urls: string[] }
 */
router.post("/check-links", async (req, res) => {
  const { urls } = req.body;
  if (!Array.isArray(urls) || !urls.length)
    return res.status(400).json({ error: "urls array is required" });
  if (urls.length > 50)
    return res.status(400).json({ error: "Maximum 50 URLs per request" });
  try {
    const results = await checkUrls(urls);
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/jobs/:jobId/cached-page
 *
 * Serve the cached full-page HTML of a job listing.
 *
 * This is the ONLY reliable way to view the original offer — it was fetched
 * at search time and is always available from our server, even after the
 * original portal URL expires.
 *
 * ?print=1  — injects a print stylesheet + auto-triggers window.print()
 *             so the user can Save as PDF via the browser print dialog
 */
router.get("/:jobId/cached-page", (req, res) => {
  const { jobId } = req.params;
  const print = req.query.print === "1";
  const htmlPath = getCachedHtmlPath(jobId);
  const meta = getCachedMeta(jobId);

  let html;

  if (htmlPath) {
    html = require("fs").readFileSync(htmlPath, "utf8");
  } else if (meta) {
    // Render a clean, readable fallback from stored API data
    html = generateFallbackHtml(meta);
  } else {
    return res.status(404).send(`
      <!DOCTYPE html><html><body style="font-family:sans-serif;padding:40px;color:#333">
        <h2>Offer not cached yet</h2>
        <p>Run a search first — pages are cached automatically in the background.</p>
      </body></html>`);
  }

  // Inject print support when ?print=1
  if (print) {
    const printCss = `<style>@media print{.jobai-banner{display:none!important}}body{margin:0}</style>`;
    const printJs  = `<script>window.onload=function(){window.print();}</script>`;
    html = html.replace("</head>", `${printCss}${printJs}</head>`);
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-JobAI-Source", meta?.source || "cache");
  res.setHeader("X-JobAI-Fetched", meta?.fetchedAt || "");
  res.send(html);
});

/**
 * GET /api/jobs/:jobId/screenshot
 * Serve the cached screenshot of the job listing page.
 */
router.get("/:jobId/screenshot", (req, res) => {
  const screenshotPath = getCachedScreenshotPath(req.params.jobId);
  if (!screenshotPath) {
    return res.status(404).json({ error: "Screenshot not available", cached: false });
  }
  res.setHeader("Content-Type", "image/png");
  res.sendFile(screenshotPath);
});

/**
 * GET /api/jobs/:jobId/cache-status
 * Check if a job's page has been cached and return metadata.
 */
router.get("/:jobId/cache-status", (req, res) => {
  const meta = getCachedMeta(req.params.jobId);
  if (!meta) {
    return res.json({ cached: false });
  }
  res.json({
    cached: true,
    fetchedAt:     meta.fetchedAt,
    fallback:      meta.fallback || false,
    hasScreenshot: meta.hasScreenshot || false,
    source:        meta.source,
    url:           meta.url,
  });
});

/**
 * POST /api/jobs/:jobId/cache-now
 * Manually trigger page caching for a specific job.
 * Body: { url, title, company, source, ... } — full job object
 */
router.post("/:jobId/cache-now", async (req, res) => {
  const job = { ...req.body, id: req.params.jobId };
  if (!job.url) return res.status(400).json({ error: "url is required" });
  try {
    const result = await cachePage(job);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/jobs/fallback-links
 */
router.post("/fallback-links", (req, res) => {
  const { job } = req.body;
  if (!job) return res.status(400).json({ error: "job is required" });
  res.json({ fallbackLinks: buildFallbackLinks(job) });
});

/**
 * GET /api/jobs/check-link?url=...
 * Single URL on-demand recheck.
 */
router.get("/check-link", async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: "url query param required" });
  try {
    const status = await checkUrl(url);
    res.json({ url, status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/jobs/score
 */
router.post("/score", async (req, res) => {
  const { cvData, job } = req.body;
  if (!cvData || !job)
    return res.status(400).json({ error: "cvData and job are required" });
  try {
    res.json(await scoreJobFit(cvData, job));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/jobs/generate-materials
 */
router.post("/generate-materials", async (req, res) => {
  const { cvData, job } = req.body;
  if (!cvData || !job)
    return res.status(400).json({ error: "cvData and job are required" });
  try {
    const [coverLetter, adaptedCVResult] = await Promise.all([
      generateCoverLetter(cvData, job),
      adaptCV(cvData, job),
    ]);
    res.json({
      coverLetter,
      adaptedCV:  adaptedCVResult.adaptedCV,
      skillsReordered: adaptedCVResult.skillsReordered,
      cvChanges:  adaptedCVResult.changes,
      jobTitle:   job.title,
      company:    job.company,
    });
  } catch (err) {
    res.status(500).json({ error: "Material generation failed: " + err.message });
  }
});

module.exports = router;
