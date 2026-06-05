/**
 * AI service — backed by DeepSeek (OpenAI-compatible API).
 *
 * The file is still named claudeService.js for compatibility with existing
 * imports. All public function names are preserved.
 */

const axios = require("axios");

const API_KEY = process.env.DEEPSEEK_API_KEY;
const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";
// Faster model used for simple ranking/listing tasks (suggest, score, rank).
// Defaults to deepseek-chat (V3) which is ~3x faster than v4-pro and good
// enough for these tasks. User can override with DEEPSEEK_FAST_MODEL.
const FAST_MODEL = process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat";
const BASE_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";

const MOCK_MODE = !API_KEY;
if (MOCK_MODE) {
  console.log("⚠️  No DEEPSEEK_API_KEY set — running in MOCK mode with dummy data");
} else {
  console.log(`🤖 DeepSeek configured — model=${MODEL}`);
}

async function callDeepseek({ messages, max_tokens = 2000, json = false, temperature = 0.7, label = "deepseek", fast = false }) {
  const model = fast ? FAST_MODEL : MODEL;
  const body = {
    model,
    messages,
    max_tokens,
    temperature,
    stream: false,
  };
  // deepseek-v4-pro defaults to thinking mode and emits empty content unless disabled.
  // deepseek-chat (V3) doesn't accept the `thinking` field, so only set it when needed.
  if (model.includes("v4")) body.thinking = { type: "disabled" };
  if (json) body.response_format = { type: "json_object" };

  const t0 = Date.now();
  const resp = await axios.post(`${BASE_URL}/chat/completions`, body, {
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    timeout: 120000,
  });
  const ms = Date.now() - t0;
  const usage = resp.data?.usage || {};
  console.log(`⏱  [${label}] ${ms}ms (${model}) — in:${usage.prompt_tokens || "?"} out:${usage.completion_tokens || "?"}`);

  const content = resp.data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("DeepSeek returned no content");
  return content;
}

/**
 * Repair JSON that was truncated mid-output (token-limit hit).
 * Closes any unterminated string and dangling brackets so we can salvage
 * partial structured data instead of failing the whole request.
 */
function repairTruncatedJSON(raw) {
  let s = String(raw);
  let inString = false;
  let escape = false;
  const stack = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) { escape = false; continue; }
    if (c === "\\") { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" && stack[stack.length - 1] === "{") stack.pop();
    else if (c === "]" && stack[stack.length - 1] === "[") stack.pop();
  }
  if (inString) s += '"';
  // Trim trailing comma / partial key before closing brackets
  s = s.replace(/,\s*$/, "").replace(/:\s*$/, ': ""').replace(/,\s*"[^"]*"\s*:?\s*$/, "");
  while (stack.length > 0) {
    const open = stack.pop();
    s += open === "{" ? "}" : "]";
  }
  return s;
}

function parseJSON(raw) {
  const cleaned = String(raw).replace(/```json\n?|```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // Try to extract the largest {...} or [...] block first
    const match = cleaned.match(/[\[{][\s\S]*[\]}]/);
    if (match) {
      try { return JSON.parse(match[0]); } catch { /* fall through */ }
    }
    // Last resort: repair truncated JSON
    try {
      const repaired = repairTruncatedJSON(cleaned);
      const result = JSON.parse(repaired);
      console.warn(`⚠️  JSON was truncated and repaired (${cleaned.length} chars). Some fields may be incomplete.`);
      return result;
    } catch {
      throw err; // surface original error
    }
  }
}

/**
 * Parse and extract structured data from a CV text
 */
async function parseCV(cvText) {
  if (MOCK_MODE) {
    const lines = cvText.split("\n").map((l) => l.trim()).filter(Boolean);
    const name = lines[0] || "Candidate";
    const headline = lines[1] && !/[@\d]/.test(lines[1]) ? lines[1] : "";
    const emailMatch = cvText.match(/[\w.+-]+@[\w.-]+\.\w+/);
    const phoneMatch = cvText.match(/[\+]?[\d\s\-().]{7,20}/);
    const links = (cvText.match(/https?:\/\/[^\s)]+/g) || []).slice(0, 8);
    return {
      name,
      headline,
      email: emailMatch ? emailMatch[0] : "",
      phone: phoneMatch ? phoneMatch[0].trim() : "",
      location: "",
      links,
      summary: "",
      skills: [],
      experience: [],
      education: [],
      projects: [],
      awards: [],
      publications: [],
      languages: [],
      certifications: [],
      extraSections: [],
      _rawText: cvText,
    };
  }

  const content = await callDeepseek({
    label: "parseCV",
    json: true,
    max_tokens: 6000,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You extract structured information from CVs and return only valid JSON. Never invent details. Preserve EVERY piece of content from the source CV — nothing should be lost. " +
          "CRITICAL: when an experience description contains multiple bullet points or sentences in the source, preserve them as-is in the description string, separated by '\\n• ' (newline + bullet + space). Do NOT collapse bullets into a single paragraph. " +
          "If the CV contains a tagline / headline directly under the candidate's name (e.g. 'Data Scientist | Google Cloud Certified'), capture it in the 'headline' field. " +
          "Capture ALL profile links (LinkedIn, GitHub, personal website, portfolio, etc.) in the 'links' array. " +
          "Capture projects, awards, publications, volunteering, hobbies, or any non-standard sections in the appropriate arrays. " +
          "If you encounter a section that doesn't fit any standard field, put it in 'extraSections' as { heading, content } where content keeps its original line breaks and bullets.",
      },
      {
        role: "user",
        content: `Extract ALL structured information from this CV. Lose NOTHING. Return ONLY valid JSON.

CV Text:
${cvText}

Return JSON shape:
{
  "name": "",
  "headline": "tagline / role line directly under the name, e.g. 'Senior Data Scientist | Google Cloud Certified'",
  "email": "",
  "phone": "",
  "location": "",
  "links": ["https://linkedin.com/in/...", "https://github.com/..."],
  "summary": "",
  "skills": [],
  "experience": [{"title": "", "company": "", "duration": "", "location": "", "description": "bullet 1\\n• bullet 2\\n• bullet 3"}],
  "education": [{"degree": "", "institution": "", "year": "", "details": ""}],
  "projects": [{"name": "", "description": "", "technologies": []}],
  "awards": ["..."],
  "publications": ["..."],
  "languages": [],
  "certifications": [],
  "extraSections": [{"heading": "Volunteering", "content": "..."}]
}

Empty arrays/strings if not present in source. Never invent. Preserve original wording.`,
      },
    ],
  });
  const parsed = parseJSON(content);
  parsed._rawText = cvText;
  return parsed;
}

/**
 * Suggest additional job titles based on CV profile
 */
async function suggestJobTitles(cvData, userInterests) {
  if (MOCK_MODE) {
    return [
      { title: "Full Stack Developer", reason: "Strong React + Node.js experience", matchScore: 95 },
      { title: "Platform Engineer", reason: "AWS and Docker skills align well", matchScore: 88 },
      { title: "Technical Lead", reason: "Senior experience with team leadership", matchScore: 85 },
      { title: "DevOps Engineer", reason: "Docker and AWS infrastructure skills", matchScore: 80 },
      { title: "Solutions Architect", reason: "Broad technical skills and system design", matchScore: 78 },
      { title: "Backend Engineer", reason: "Strong Node.js and API development", matchScore: 76 },
      { title: "Engineering Manager", reason: "Leadership experience at senior level", matchScore: 72 },
      { title: "Data Engineer", reason: "SQL and Python data processing skills", matchScore: 68 },
    ];
  }

  const skills = (cvData.skills || []).join(", ");
  const expTitles = (cvData.experience || []).map((e) => e.title).filter(Boolean).join(", ");
  const hasStructured = skills || expTitles;
  const profileBlock = hasStructured
    ? `- Skills: ${skills}\n- Experience: ${expTitles}`
    : `(structured profile not available; raw CV text below)\n${(cvData._rawText || "").slice(0, 4000)}`;

  const content = await callDeepseek({
    label: "suggestJobTitles",
    fast: true,
    json: true,
    max_tokens: 900,
    messages: [
      {
        role: "system",
        content: "You are a career advisor. Return only valid JSON. Always return at least 6 suggestions, even from limited information.",
      },
      {
        role: "user",
        content: `Based on this candidate's profile and their stated interests, suggest 8-12 relevant job titles they might not have considered.

Candidate profile:
${profileBlock}
- User's stated interests: ${(userInterests || []).join(", ") || "(none)"}

Return JSON object: { "titles": [{"title": "", "reason": "", "matchScore": 0-100}] }
Sort titles by matchScore descending.`,
      },
    ],
  });
  const parsed = parseJSON(content);
  return Array.isArray(parsed) ? parsed : parsed.titles || [];
}

/**
 * Score a job offer against the candidate's CV
 */
async function scoreJobFit(cvData, jobOffer) {
  if (MOCK_MODE) {
    return {
      score: 82,
      matchedSkills: ["JavaScript", "React", "Node.js", "AWS"],
      missingSkills: ["Kubernetes", "GraphQL"],
      summary: "Strong match — candidate's full-stack experience and cloud skills align well with this role.",
    };
  }

  const content = await callDeepseek({
    label: "scoreJobFit",
    fast: true,
    json: true,
    max_tokens: 600,
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: "You are an objective recruiter. Return only valid JSON.",
      },
      {
        role: "user",
        content: `Score how well this candidate fits this job.

Candidate skills: ${(cvData.skills || []).join(", ")}
Candidate experience: ${JSON.stringify(cvData.experience || [])}

Job title: ${jobOffer.title}
Job description: ${jobOffer.description || ""}
Job requirements: ${jobOffer.requirements || ""}

Return: {"score": 0-100, "matchedSkills": [], "missingSkills": [], "summary": ""}`,
      },
    ],
  });
  return parseJSON(content);
}

/**
 * Generate a tailored cover letter
 */
async function generateCoverLetter(cvData, jobOffer) {
  if (MOCK_MODE) {
    const name = cvData.name || "Jane Doe";
    const title = jobOffer.title || "Software Engineer";
    const company = jobOffer.company || "the company";
    return `Dear Hiring Manager,

I am writing to express my strong interest in the ${title} position at ${company}. With my background in software engineering and hands-on experience building scalable applications, I am confident I would be a valuable addition to your team.

In my current role as Senior Software Engineer at Tech Corp, I have led the development of microservices architecture serving over 2 million users. This experience has strengthened my skills in system design, performance optimization, and cross-team collaboration.

My technical expertise in React, Node.js, and cloud infrastructure (AWS, Docker) aligns well with your technology stack. I am particularly drawn to ${company}'s mission and would welcome the opportunity to contribute to your engineering goals.

I would love to discuss how my experience can benefit your team. Thank you for considering my application.

Best regards,
${name}`;
  }

  const content = await callDeepseek({
    label: "coverLetter",
    fast: true,
    max_tokens: 1000,
    temperature: 0.7,
    messages: [
      {
        role: "system",
        content:
          "You are a professional career coach. Write personalized, specific cover letters. Never use generic filler phrases. Output only the cover letter text — no preamble, no markdown.",
      },
      {
        role: "user",
        content: `Write a compelling, personalized cover letter for this candidate applying to this job.

Candidate:
Name: ${cvData.name}
Summary: ${cvData.summary}
Skills: ${(cvData.skills || []).join(", ")}
Key experience: ${(cvData.experience || [])
          .slice(0, 3)
          .map((e) => `${e.title} at ${e.company}: ${e.description}`)
          .join("\n")}

Job:
Title: ${jobOffer.title}
Company: ${jobOffer.company}
Description: ${jobOffer.description || ""}

Write the full cover letter (3-4 paragraphs). Address it to the Hiring Manager if no name is available.`,
      },
    ],
  });
  return content;
}

/**
 * Generate an adapted CV for a specific job. Returns the adapted CV +
 * a list of inline track-changes describing what changed and why.
 *
 * Each change has:
 *   field   — section key the change belongs to (e.g. "summary", "experience[0].description", "skills")
 *   original — text being replaced (empty string for pure inserts)
 *   adapted  — new text
 *   reason   — short rationale shown next to the change
 */
async function adaptCV(cvData, jobOffer) {
  if (MOCK_MODE) {
    const adapted = JSON.parse(JSON.stringify(cvData));
    const title = jobOffer.title || "this role";
    const company = jobOffer.company || "your company";
    const changes = [
      {
        field: "summary",
        original: cvData.summary || "",
        adapted: `Results-driven professional targeting ${title} roles at companies like ${company}. ${cvData.summary || ""}`.trim(),
        reason: `Aligns the summary with the ${title} role`,
      },
      {
        field: "skills",
        original: "",
        adapted: `Reorder skills so the most relevant to ${title} appear first.`,
        reason: "Recruiters scan the first 5–6 skills",
      },
      {
        field: "experience[0].description",
        original: cvData.experience?.[0]?.description || "",
        adapted: `${cvData.experience?.[0]?.description || ""} — Directly applicable to ${company}'s ${title} role.`.trim(),
        reason: `Connect this role to ${company}'s needs`,
      },
    ];
    return { adaptedCV: adapted, changes };
  }

  // Slim cvData input — drop _rawText and other heavy fields the model doesn't need
  const slimCV = {
    name: cvData.name,
    headline: cvData.headline,
    summary: cvData.summary,
    skills: cvData.skills || [],
    experience: (cvData.experience || []).map((e) => ({
      title: e.title, company: e.company, duration: e.duration, description: e.description,
    })),
    education: cvData.education || [],
  };

  const content = await callDeepseek({
    label: "adaptCV",
    fast: true,
    json: true,
    max_tokens: 4000,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content:
          "You suggest targeted edits to a CV for a specific role. NEVER invent skills, experience, or qualifications. Reorder, rephrase, emphasize. Return only valid JSON. " +
          `Shape: { "skillsReordered": ["..."] (optional, only if you change skill order — must contain ONLY original skills, just reordered), "changes": [{"field": string, "original": string, "adapted": string, "reason": string}] }. ` +
          "Field paths: 'summary', 'headline', 'experience[i].title', 'experience[i].description', 'education[i].degree'. " +
          "For pure inserts, leave 'original' empty. Generate 3–6 high-impact changes covering summary and the top 2-3 experience entries. " +
          "PRESERVE BULLETS: when adapting an experience description that contains multiple bullets (separated by '\\n• '), keep the same bullet structure. " +
          "DO NOT return the full CV — only the changes.",
      },
      {
        role: "user",
        content: `Suggest edits to this CV for the target role.

CV (JSON):
${JSON.stringify(slimCV, null, 2)}

Target job:
Title: ${jobOffer.title}
Company: ${jobOffer.company}
Description: ${(jobOffer.description || "").slice(0, 2000)}
Requirements: ${JSON.stringify((jobOffer.requirements || []).slice(0, 10))}`,
      },
    ],
  });

  const parsed = parseJSON(content);
  // Backwards compat: synthesize an adaptedCV from cvData + skillsReordered for renderers that still read material.adaptedCV.skills
  const skillsReordered = Array.isArray(parsed.skillsReordered) ? parsed.skillsReordered : null;
  const adaptedCV = parsed.adaptedCV || {
    ...cvData,
    skills: skillsReordered || cvData.skills || [],
  };
  return {
    adaptedCV,
    skillsReordered,
    changes: Array.isArray(parsed.changes) ? parsed.changes : [],
  };
}

/**
 * Indeed MCP search is not supported on DeepSeek. Returns [] so the
 * orchestrator gracefully falls back to other portals.
 */
async function searchJobsWithIndeed(jobTitles, location) {
  if (MOCK_MODE) {
    const loc = location || "Zurich, Switzerland";
    return jobTitles.slice(0, 5).flatMap((title, ti) => [
      {
        title: `${title}`,
        company: ["Swisscom", "UBS", "Google Zurich", "Roche", "ABB"][ti % 5],
        location: loc,
        salary: "CHF 110,000 – 140,000",
        postedAt: new Date(Date.now() - ti * 864e5).toISOString(),
        applyUrl: "https://example.com/apply/mock",
        description: `We are looking for a talented ${title} to join our team in a collaborative environment.`,
        responsibilities: ["Design and implement scalable solutions", "Collaborate with cross-functional teams", "Mentor junior engineers"],
        requirements: ["3+ years experience", "Strong problem-solving skills", "Excellent communication"],
        source: "indeed",
        searchQuery: `${title} in ${loc}`,
      },
      {
        title: `Senior ${title}`,
        company: ["Novartis", "Credit Suisse", "Zurich Insurance", "SIX Group", "Logitech"][ti % 5],
        location: loc,
        salary: "CHF 130,000 – 170,000",
        postedAt: new Date(Date.now() - (ti + 1) * 864e5).toISOString(),
        applyUrl: "https://example.com/apply/mock-2",
        description: `Senior ${title} role with leadership opportunities. Drive technical excellence and innovation.`,
        responsibilities: ["Lead architecture decisions", "Drive technical roadmap", "Build and grow the team"],
        requirements: ["5+ years experience", "Leadership experience", "System design expertise"],
        source: "indeed",
        searchQuery: `${title} in ${loc}`,
      },
    ]);
  }
  // DeepSeek doesn't support MCP — Indeed is unavailable; other portals still work.
  return [];
}

function normalisePostedAt(raw) {
  if (!raw) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw;
  const now = new Date();
  const m = String(raw).match(/(\d+)\s*(day|hour|week|month)/i);
  if (m) {
    const n = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    const ms = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[unit] || 864e5;
    return new Date(now - n * ms).toISOString();
  }
  if (/today|just|now/i.test(raw)) return now.toISOString();
  return new Date().toISOString();
}

/**
 * Rank and deduplicate job results.
 */
async function rankJobs(jobs, cvData) {
  if (jobs.length === 0) return [];

  if (MOCK_MODE) {
    return jobs.slice(0, 10).map((job, i) => ({
      ...job,
      fitScore: Math.max(95 - i * 7, 40),
      fitReason: `Good match based on candidate's ${(cvData.skills || []).slice(0, 3).join(", ")} skills.`,
      matchedSkills: (cvData.skills || []).slice(0, 4),
      missingSkills: ["Kubernetes", "Terraform"].slice(0, (i % 2) + 1),
      priority: i < 3 ? "high" : i < 6 ? "medium" : "low",
    }));
  }

  const slim = jobs.slice(0, 20).map((j, i) => ({
    _idx: i,
    title: j.title,
    company: j.company,
    location: j.location,
    requirements: (j.requirements || []).slice(0, 5),
  }));

  const content = await callDeepseek({
    label: "rankJobs",
    fast: true,
    json: true,
    max_tokens: 2000,
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: "You rank jobs by fit for a candidate. Return only valid JSON.",
      },
      {
        role: "user",
        content: `Rank these jobs by fit for this candidate.

Candidate skills: ${(cvData.skills || []).slice(0, 15).join(", ")}
Candidate experience: ${(cvData.experience || []).map((e) => e.title).join(", ")}

Jobs:
${JSON.stringify(slim, null, 2)}

Return JSON object: { "ranked": [ {"_idx": int, "fitScore": 0-100, "fitReason": "", "matchedSkills": [], "missingSkills": [], "priority": "high|medium|low"} ] }
Sort by fitScore descending. Max 10 results.`,
      },
    ],
  });

  const parsed = parseJSON(content);
  const ranked = Array.isArray(parsed) ? parsed : parsed.ranked || [];

  return ranked.map((r) => {
    const original = jobs[r._idx] ?? {};
    return {
      ...original,
      fitScore: r.fitScore,
      fitReason: r.fitReason,
      matchedSkills: r.matchedSkills || [],
      missingSkills: r.missingSkills || [],
      priority: r.priority,
    };
  });
}

module.exports = {
  parseCV,
  suggestJobTitles,
  scoreJobFit,
  generateCoverLetter,
  adaptCV,
  searchJobsWithIndeed,
  rankJobs,
  normalisePostedAt,
};
