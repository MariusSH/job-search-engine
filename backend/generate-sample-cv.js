/**
 * Generate a realistic sample CV as a .docx for testing the upload + parse + adapt flow.
 * Run: node backend/generate-sample-cv.js
 * Output: backend/sample-cv-maria.docx
 */

const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  AlignmentType, BorderStyle,
} = require("docx");

const heading = (text) =>
  new Paragraph({
    text,
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 120 },
    border: { bottom: { color: "888888", space: 1, style: BorderStyle.SINGLE, size: 6 } },
  });

const para = (text, opts = {}) =>
  new Paragraph({
    children: [new TextRun({ text, ...opts })],
    spacing: { after: 80 },
  });

const bullet = (text) =>
  new Paragraph({
    text,
    bullet: { level: 0 },
    spacing: { after: 60 },
  });

const expEntry = (title, company, duration, location, bullets) => [
  new Paragraph({
    children: [
      new TextRun({ text: title, bold: true, size: 24 }),
    ],
    spacing: { before: 160, after: 0 },
  }),
  new Paragraph({
    children: [
      new TextRun({ text: company, italics: true, size: 22, color: "555555" }),
      new TextRun({ text: `   ·   ${location}   ·   ${duration}`, size: 20, color: "888888" }),
    ],
    spacing: { after: 80 },
  }),
  ...bullets.map(bullet),
];

const eduEntry = (degree, institution, year, details) => [
  new Paragraph({
    children: [new TextRun({ text: degree, bold: true, size: 22 })],
    spacing: { before: 120, after: 0 },
  }),
  new Paragraph({
    children: [
      new TextRun({ text: institution, italics: true, size: 21, color: "555555" }),
      new TextRun({ text: `   ·   ${year}`, size: 20, color: "888888" }),
    ],
    spacing: { after: details ? 40 : 80 },
  }),
  ...(details ? [para(details, { size: 20, color: "555555" })] : []),
];

const doc = new Document({
  creator: "JobAI Sample Generator",
  title: "Sample CV — Maria Doe",
  sections: [{
    properties: { page: { margin: { top: 720, bottom: 720, left: 1080, right: 1080 } } },
    children: [
      // Header — name, headline, contact
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "Maria Doe", bold: true, size: 44 })],
        spacing: { after: 80 },
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "Senior Data Scientist  |  Google Cloud Certified  |  ML Platform Lead", italics: true, size: 22, color: "444444" })],
        spacing: { after: 80 },
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "maria.doe@example.com   ·   +41 79 123 45 67   ·   Zurich, Switzerland", size: 20, color: "555555" })],
        spacing: { after: 40 },
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: "linkedin.com/in/mariadoe", size: 20, color: "4f6df5" }),
          new TextRun({ text: "   ·   ", size: 20, color: "888888" }),
          new TextRun({ text: "github.com/mariadoe", size: 20, color: "4f6df5" }),
          new TextRun({ text: "   ·   ", size: 20, color: "888888" }),
          new TextRun({ text: "mariadoe.dev", size: 20, color: "4f6df5" }),
        ],
        spacing: { after: 240 },
      }),

      // Summary
      heading("Summary"),
      para(
        "Data scientist with 6 years of experience designing and deploying ML systems at scale. " +
        "Specialized in recommendation systems, ranking, and large-language-model applications. " +
        "Comfortable owning end-to-end ML pipelines from data ingestion to production monitoring, " +
        "with a strong track record of mentoring junior engineers and translating ambiguous business " +
        "problems into measurable improvements.",
        { size: 22 }
      ),

      // Experience
      heading("Experience"),
      ...expEntry(
        "Senior Data Scientist",
        "Acme AI",
        "Mar 2022 – Present",
        "Zurich, Switzerland",
        [
          "Designed and shipped a hybrid recommendation engine serving 2M weekly active users, lifting engagement +18% over the previous heuristic baseline.",
          "Led the migration of the ML platform from on-prem Hadoop to GCP (Vertex AI + BigQuery), cutting end-to-end training time from 11 hours to 90 minutes.",
          "Mentored 3 junior data scientists on experiment design, A/B testing, and offline-online evaluation alignment.",
          "Owned production model monitoring (drift, calibration, fairness slices) and the retraining playbook used by the rest of the team.",
        ]
      ),
      ...expEntry(
        "Data Scientist",
        "Startup Bank GmbH",
        "Sep 2020 – Feb 2022",
        "Berlin, Germany",
        [
          "Built churn-prediction and lifetime-value models that informed retention spending across 4 product lines.",
          "Designed and implemented the company's first internal A/B testing framework on top of Snowflake, adopted by Product and Marketing.",
          "Productionized models in Python + FastAPI on Kubernetes, with feature pipelines in Airflow.",
        ]
      ),
      ...expEntry(
        "Junior Data Scientist",
        "Adtech Co.",
        "Jul 2019 – Aug 2020",
        "Lausanne, Switzerland",
        [
          "Implemented click-through-rate prediction models (XGBoost, LightGBM) for display-ad bidding.",
          "Reduced feature pipeline runtime by 60% through PySpark optimisation and partitioned storage.",
        ]
      ),

      // Education
      heading("Education"),
      ...eduEntry(
        "MSc Computer Science — Machine Learning",
        "ETH Zurich",
        "2017 – 2019",
        "Thesis: 'Counterfactual fairness in recommender systems' (grade 5.75/6)."
      ),
      ...eduEntry(
        "BSc Mathematics & Computer Science",
        "EPFL",
        "2014 – 2017",
        ""
      ),

      // Projects
      heading("Projects"),
      ...expEntry(
        "Open-source: feast-monitor",
        "github.com/mariadoe/feast-monitor",
        "2024 – Present",
        "Side project",
        [
          "Lightweight drift-monitoring sidecar for Feast feature stores, ~600 GitHub stars.",
          "Detects population shift and feature freshness lags, sends Slack alerts.",
        ]
      ),

      // Skills
      heading("Skills"),
      para("Python, SQL, PyTorch, TensorFlow, scikit-learn, Spark, Airflow, dbt, Vertex AI, BigQuery, Docker, Kubernetes, Terraform, FastAPI, React (basic), Git, CI/CD",
        { size: 22 }
      ),

      // Languages
      heading("Languages"),
      para("English (fluent)   ·   French (native)   ·   German (B2)   ·   Italian (A2)", { size: 22 }),

      // Awards
      heading("Awards"),
      bullet("Acme AI — Engineering Excellence Award, 2024"),
      bullet("Google Cloud Hero (Vertex AI track), 2023"),
      bullet("ETH Zurich — Master's Excellence Scholarship, 2017–2019"),

      // Volunteering
      heading("Volunteering"),
      bullet("Mentor at Girls Who Code — Zurich chapter (2020–present): pair programming, career coaching, ML curriculum reviews."),
    ],
  }],
});

(async () => {
  const buffer = await Packer.toBuffer(doc);
  const outPath = path.join(__dirname, "sample-cv-maria.docx");
  fs.writeFileSync(outPath, buffer);
  console.log(`Wrote ${outPath} (${buffer.length} bytes)`);
})();
