/**
 * swissPortalSearch.js
 *
 * Switzerland-specific job portal adapters.
 *
 * Portal map:
 * ┌──────────────────────┬─────────────────────────────────┬───────────────────────────────────┐
 * │ Portal               │ Coverage                        │ Access method                     │
 * ├──────────────────────┼─────────────────────────────────┼───────────────────────────────────┤
 * │ jobs.ch              │ German CH, largest portal       │ Internal JSON API (public)         │
 * │ jobup.ch             │ French CH (Romandie)            │ Same JobCloud API                  │
 * │ JobScout24           │ Aggregator, all CH              │ Internal search API                │
 * │ Job-Room / arbeit.ch │ Government / RAV listings       │ Official REST API (public)         │
 * │ SwissDevJobs         │ Tech / IT, all CH               │ Public JSON API                    │
 * │ ICTjobs.ch           │ ICT sector, all CH              │ Internal search endpoint           │
 * │ Adzuna CH            │ Global aggregator, CH slice     │ Official API (free key)            │
 * └──────────────────────┴─────────────────────────────────┴───────────────────────────────────┘
 *
 * All adapters return the same normalised shape as multiPortalSearch.js
 */

const axios = require("axios");
const portalHealth = require("./portalHealth");

// ── Shared headers ─────────────────────────────────────────────────────────
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "application/json, text/html",
  "Accept-Language": "en-US,en;q=0.9,de;q=0.8,fr;q=0.7",
};

function get(url, params = {}, extraHeaders = {}, timeout = 9000) {
  return axios
    .get(url, { params, headers: { ...HEADERS, ...extraHeaders }, timeout })
    .then((r) => r.data)
    .catch((e) => {
      console.warn(`[swiss] GET ${url} → ${e.message}`);
      return null;
    });
}

function toISO(raw) {
  if (!raw) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return new Date(raw).toISOString();
  const now = Date.now();
  const m = String(raw).match(/(\d+)\s*(hour|stunde|jour|heure|giorno|day|week|woche|semaine|month|monat|mois)/i);
  if (m) {
    const n = parseInt(m[1]);
    const unit = m[2].toLowerCase();
    const msMap = {
      hour: 36e5, stunde: 36e5, heure: 36e5,
      day: 864e5, jour: 864e5, giorno: 864e5,
      week: 6048e5, woche: 6048e5, semaine: 6048e5,
      month: 2592e6, monat: 2592e6, mois: 2592e6,
    };
    return new Date(now - n * (msMap[unit] || 864e5)).toISOString();
  }
  if (/today|heute|aujourd'hui|oggi/i.test(raw)) return new Date().toISOString();
  try { return new Date(raw).toISOString(); } catch { return new Date().toISOString(); }
}

function stripHtml(html = "") {
  return html.replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
}

// ── 1. jobs.ch (German Switzerland) ─────────────────────────────────────────
// Largest Swiss portal. JobCloud's public search API.
// Endpoint updated 2026-06-24 — the old /api/jobsearch/v1/listings now returns 404.

async function searchJobsCh(query, location) {
  // Empty location returns broader Swiss-wide results (179 vs 8 for "Switzerland"),
  // because the "Switzerland" location filter on jobs.ch is exact-match on a country
  // tag rather than a Swiss-wide flag.
  const data = await get(
    "https://www.jobs.ch/api/v1/public/search",
    {
      query:    query,
      location: location || "",
      rows:     20,
    },
    { Referer: "https://www.jobs.ch/" }
  );

  if (!data?.documents) return [];

  return data.documents.map((j) => {
    const detailUrl =
      j._links?.detail_en?.href ||
      j._links?.detail_de?.href ||
      j._links?.detail_fr?.href ||
      `https://www.jobs.ch/en/vacancies/detail/${j.slug || j.job_id}/`;
    const grade = (j.tags || []).find((t) => t.type === "employment_grade");
    return {
      id:              `jobsch_${j.job_id || j.slug}`,
      title:           j.title,
      company:         j.company_name || (j.company_slug ? j.company_slug.split("-").slice(1).join(" ") : ""),
      location:        j.location?.city || location || "Switzerland",
      remote:          /remote|homeoffice|home office/i.test(j.preview || "") ? "Remote possible" : null,
      salary:          null,
      description:     stripHtml(j.preview || j.body || "").slice(0, 800),
      responsibilities:[],
      requirements:    [],
      skills:          [],
      postedAt:        j.age != null ? new Date(Date.now() - j.age * 864e5).toISOString() : toISO(j.publication_date),
      url:             detailUrl,
      applyUrl:        detailUrl,
      source:          "jobs.ch",
      sourceId:        String(j.job_id || j.slug),
      workload:        grade ? `${grade.value_min}–${grade.value_max}%` : null,
    };
  });
}

// ── 2. jobup.ch (French Switzerland — Romandie) ──────────────────────────────
// Same JobCloud backend as jobs.ch, different endpoint.

async function searchJobupCh(query, location) {
  // jobup.ch is the French-language sister of jobs.ch (same JobCloud backend, Romandie-focused
  // editorial coverage). Fire it for any Swiss-context search — its index includes German Swiss
  // jobs too. Only suppress when the user explicitly searches a non-Swiss location.
  const loc = (location || "").toLowerCase();
  const swissContext = !loc || /switzerland|schweiz|suisse|svizzera|gen[èe]ve|geneva|lausanne|vaud|fribourg|neuch[âa]tel|valais|jura|romandie|z[üu]rich|bern|basel|lugano|luzern|lucerne|winterthur|zug|st\.?\s*gallen|chur|ticino|aargau/i.test(loc);
  if (!swissContext) return [];

  // jobup.ch doesn't support an "OR" query operator — passing the joined
  // multi-title query returns 0–3 results vs ~14 for a single term.
  // Strip OR-joining and use the first title only (broader recall).
  const singleTitle = (query.split(/\s+or\s+/i)[0] || "").trim();
  // Empty location returns the broadest Swiss-wide result set (107 vs 0 for the
  // old "Suisse romande" default), so prefer empty over a forced fallback.
  const data = await get(
    "https://www.jobup.ch/api/v1/public/search",
    {
      query:    singleTitle,
      location: location || "",
      rows:     20,
    },
    { Referer: "https://www.jobup.ch/" }
  );

  if (!data?.documents) return [];

  return data.documents.map((j) => {
    const detailUrl =
      j._links?.detail_fr?.href ||
      j._links?.detail_en?.href ||
      j._links?.detail_de?.href ||
      `https://www.jobup.ch/en/jobs/detail/${j.slug || j.job_id}/`;
    const grade = (j.tags || []).find((t) => t.type === "employment_grade");
    return {
      id:              `jobup_${j.job_id || j.slug}`,
      title:           j.title,
      company:         j.company_name || (j.company_slug ? j.company_slug.split("-").slice(1).join(" ") : ""),
      location:        j.location?.city || location || "Suisse romande",
      remote:          /remote|télétravail|home office/i.test(j.preview || "") ? "Remote possible" : null,
      salary:          null,
      description:     stripHtml(j.preview || j.body || "").slice(0, 800),
      responsibilities:[],
      requirements:    [],
      skills:          [],
      postedAt:        j.age != null ? new Date(Date.now() - j.age * 864e5).toISOString() : toISO(j.publication_date),
      url:             detailUrl,
      applyUrl:        detailUrl,
      source:          "jobup.ch",
      sourceId:        String(j.job_id || j.slug),
      workload:        grade ? `${grade.value_min}–${grade.value_max}%` : null,
    };
  });
}

// ── 3. JobScout24.ch ──────────────────────────────────────────────────────────
// Major Swiss aggregator. 600k monthly visits, 63k job ads.

async function searchJobScout24(query, location) {
  const data = await get(
    "https://www.jobscout24.ch/api/jobsearch/v2/listings",
    {
      q:        query,
      location: location || "",
      rows:     20,
      lang:     "en",
    },
    { Referer: "https://www.jobscout24.ch/" }
  );

  if (!data?.results && !data?.jobs && !data?.documents) return [];

  const items = data.results || data.jobs || data.documents || [];
  return items.map((j) => ({
    id:              `js24_${j.id || j.jobId}`,
    title:           j.title || j.jobTitle,
    company:         j.company?.name || j.companyName || "",
    location:        j.location || j.city || location || "Switzerland",
    remote:          j.remote ? "Remote OK" : null,
    salary:          j.salary || null,
    description:     stripHtml(j.description || j.snippet || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          [],
    postedAt:        toISO(j.publishedAt || j.date || j.createdAt),
    url:             j.url || j.jobUrl || `https://www.jobscout24.ch/en/jobs/${j.id}/`,
    applyUrl:        j.applyUrl || j.url || `https://www.jobscout24.ch/en/jobs/${j.id}/`,
    source:          "JobScout24",
    sourceId:        String(j.id || j.jobId),
  }));
}

// ── 4. Job-Room.ch / arbeit.swiss (Government) ────────────────────────────────
// Official Swiss public employment service. Legally required listings.
// Public search endpoint — no auth needed for reading.

async function searchJobRoom(query, location) {
  // The public search API returns JSON directly
  const data = await get(
    "https://www.job-room.ch/jobsearch/api/v1/jobs",
    {
      keywords: query,
      ...(location ? { location } : {}),
      size:     10,
      sort:     "date",
    },
    {
      Referer: "https://www.job-room.ch/",
      Accept:  "application/json",
    }
  );

  if (!data?.content && !data?.jobs && !data?.hits) return [];

  const items = data.content || data.jobs || data.hits || [];
  return items.map((j) => {
    const id = j.id || j.externalId || j.jobAdvertisementId;
    return {
      id:              `jobroom_${id}`,
      title:           j.title || j.jobTitle || "",
      company:         j.company?.name || j.employer?.name || j.companyName || "",
      location:        j.location?.city || j.workLocation || location || "Switzerland",
      remote:          j.homeOffice ? "Remote possible" : null,
      salary:          null, // Job-Room doesn't expose salary
      description:     stripHtml(j.description || j.jobDescription || "").slice(0, 800),
      responsibilities:[],
      requirements:    [],
      skills:          (j.occupations || j.skills || []).map((s) => s.label || s),
      postedAt:        toISO(j.publicationDate || j.createdDate),
      url:             `https://www.job-room.ch/job-search/${id}`,
      applyUrl:        j.applyUrl || `https://www.job-room.ch/job-search/${id}`,
      source:          "Job-Room (arbeit.swiss)",
      sourceId:        String(id),
      isGovernment:    true,
    };
  });
}

// ── 5. SwissDevJobs.ch ────────────────────────────────────────────────────────
// Switzerland's dedicated IT/dev job portal. Salary-transparent.

async function searchSwissDevJobs(query) {
  const data = await get(
    "https://swissdevjobs.ch/api/jobs",
    {
      query,
      limit: 10,
    },
    { Referer: "https://swissdevjobs.ch/" }
  );

  if (!data) return [];

  const items = Array.isArray(data) ? data : data.jobs || data.results || [];
  return items.map((j) => ({
    id:              `swissdev_${j.id || j.slug}`,
    title:           j.title || j.position,
    company:         j.company?.name || j.companyName || j.company || "",
    location:        j.city || j.location || "Switzerland",
    remote:          j.remoteType || (j.remote ? "Remote OK" : null),
    salary:          j.salaryFrom && j.salaryTo
      ? `${j.salaryFrom}–${j.salaryTo} CHF`
      : j.salary || null,
    description:     stripHtml(j.description || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.technologies || j.skills || [],
    postedAt:        toISO(j.publishedAt || j.createdAt || j.date),
    url:             j.url || `https://swissdevjobs.ch/jobs/${j.slug || j.id}`,
    applyUrl:        j.applyUrl || j.url || `https://swissdevjobs.ch/jobs/${j.slug || j.id}`,
    source:          "SwissDevJobs",
    sourceId:        String(j.id || j.slug),
    visaSponsorship: j.visaSponsorship || false,
  }));
}

// ── 6. ICTjobs.ch ─────────────────────────────────────────────────────────────
// Switzerland's dedicated ICT sector portal.

async function searchIctJobs(query, location) {
  const data = await get(
    "https://www.ictjobs.ch/api/search",
    {
      q:    query,
      loc:  location || "",
      n:    10,
    },
    { Referer: "https://www.ictjobs.ch/" }
  );

  if (!data) return [];
  const items = Array.isArray(data) ? data : data.jobs || data.results || [];
  return items.map((j) => ({
    id:              `ict_${j.id}`,
    title:           j.title,
    company:         j.company || j.companyName || "",
    location:        j.location || j.city || location || "Switzerland",
    remote:          j.remote ? "Remote possible" : null,
    salary:          j.salary || null,
    description:     stripHtml(j.description || j.excerpt || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.skills || j.technologies || [],
    postedAt:        toISO(j.publishedAt || j.date),
    url:             j.url || `https://www.ictjobs.ch/offres/${j.id}`,
    applyUrl:        j.applyUrl || j.url || `https://www.ictjobs.ch/offres/${j.id}`,
    source:          "ICTjobs.ch",
    sourceId:        String(j.id),
  }));
}

// ── 7. Adzuna Switzerland ─────────────────────────────────────────────────────
// Free API. Country code "ch". Requires ADZUNA_APP_ID + ADZUNA_API_KEY.

async function searchAdzunaCh(query, location) {
  const appId  = process.env.ADZUNA_APP_ID;
  const apiKey = process.env.ADZUNA_API_KEY;
  if (!appId || !apiKey) return [];

  const data = await get(
    "https://api.adzuna.com/v1/api/jobs/ch/search/1",
    {
      app_id:           appId,
      app_key:          apiKey,
      what:             query,
      where:            location || "",
      results_per_page: 8,
      content_type:     "application/json",
      full_description: 1,
    }
  );

  if (!data?.results) return [];

  return data.results.map((j) => ({
    id:              `adzuna_ch_${j.id}`,
    title:           j.title,
    company:         j.company?.display_name || "",
    location:        j.location?.display_name || location || "Switzerland",
    remote:          /remote/i.test(j.title + j.description) ? "Remote possible" : null,
    salary:          j.salary_min
      ? `${Math.round(j.salary_min / 1000)}k–${Math.round((j.salary_max || j.salary_min * 1.2) / 1000)}k CHF`
      : null,
    description:     stripHtml(j.description || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          [],
    postedAt:        toISO(j.created),
    url:             j.redirect_url,
    applyUrl:        j.redirect_url,
    source:          "Adzuna CH",
    sourceId:        j.id,
  }));
}

// ── 8. XING Jobs ─────────────────────────────────────────────────────────────
// Dominant professional network in DACH — particularly strong in Zurich & Basel

async function searchXing(query, location) {
  const data = await get(
    "https://www.xing.com/jobs/api/search",
    {
      keywords: query,
      location: location || "Switzerland",
      radius:   50,
      limit:    8,
      sort:     "date",
    },
    {
      Referer: "https://www.xing.com/",
      "X-Requested-With": "XMLHttpRequest",
    }
  );

  const items = data?.jobs || data?.hits || data?.results || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `xing_${j.id}`,
    title:           j.title || j.job_title,
    company:         j.company?.name || j.company_name || "",
    location:        j.location?.city || j.city || location || "Switzerland",
    remote:          j.remote_option ? `Remote: ${j.remote_option}` : null,
    salary:          j.salary || null,
    description:     stripHtml(j.description || j.teaser || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.disciplines || [],
    postedAt:        toISO(j.published_at || j.created_at),
    url:             j.url || `https://www.xing.com/jobs/detail/${j.id}`,
    applyUrl:        j.apply_url || j.url || `https://www.xing.com/jobs/detail/${j.id}`,
    source:          "XING",
    sourceId:        String(j.id),
  }));
}

// ── 9. topjobs.ch ────────────────────────────────────────────────────────────
// Engineering, IT and technical roles — strong in Zürich and Basel

async function searchTopjobsCh(query, location) {
  const data = await get(
    "https://www.topjobs.ch/jobsuche/jobs.json",
    {
      q:      query,
      loc:    location || "",
      count:  8,
      lang:   "en",
    },
    { Referer: "https://www.topjobs.ch/" }
  );

  const items = data?.jobs || data?.results || data?.hits || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `topjobs_${j.id}`,
    title:           j.title || j.stellenbezeichnung,
    company:         j.company || j.unternehmen || "",
    location:        j.location || j.arbeitsort || location || "Switzerland",
    remote:          j.homeoffice ? "Homeoffice possible" : null,
    salary:          null,
    description:     stripHtml(j.description || j.beschreibung || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.tags || j.technologien || [],
    postedAt:        toISO(j.date || j.datum || j.published),
    url:             j.url || `https://www.topjobs.ch/jobs/${j.id}`,
    applyUrl:        j.apply_url || j.url || `https://www.topjobs.ch/jobs/${j.id}`,
    source:          "topjobs.ch",
    sourceId:        String(j.id),
    workload:        j.pensum || j.workload || null,
  }));
}

// ── 10. ostjob.ch ─────────────────────────────────────────────────────────────
// Specialist for Eastern Switzerland (St. Gallen, Appenzell, Graubünden, Thurgau)

async function searchOstjob(query, location) {
  const data = await get(
    "https://www.ostjob.ch/api/jobs.json",
    {
      term:   query,
      region: location || "",
      rows:   8,
    },
    { Referer: "https://www.ostjob.ch/" }
  );

  const items = data?.jobs || data?.results || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `ostjob_${j.id}`,
    title:           j.title || j.stellentitel,
    company:         j.company || j.unternehmen || "",
    location:        j.location || j.ort || location || "Eastern Switzerland",
    remote:          null,
    salary:          null,
    description:     stripHtml(j.description || j.beschreibung || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          [],
    postedAt:        toISO(j.publishedAt || j.datum),
    url:             j.url || `https://www.ostjob.ch/job/${j.id}`,
    applyUrl:        j.applyUrl || j.url || `https://www.ostjob.ch/job/${j.id}`,
    source:          "ostjob.ch",
    sourceId:        String(j.id),
    workload:        j.pensum || null,
  }));
}

// ── 11. jobtic.ch ─────────────────────────────────────────────────────────────
// Swiss startups and scale-ups — ideal for candidates seeking growth-stage companies

async function searchJobtic(query, location) {
  const data = await get(
    "https://www.jobtic.ch/api/v1/jobs",
    {
      q:        query,
      location: location || "Switzerland",
      limit:    8,
    },
    { Referer: "https://www.jobtic.ch/" }
  );

  const items = data?.jobs || data?.results || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `jobtic_${j.id}`,
    title:           j.title || j.position,
    company:         j.company?.name || j.startup_name || j.company || "",
    location:        j.location || location || "Switzerland",
    remote:          j.remote ? `Remote: ${j.remote}` : null,
    salary:          j.salary_range || null,
    description:     stripHtml(j.description || "").slice(0, 800),
    responsibilities:j.responsibilities || [],
    requirements:    j.requirements || [],
    skills:          j.skills || j.tags || [],
    postedAt:        toISO(j.published_at || j.created_at),
    url:             j.url || `https://www.jobtic.ch/jobs/${j.id}`,
    applyUrl:        j.apply_url || j.url || `https://www.jobtic.ch/jobs/${j.id}`,
    source:          "jobtic.ch",
    sourceId:        String(j.id),
  }));
}

// ── 12. financejobs.ch ───────────────────────────────────────────────────────
// Finance, banking, insurance — essential for Zürich, Geneva, Zug

async function searchFinanceJobs(query, location) {
  const data = await get(
    "https://www.financejobs.ch/api/jobs",
    {
      q:    query,
      loc:  location || "",
      rows: 8,
    },
    { Referer: "https://www.financejobs.ch/" }
  );

  const items = data?.jobs || data?.results || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `financejobs_${j.id}`,
    title:           j.title,
    company:         j.company || "",
    location:        j.location || location || "Switzerland",
    remote:          j.remote ? "Remote possible" : null,
    salary:          j.salary || null,
    description:     stripHtml(j.description || j.summary || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.skills || [],
    postedAt:        toISO(j.publishedAt || j.date),
    url:             j.url || `https://www.financejobs.ch/job/${j.id}`,
    applyUrl:        j.applyUrl || j.url || `https://www.financejobs.ch/job/${j.id}`,
    source:          "financejobs.ch",
    sourceId:        String(j.id),
  }));
}

// ── 13. pharmajobs.ch ────────────────────────────────────────────────────────
// Pharma, biotech, life sciences — Basel, Zug (Novartis, Roche, Lonza territory)

async function searchPharmaJobs(query, location) {
  const data = await get(
    "https://www.pharmajobs.ch/api/search",
    {
      keywords: query,
      location: location || "",
      limit:    8,
    },
    { Referer: "https://www.pharmajobs.ch/" }
  );

  const items = data?.jobs || data?.results || [];
  if (!items.length) return [];

  return items.map((j) => ({
    id:              `pharmajobs_${j.id}`,
    title:           j.title,
    company:         j.company || "",
    location:        j.location || location || "Switzerland",
    remote:          j.remote ? "Remote possible" : null,
    salary:          j.salary || null,
    description:     stripHtml(j.description || "").slice(0, 800),
    responsibilities:[],
    requirements:    [],
    skills:          j.skills || j.areas || [],
    postedAt:        toISO(j.publishedAt || j.date),
    url:             j.url || `https://www.pharmajobs.ch/job/${j.id}`,
    applyUrl:        j.applyUrl || j.url || `https://www.pharmajobs.ch/job/${j.id}`,
    source:          "pharmajobs.ch",
    sourceId:        String(j.id),
  }));
}

// ── Orchestrator ──────────────────────────────────────────────────────────────

/**
 * Swiss portal coverage map — used by the frontend portal picker.
 */
const SWISS_PORTALS = [
  { id: "jobsch",      name: "jobs.ch",                flag: "🇨🇭", region: "All CH",           focus: "All sectors",          note: "Largest Swiss portal"           },
  { id: "jobup",       name: "jobup.ch",               flag: "🇨🇭", region: "Romandie (FR)",    focus: "All sectors",          note: "French-speaking CH leader"      },
  { id: "jobscout24",  name: "JobScout24",              flag: "🇨🇭", region: "German & French",  focus: "All sectors",          note: "TX Group aggregator"            },
  { id: "jobroom",     name: "Job-Room (arbeit.swiss)", flag: "🏛️",  region: "All CH",           focus: "All sectors",          note: "Official government portal"     },
  { id: "swissdev",    name: "SwissDevJobs",            flag: "💻",  region: "All CH + Remote",  focus: "Software development", note: "Salary-transparent, IT only"    },
  { id: "ictjobs",     name: "ICTjobs.ch",              flag: "💻",  region: "All CH",           focus: "ICT sector",           note: "Technology & IT"                },
  { id: "xing",        name: "XING Jobs",               flag: "🇩🇪", region: "DACH (CH/DE/AT)",  focus: "Professional & exec",  note: "LinkedIn equivalent in DACH"    },
  { id: "topjobs",     name: "topjobs.ch",              flag: "⚙️",  region: "All CH",           focus: "Engineering & tech",   note: "Technical roles"                },
  { id: "ostjob",      name: "ostjob.ch",               flag: "🏔️",  region: "SG / GR / TG / AR",focus: "All sectors",          note: "Eastern Switzerland specialist" },
  { id: "jobtic",      name: "jobtic.ch",               flag: "🚀",  region: "All CH",           focus: "Startups & scale-ups", note: "Startup ecosystem"              },
  { id: "financejobs", name: "financejobs.ch",          flag: "🏦",  region: "ZH / GE / ZG",     focus: "Finance & banking",    note: "Zürich / Geneva finance sector" },
  { id: "pharmajobs",  name: "pharmajobs.ch",           flag: "🔬",  region: "BS / ZG / VD",     focus: "Pharma & biotech",     note: "Roche / Novartis / Lonza belt"  },
  { id: "adzunach",    name: "Adzuna CH",               flag: "🇨🇭", region: "All CH",           focus: "All sectors",          note: "Full descriptions, free API",   requiresKey: true },
];

/**
 * Search Swiss portals in parallel.
 *
 * Smart auto-inclusion: sector portals are added automatically based
 * on job title keywords — no manual configuration needed.
 *
 * @param {string[]} jobTitles
 * @param {string}   location
 * @param {string[]} portals  — SWISS_PORTALS ids, or ["all"]
 */
async function searchSwissPortals(
  jobTitles,
  location,
  portals = ["jobsch", "jobup", "jobscout24", "jobroom", "swissdev", "ictjobs", "adzunach"]
) {
  const query = jobTitles.slice(0, 3).join(" OR ");
  const lq    = query.toLowerCase();
  const loc   = (location || "").toLowerCase();

  // Auto-add sector portals based on keywords
  const active = new Set(portals.includes("all") ? SWISS_PORTALS.map((p) => p.id) : portals);
  if (/data|engineer|developer|devops|cloud|ml|ai|software|backend|frontend|fullstack/i.test(lq)) {
    active.add("swissdev"); active.add("ictjobs"); active.add("topjobs");
  }
  if (/pharma|biotech|clinical|life science|chemist|regulatory|drug|medtech/i.test(lq)) {
    active.add("pharmajobs");
  }
  if (/finance|banking|wealth|asset|risk|compliance|audit|controller|treasury|investment/i.test(lq)) {
    active.add("financejobs");
  }
  if (/st\.? gallen|appenzell|graubünden|graubuenden|thurgau|schaffhausen|eastern/i.test(lq + loc)) {
    active.add("ostjob");
  }
  if (/startup|scale.up|venture|seed|series/i.test(lq)) {
    active.add("jobtic");
  }

  // jobup.ch listed before jobs.ch so French-Swiss listings win on duplicate
  // (title + company) dedupe — jobup tends to have the higher-quality French listing
  // for Romandie companies that also cross-post to jobs.ch in German.
  const tasks = [];
  if (active.has("jobup"))       tasks.push(portalHealth.track("jobup.ch",       () => searchJobupCh(query, location)));
  if (active.has("jobsch"))      tasks.push(portalHealth.track("jobs.ch",        () => searchJobsCh(query, location)));
  if (active.has("jobscout24"))  tasks.push(portalHealth.track("jobscout24.ch",  () => searchJobScout24(query, location)));
  if (active.has("jobroom"))     tasks.push(portalHealth.track("job-room.ch",    () => searchJobRoom(query, location)));
  if (active.has("swissdev"))    tasks.push(portalHealth.track("swissdevjobs.ch",() => searchSwissDevJobs(query)));
  if (active.has("ictjobs"))     tasks.push(portalHealth.track("ictjobs.ch",     () => searchIctJobs(query, location)));
  if (active.has("xing"))        tasks.push(portalHealth.track("xing",           () => searchXing(query, location)));
  if (active.has("topjobs"))     tasks.push(portalHealth.track("topjobs.ch",     () => searchTopjobsCh(query, location)));
  if (active.has("ostjob"))      tasks.push(portalHealth.track("ostjob.ch",      () => searchOstjob(query, location)));
  if (active.has("jobtic"))      tasks.push(portalHealth.track("jobtic.ch",      () => searchJobtic(query, location)));
  if (active.has("financejobs")) tasks.push(portalHealth.track("financejobs.ch",() => searchFinanceJobs(query, location)));
  if (active.has("pharmajobs"))  tasks.push(portalHealth.track("pharmajobs.ch",  () => searchPharmaJobs(query, location)));
  if (active.has("adzunach"))    tasks.push(portalHealth.track("adzuna.ch",      () => searchAdzunaCh(query, location)));

  const results = await Promise.allSettled(tasks);
  const all = results
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value || []);

  // Deduplicate by (title + company)
  const seen = new Set();
  return all.filter((j) => {
    const key = `${(j.title || "").toLowerCase().slice(0, 40)}|${(j.company || "").toLowerCase().slice(0, 30)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

module.exports = { searchSwissPortals, SWISS_PORTALS };
