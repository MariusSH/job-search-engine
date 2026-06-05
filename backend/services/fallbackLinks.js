/**
 * fallbackLinks.js
 *
 * Builds a 5-step fallback chain so a user can always access the original
 * job offer content, even when the primary portal URL has expired.
 *
 * Chain (tried in order):
 *  1. Original portal URL     — direct link, may require login or be expired
 *  2. Google Cache            — Google's cached copy, usually 1–3 weeks fresh
 *  3. Wayback Machine         — web.archive.org snapshot
 *  4. Portal search           — pre-filled search on the source portal
 *  5. Company careers page    — employer's own careers site
 *
 * All URLs are generated from fields already stored on the job object —
 * no extra API calls needed.
 */

// ── Portal search URL builders ────────────────────────────────────────────

const PORTAL_SEARCH_BUILDERS = {
  "jobs.ch": (title, company) =>
    `https://www.jobs.ch/en/vacancies/?term=${enc(title)}+${enc(company)}`,
  "jobup.ch": (title, company) =>
    `https://www.jobup.ch/en/jobs/?term=${enc(title)}+${enc(company)}`,
  jobscout24: (title, company) =>
    `https://www.jobscout24.ch/en/jobs?q=${enc(title)}+${enc(company)}`,
  "job-room": (title, company) =>
    `https://www.job-room.ch/job-search?keywords=${enc(title)}&company=${enc(company)}`,
  swissdevjobs: (title) =>
    `https://swissdevjobs.ch/jobs?search=${enc(title)}`,
  "ictjobs.ch": (title, company) =>
    `https://www.ictjobs.ch/offres?q=${enc(title)}+${enc(company)}`,
  xing: (title, company) =>
    `https://www.xing.com/jobs/search?keywords=${enc(title)}+${enc(company)}`,
  "topjobs.ch": (title, company) =>
    `https://www.topjobs.ch/jobsuche?q=${enc(title)}+${enc(company)}`,
  "ostjob.ch": (title) =>
    `https://www.ostjob.ch/jobs?term=${enc(title)}`,
  "jobtic.ch": (title, company) =>
    `https://www.jobtic.ch/jobs?q=${enc(title)}+${enc(company)}`,
  "financejobs.ch": (title, company) =>
    `https://www.financejobs.ch/jobs?q=${enc(title)}+${enc(company)}`,
  "pharmajobs.ch": (title, company) =>
    `https://www.pharmajobs.ch/jobs?q=${enc(title)}+${enc(company)}`,
  indeed: (title, company, location) =>
    `https://www.indeed.com/jobs?q=${enc(title)}+${enc(company)}&l=${enc(location || "")}`,
  adzuna: (title, location) =>
    `https://www.adzuna.com/search?q=${enc(title)}&loc=${enc(location || "")}`,
  remotive: (title) =>
    `https://remotive.com/remote-jobs?search=${enc(title)}`,
  arbeitnow: (title) =>
    `https://www.arbeitnow.com/?search=${enc(title)}`,
  "france travail": (title) =>
    `https://candidat.francetravail.fr/offres/recherche?motsCles=${enc(title)}`,
  "welcome to the jungle": (title, company) =>
    `https://www.welcometothejungle.com/en/jobs?query=${enc(title)}+${enc(company)}`,
};

// ── Company careers page heuristics ───────────────────────────────────────

/**
 * Attempt to build a direct company careers page URL.
 * Heuristic: most companies use /careers, /jobs, or /en/careers.
 * Falls back to a Google search for "[company] careers" if unknown.
 */
function buildCompanyCareersUrl(company) {
  // Known major Swiss companies
  const KNOWN = {
    "zurich insurance": "https://www.zurich.com/en/careers",
    "swiss re":         "https://www.swissre.com/careers.html",
    ubs:                "https://www.ubs.com/global/en/careers.html",
    "julius baer":      "https://www.juliusbaer.com/en/career/",
    "credit suisse":    "https://careers.credit-suisse.com",
    abb:                "https://careers.abb/global/en",
    novartis:           "https://www.novartis.com/careers",
    roche:              "https://www.roche.com/careers",
    nestle:             "https://www.nestle.com/jobs",
    lonza:              "https://www.lonza.com/careers",
    syngenta:           "https://www.syngenta.com/en/careers",
    adecco:             "https://www.adecco.com/en-us/candidates/",
    swisscom:           "https://www.swisscom.ch/en/about/jobs.html",
    postfinance:        "https://www.postfinance.ch/en/career.html",
    "swiss post":       "https://www.post.ch/en/about-us/jobs-and-careers",
    sbb:                "https://company.sbb.ch/en/jobs-and-careers.html",
    "google switzerland": "https://careers.google.com/locations/zurich/",
    amazon:             "https://amazon.jobs",
    microsoft:          "https://careers.microsoft.com",
    "eth zürich":       "https://jobs.ethz.ch",
    epfl:               "https://www.epfl.ch/jobs/",
    "university of zurich": "https://www.uzh.ch/en/explore/jobs.html",
  };

  const key = (company || "").toLowerCase().trim();
  for (const [k, url] of Object.entries(KNOWN)) {
    if (key.includes(k) || k.includes(key)) return url;
  }

  // Fallback: Google search
  return `https://www.google.com/search?q=${enc(company + " careers jobs")}`;
}

function enc(s) {
  return encodeURIComponent((s || "").trim());
}

// ── Core builder ──────────────────────────────────────────────────────────

/**
 * Build the full fallback chain for a job.
 *
 * @param {object} job — normalised job object
 * @returns {object} fallbackLinks — attached to the job as job.fallbackLinks
 *
 * Shape:
 * {
 *   original:    { url, label }
 *   googleCache: { url, label }
 *   wayback:     { url, label }
 *   portalSearch:{ url, label }
 *   companyCareers:{ url, label }
 * }
 */
function buildFallbackLinks(job) {
  const { title = "", company = "", location = "", url = "", source = "" } = job;

  const portalKey = source.toLowerCase()
    .replace("adzuna ch", "adzuna")
    .replace("job-room (arbeit.swiss)", "job-room")
    .replace("swissdevjobs", "swissdevjobs")
    .replace("jobscout24", "jobscout24")
    .trim();

  const searchBuilder =
    PORTAL_SEARCH_BUILDERS[portalKey] ||
    PORTAL_SEARCH_BUILDERS[portalKey.split(".")[0]] ||
    null;

  const portalSearchUrl = searchBuilder
    ? searchBuilder(title, company, location)
    : `https://www.google.com/search?q=${enc(`"${title}" "${company}" job site:${extractDomain(url)}`)}`;

  return {
    original: {
      url,
      label: `Open on ${source}`,
      note: "May require login or have expired",
    },
    googleCache: {
      url: url
        ? `https://webcache.googleusercontent.com/search?q=cache:${encodeURIComponent(url)}`
        : null,
      label: "Google Cache",
      note: "Google's cached copy — usually 1–3 weeks fresh",
    },
    wayback: {
      url: url
        ? `https://web.archive.org/web/*/${encodeURIComponent(url)}`
        : null,
      label: "Wayback Machine",
      note: "Archive.org snapshot — may be available even after expiry",
    },
    portalSearch: {
      url: portalSearchUrl,
      label: `Search "${title}" on ${source}`,
      note: "Pre-filled search — finds this role if still active, or similar open roles",
    },
    companyCareers: {
      url: buildCompanyCareersUrl(company),
      label: `${company} careers page`,
      note: "Employer's own jobs portal — check for the same or equivalent role",
    },
  };
}

/**
 * Attach fallback links to an array of job objects.
 * Call this after ranking so it runs once on the final list.
 */
function attachFallbackLinks(jobs) {
  return jobs.map((job) => ({
    ...job,
    fallbackLinks: buildFallbackLinks(job),
  }));
}

function extractDomain(url) {
  try { return new URL(url).hostname; } catch { return ""; }
}

module.exports = { buildFallbackLinks, attachFallbackLinks };
