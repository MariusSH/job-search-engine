# ⚡ JobAI — AI-Powered Job Search & Application Assistant

**Upload a CV → get ranked, real job offers from 18 sources → tailor your CV and cover letter for each one → apply with a human-in-the-loop browser assistant.**

A full-stack project (Node.js · React · LLMs · Playwright) that I designed and built end-to-end to solve my own job search: aggregating offers across Switzerland and Europe, scoring how well each one fits my profile, and adapting my application documents without destroying their formatting.

![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Playwright](https://img.shields.io/badge/Playwright-Chromium-2EAD33?logo=playwright&logoColor=white)
![LLM](https://img.shields.io/badge/LLM-DeepSeek%20(OpenAI--compatible)-4f6df5)
![Python](https://img.shields.io/badge/Evaluation-Python%20%2F%20Jupyter-3776AB?logo=python&logoColor=white)

<p align="center">
  <img src="docs/jobai-demo.gif" alt="JobAI walkthrough: CV upload, job preferences, ranked Swiss job offers, live portal health, and reviewing AI-suggested CV changes" width="900">
  <br>
  <sub>Real search results from Swiss portals · fictional sample CV · LLM in mock mode</sub>
</p>

---

## Highlights

| | |
|---|---|
| 🔍 **Multi-source aggregation** | Parallel search across 5 global APIs (Adzuna, Remotive, Arbeitnow, France Travail, Greenhouse) and 13 Swiss portals (jobs.ch, jobup.ch, Job-Room, SwissDevJobs, …), with de-duplication and automatic Swiss detection from the location. |
| 🏢 **Direct ATS integration** | Reads the official Greenhouse Job Board API of **43 tech companies** (Anthropic, Stripe, Databricks, DeepMind, Scale AI, Cloudflare, …) — offers come straight from the source, before they reach aggregators. |
| 🎯 **LLM fit scoring** | Each offer is scored 0–100 against the parsed CV, with structured JSON output and a repair step for malformed model responses. |
| 📊 **Measured, not assumed** | A [Jupyter evaluation](#-evaluation) compares the LLM ranker with sentence-transformer embeddings and TF-IDF using Precision@5, NDCG@10, MRR and ROC-AUC. |
| 📄 **Format-preserving CV tailoring** | Accepted edits are applied *inside the original .docx XML* — fonts, tables, colours and bullets are kept. Every change is reviewed individually (accept / reject / edit) before export. |
| 🤖 **Human-in-the-loop auto-apply** | Playwright pre-fills Greenhouse, Lever and generic forms; nothing is submitted until the user confirms. |
| 🔗 **Offers that don't disappear** | Job pages are cached at search time (HTML + screenshot) and dead links are detected in EN / FR / DE / IT / NL. |
| 🩺 **Live portal health** | A dashboard tracks success rate, latency and last error per portal, so a broken integration is visible immediately. |

---

## Architecture

```mermaid
flowchart LR
    U[React frontend] -->|REST| API[Express API]
    API --> CV[CV parsing<br/>pdf-parse · mammoth]
    API --> S[Search orchestrator]
    S --> G[Global APIs<br/>Adzuna · Remotive · Arbeitnow<br/>France Travail · Greenhouse]
    S --> CH[13 Swiss portals]
    S --> H[(Portal health stats)]
    API --> LLM[LLM service<br/>parse · rank · score<br/>cover letter · CV adaptation]
    API --> D[Document engine<br/>DOCX / print-ready HTML<br/>in-place .docx editing]
    API --> PW[Playwright<br/>page cache · auto-fill]
    API --> LV[Link validator]
```

**User flow:** upload CV → choose countries & portals → AI-ranked results → review suggested CV changes side by side with the original → download tailored CV + cover letter → assisted application.

---

## 📊 Evaluation

A ranking system without an evaluation harness is a guess, not a model. [`notebooks/evaluation.ipynb`](./notebooks/evaluation.ipynb) benchmarks three job–CV fit methods on a hand-labeled set of 15 postings:

| Method | Role |
|---|---|
| LLM scoring | Current production ranker |
| Sentence-transformer embeddings + cosine | Free, fast, deterministic baseline |
| TF-IDF + cosine | Lexical sanity-check baseline |

**Findings**
- The **LLM is the strongest ranker** on all four metrics — it reasons about transferable experience, not just word overlap.
- **Embeddings come surprisingly close** at near-zero marginal cost (~5 ms/job on CPU vs ~1 s and an API call per job for the LLM). This motivates a **two-stage design**: embeddings for retrieval, LLM re-ranking of the top 20 only.
- **TF-IDF lags both**, confirming that semantic similarity matters more than keyword matching.
- **Known failure modes**, documented honestly: hard requirements (e.g. a mandatory PhD) and under-levelled roles are not penalised by any method → next step is a level/requirement filter and a larger labeled set (n≈200).

LLM scores are cached so the notebook reproduces without an API key. See [`notebooks/README.md`](./notebooks/README.md).

---

## Engineering decisions

**Respecting platform terms — no LinkedIn, no Indeed.**
Both forbid automated access in their Terms of Service (LinkedIn User Agreement §8.2, Indeed ToS §3). Integrating them would put users in breach of their own agreements, so the search relies on official or public APIs instead, plus direct ATS feeds. Trade-off: fewer listings, in exchange for a project that can be shared and used without legal ambiguity — and for AI / data roles, ATS feeds are often the *earliest* source of an offer anyway.

**Keeping the user's CV design intact.**
Regenerating a CV from structured data always produced a generic document. Instead, accepted changes are matched against the text of the original `.docx` and replaced in place (exact match first, then paragraph-level match that keeps paragraph and run properties). Changes that can't be located are reported back to the UI instead of being silently dropped.

**Security for a tool that handles personal data.**
- Path-traversal protection on every file route (shared `safePath` helper)
- Headless-browser and HTTP fetches restricted to public `http(s)` URLs — redirects to localhost / LAN are blocked (SSRF protection)
- Cached third-party pages are HTML-escaped and served in a CSP sandbox
- API rate limiting

**Works without an API key.** With no `DEEPSEEK_API_KEY`, the backend runs in **mock mode** with realistic sample data, so the whole UI can be explored for free.

---

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 18, axios, react-dropzone, framer-motion |
| Backend | Node.js, Express, express-rate-limit, multer |
| AI | DeepSeek `deepseek-v4-pro` via an OpenAI-compatible API (swappable) |
| Documents | docx, JSZip (in-place .docx editing), mammoth, pdf-parse |
| Automation | Playwright (Chromium) — page caching, form pre-filling |
| Evaluation | Python, Jupyter, sentence-transformers, scikit-learn |

---

## Try it

### Standalone demo (no install)
Download [`demo/JobAI_demo.html`](./demo/JobAI_demo.html) and open it in a browser — it walks through the full flow with sample data.

### Run locally

```bash
git clone https://github.com/MariusSH/job-search-engine.git
cd job-search-engine
npm run install:all          # also installs Playwright's Chromium

cd backend && cp .env.example .env
# Optional: set DEEPSEEK_API_KEY — leave it empty to run in mock mode

cd .. && npm run dev         # backend on :3001, frontend on :3000
```

Then open http://localhost:3000. Optional keys (Adzuna, France Travail) are documented in [`backend/.env.example`](./backend/.env.example).

---

## Project structure

```
job-search-engine/
├── backend/
│   ├── server.js                    # Express entry point, rate limiting, static files
│   ├── routes/                      # cv · jobs · documents · applications · portals
│   ├── services/
│   │   ├── claudeService.js         # LLM calls (DeepSeek; name kept for import compatibility)
│   │   ├── multiPortalSearch.js     # Global APIs + Greenhouse ATS
│   │   ├── swissPortalSearch.js     # 13 Swiss portals
│   │   ├── pageCache.js             # Offer snapshots (HTML + screenshot)
│   │   ├── linkValidator.js         # Multilingual dead-link detection
│   │   ├── applicationService.js    # Playwright auto-fill
│   │   ├── portalHealth.js          # Per-portal live stats
│   │   └── safePath.js              # Path-traversal & SSRF guards
│   └── data/greenhouseCompanies.js  # 43 verified Greenhouse boards
├── frontend/src/components/         # Upload → preferences → results → review → apply
├── notebooks/                       # Ranking evaluation (Python / Jupyter)
└── demo/JobAI_demo.html             # Zero-install demo
```

<details>
<summary><strong>API reference</strong></summary>

### CV
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/cv/upload` | Upload + parse CV (multipart, field `cv`) |
| POST | `/api/cv/parse` | Structured LLM parse of raw CV text |
| GET | `/api/cv/:fileId` | Download the original CV |

### Jobs
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/jobs/portals` | Available portals and countries |
| POST | `/api/jobs/suggest-titles` | AI-suggested job titles |
| POST | `/api/jobs/search` | Parallel multi-portal search + AI ranking |
| POST | `/api/jobs/score` | Score a single job against the CV |
| POST | `/api/jobs/generate-materials` | Cover letter + adapted CV |
| GET | `/api/jobs/:jobId/cached-page` | Cached snapshot of the offer |
| POST | `/api/jobs/check-links` | Batch link health check |

### Documents
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/documents/adapt-original-cv` | Apply accepted changes inside the original .docx |
| POST | `/api/documents/review` | Merge accepted changes into a new DOCX |
| POST | `/api/documents/cover-letter` | Cover letter as DOCX |
| POST | `/api/documents/review-pdf` · `/cover-letter-pdf` | Print-ready HTML for PDF export |

### Applications & portals
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/applications/auto-fill` | Open a browser and pre-fill the form |
| POST | `/api/applications/confirm-submit/:id` | Submit after user confirmation |
| DELETE | `/api/applications/cancel/:id` | Cancel a pending application |
| GET | `/api/portals/health` | Per-portal success rate, latency, last error |

</details>

---

## Roadmap

- Two-stage ranking (embeddings retrieval → LLM re-ranking) to cut LLM cost
- Seniority / hard-requirement filter on top of the fit score
- Larger labeled evaluation set (n≈200)
- Production hardening: authentication, PostgreSQL storage, Redis for pending applications, automatic clean-up of uploaded CVs (GDPR)
- Automated test suite

---

## License

**© 2026 MariusSH. All rights reserved.**

This source code is published for transparency and personal review only. No license is granted to copy, modify, distribute, sublicense, or use any portion of this code or its generated outputs, in whole or in part, for any purpose without prior **written permission from the author**.

Forking on GitHub is permitted as required by GitHub's Terms of Service, but does not grant any other rights. Pull requests are not accepted at this time. For licensing inquiries, please open a GitHub issue.
