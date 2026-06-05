# ⚡ JobAI — AI-Powered Job Search Engine

An end-to-end AI-powered job search and application platform. Upload your CV, define your interests, let AI find the best-matching jobs, generate tailored cover letters and adapted CVs, then auto-fill applications on external portals.

---

## Features

| Feature | Description |
|---|---|
| 📄 CV Upload & Parsing | PDF, DOCX, TXT — DeepSeek extracts structured profile data |
| 🎯 Job Suggestions | AI suggests additional roles based on your profile |
| 🔍 Job Search | Multi-portal search (Adzuna, Remotive, Arbeitnow, France Travail, Swiss portals) |
| 📊 Fit Scoring | Each job scored 0–100 against your skills & experience |
| ✍️ Cover Letter | Personalized cover letters generated per job |
| 📋 CV Adaptation | CV reordered/reworded to match each role; **changes highlighted in yellow** in DOCX |
| 🤖 Auto-Apply | Playwright browser automation fills forms on Greenhouse, Lever, LinkedIn, and generic portals |
| ✅ Human-in-the-Loop | You always review and confirm before any submission |

---

## Tech Stack

- **Backend**: Node.js + Express
- **Frontend**: React 18
- **AI**: DeepSeek API (OpenAI-compatible) — `deepseek-v4-pro`
- **Job Search**: Adzuna, Remotive, Arbeitnow, France Travail, jobs.ch / jobup.ch / JobScout24 / Job-Room / SwissDevJobs / ICTjobs (Indeed MCP disabled under DeepSeek)
- **Auto-Apply**: Playwright (Chromium)
- **Document Generation**: docx library (DOCX output)
- **CV Parsing**: pdf-parse + mammoth

---

## Project Structure

```
job-search-engine/
├── backend/
│   ├── server.js                  # Express app entry point
│   ├── routes/
│   │   ├── cv.js                  # CV upload & parse endpoints
│   │   ├── jobs.js                # Search, score, generate materials
│   │   ├── applications.js        # Auto-fill & submit
│   │   └── documents.js           # DOCX generation
│   ├── services/
│   │   ├── claudeService.js       # All AI calls (DeepSeek — filename kept for import compatibility)
│   │   └── applicationService.js  # Playwright browser automation
│   ├── uploads/                   # Uploaded CVs (gitignored)
│   ├── outputs/                   # Generated DOCX files (gitignored)
│   └── .env.example
├── frontend/
│   ├── public/
│   │   └── index.html
│   └── src/
│       ├── App.js                 # Root + step routing
│       ├── App.css                # Global styles
│       └── components/
│           ├── CVUpload.js        # Step 1: drag-drop CV upload
│           ├── JobPreferences.js  # Step 2: interests + AI suggestions
│           ├── JobResults.js      # Step 3: job list with scores
│           ├── ApplicationManager.js # Step 4: apply/auto-fill
│           └── StepIndicator.js   # Progress bar
├── package.json                   # Workspace root
└── README.md
```

---

## Setup

### 1. Clone & Install

```bash
git clone <your-repo>
cd job-search-engine
npm run install:all
```

### 2. Configure Environment

```bash
cd backend
cp .env.example .env
# Edit .env and set your DEEPSEEK_API_KEY (or leave blank to run in mock mode)
```

```env
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_MODEL=deepseek-v4-pro
DEEPSEEK_BASE_URL=https://api.deepseek.com
PORT=3001
BROWSER_HEADLESS=false   # Keep false to see auto-fill in action
```

> If `DEEPSEEK_API_KEY` is empty, the backend runs in **mock mode** with sample data — useful for local UI work without API costs.

### 3. Install Playwright Browser

```bash
cd backend
npx playwright install chromium
```

### 4. Run in Development

```bash
# From project root — starts both backend (3001) and frontend (3000)
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

---

## API Reference

### CV

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/cv/upload` | Upload + parse CV (multipart/form-data, field: `cv`) |
| GET | `/api/cv/:fileId` | Download original CV |

### Jobs

| Method | Endpoint | Body | Description |
|---|---|---|---|
| POST | `/api/jobs/suggest-titles` | `{ cvData, userInterests[] }` | AI-suggested job titles |
| POST | `/api/jobs/search` | `{ jobTitles[], location, cvData }` | Search + rank jobs via Indeed |
| POST | `/api/jobs/score` | `{ cvData, job }` | Score a single job fit |
| POST | `/api/jobs/generate-materials` | `{ cvData, job }` | Cover letter + adapted CV |

### Applications

| Method | Endpoint | Body | Description |
|---|---|---|---|
| POST | `/api/applications/auto-fill` | `{ job, cvData, coverLetter }` | Open browser, fill form |
| POST | `/api/applications/confirm-submit/:id` | — | Confirm and submit filled form |
| DELETE | `/api/applications/cancel/:id` | — | Cancel pending application |

### Documents

| Method | Endpoint | Body | Description |
|---|---|---|---|
| POST | `/api/documents/cover-letter` | `{ coverLetter, cvData, jobTitle, company }` | Generate DOCX cover letter |
| POST | `/api/documents/adapted-cv` | `{ adaptedCV, changes, originalCV }` | Generate DOCX with highlighted changes |

---

## Auto-Apply: Supported Portals

| Portal | Support Level |
|---|---|
| **Greenhouse** | ✅ Full (name, email, phone, cover letter) |
| **Lever** | ✅ Full (name, email, phone, cover letter) |
| **LinkedIn Easy Apply** | ⚠️ Partial (phone field, rest manual) |
| **Workday** | ⚠️ Opens browser, manual (complex React app) |
| **Generic HTML forms** | ✅ Best-effort by label/name/placeholder matching |

> The browser always stays open for you to review before confirming submission.

---

## CV Changes Highlighting

When an adapted CV is downloaded as DOCX:
- 🟡 **Yellow highlight** = sections rewritten to better match the job
- 🟠 **Orange text** = fields reordered or emphasis changed

Changes are shown in a diff view in the UI before downloading.

---

## Production Considerations

- Replace in-memory `pendingApplications` Map with Redis
- Add authentication (JWT or OAuth)
- Store CV data in a proper database (PostgreSQL)
- Run Playwright in headless mode (`BROWSER_HEADLESS=true`)
- Add rate limiting per user
- Consider GDPR/data-privacy for CV storage

---

## License

**© 2026 MariusSH. All rights reserved.**

This source code is published publicly for transparency and personal review only.
No license is granted to copy, modify, distribute, sublicense, or use any portion of
this code or its generated outputs, in source or compiled form, in whole or in part,
for any purpose without prior **written permission from the author**.

Forking on GitHub is permitted as required by GitHub's Terms of Service, but does
not grant any other rights. Pull requests are not accepted at this time.

For licensing inquiries, please open a GitHub issue on this repository.

---

## Standalone Demo

`demo/JobAI_demo.html` — open directly in any browser (no server needed).

Includes the full 5-step UX: CV upload → portal selection → job search & match → CV tailoring with track-changes → cover letter review & edit → apply with separate PDF/Word downloads per document.
