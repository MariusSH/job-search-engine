const express = require("express");
const path = require("path");
const fs = require("fs");
const JSZip = require("jszip");
const {
  Document, Paragraph, TextRun, HeadingLevel, AlignmentType,
  BorderStyle, ShadingType, UnderlineType,
} = require("docx");
const { Packer } = require("docx");
const { v4: uuidv4 } = require("uuid");
const { safeJoin } = require("../services/safePath");

const router = express.Router();

const HIGHLIGHT_COLOR = "FFEB3B"; // Yellow highlight for changed sections
const CHANGE_COLOR = "FF5722"; // Orange/red text for changed text

/**
 * POST /api/documents/cover-letter
 * Generate a DOCX cover letter
 */
router.post("/cover-letter", async (req, res) => {
  const { coverLetter, cvData, jobTitle, company } = req.body;

  try {
    const paragraphs = coverLetter.split("\n").filter((p) => p.trim());

    const doc = new Document({
      sections: [
        {
          children: [
            // Header with candidate info
            new Paragraph({
              children: [new TextRun({ text: cvData.name, bold: true, size: 28 })],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: `${cvData.email} | ${cvData.phone || ""} | ${cvData.location || ""}`, size: 20, color: "666666" }),
              ],
            }),
            new Paragraph({ text: "" }),
            new Paragraph({
              children: [new TextRun({ text: new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }), size: 22 })],
            }),
            new Paragraph({ text: "" }),
            new Paragraph({
              children: [new TextRun({ text: `Re: ${jobTitle} position at ${company}`, bold: true, size: 22 })],
            }),
            new Paragraph({ text: "" }),
            // Cover letter body
            ...paragraphs.map(
              (para) =>
                new Paragraph({
                  children: [new TextRun({ text: para, size: 22 })],
                  spacing: { after: 200 },
                })
            ),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    const filename = `cover_letter_${company.replace(/\s+/g, "_")}_${uuidv4().slice(0, 8)}.docx`;
    const outputPath = path.join(__dirname, "../outputs", filename);
    fs.writeFileSync(outputPath, buffer);

    res.json({ success: true, filename, downloadPath: `/outputs/${filename}` });
  } catch (err) {
    res.status(500).json({ error: "Cover letter generation failed: " + err.message });
  }
});

/**
 * POST /api/documents/adapted-cv
 * Generate an adapted CV DOCX with changed sections highlighted
 */
router.post("/adapted-cv", async (req, res) => {
  const { adaptedCV, changes, originalCV } = req.body;

  // Build a set of changed fields for easy lookup
  const changedFields = new Set(changes?.map((c) => c.field) || []);

  try {
    const isChanged = (field) => changedFields.has(field);

    const children = [];

    // Name (header)
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        children: [
          new TextRun({
            text: adaptedCV.name,
            bold: true,
            size: 36,
            color: isChanged("name") ? CHANGE_COLOR : "000000",
          }),
        ],
        alignment: AlignmentType.CENTER,
      })
    );

    // Contact info
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: [adaptedCV.email, adaptedCV.phone, adaptedCV.location]
              .filter(Boolean)
              .join(" | "),
            size: 20,
            color: "444444",
          }),
        ],
        spacing: { after: 300 },
      })
    );

    // Summary
    if (adaptedCV.summary) {
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "PROFESSIONAL SUMMARY", bold: true, size: 24 })] })
      );
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: adaptedCV.summary,
              size: 22,
              color: isChanged("summary") ? CHANGE_COLOR : "000000",
              highlight: isChanged("summary") ? HIGHLIGHT_COLOR : undefined,
            }),
          ],
          spacing: { after: 300 },
        })
      );
    }

    // Skills
    if (adaptedCV.skills?.length) {
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "SKILLS", bold: true, size: 24 })] })
      );
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: adaptedCV.skills.join(" • "),
              size: 22,
              color: isChanged("skills") ? CHANGE_COLOR : "000000",
              highlight: isChanged("skills") ? HIGHLIGHT_COLOR : undefined,
            }),
          ],
          spacing: { after: 300 },
        })
      );
    }

    // Experience
    if (adaptedCV.experience?.length) {
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "EXPERIENCE", bold: true, size: 24 })] })
      );
      adaptedCV.experience.forEach((exp, i) => {
        const originalExp = (originalCV?.experience || [])[i];
        const expChanged = originalExp && exp.description !== originalExp.description;

        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: exp.title, bold: true, size: 22 }),
              new TextRun({ text: ` — ${exp.company}`, size: 22, color: "555555" }),
              new TextRun({ text: exp.duration ? `  (${exp.duration})` : "", size: 20, color: "888888" }),
            ],
          })
        );
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: exp.description || "",
                size: 21,
                color: expChanged ? CHANGE_COLOR : "222222",
                highlight: expChanged ? HIGHLIGHT_COLOR : undefined,
              }),
            ],
            spacing: { after: 200 },
          })
        );
      });
    }

    // Education
    if (adaptedCV.education?.length) {
      children.push(
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "EDUCATION", bold: true, size: 24 })] })
      );
      adaptedCV.education.forEach((edu) => {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: edu.degree, bold: true, size: 22 }),
              new TextRun({ text: ` — ${edu.institution}`, size: 22, color: "555555" }),
              new TextRun({ text: edu.year ? `  (${edu.year})` : "", size: 20, color: "888888" }),
            ],
            spacing: { after: 200 },
          })
        );
      });
    }

    // Changes legend (if any changes)
    if (changes?.length) {
      children.push(new Paragraph({ text: "" }));
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `⚡ ${changes.length} section(s) adapted for this role — highlighted in yellow`, size: 18, color: "888888", italics: true }),
          ],
        })
      );
    }

    const doc = new Document({ sections: [{ children }] });
    const buffer = await Packer.toBuffer(doc);
    const filename = `adapted_cv_${uuidv4().slice(0, 8)}.docx`;
    const outputPath = path.join(__dirname, "../outputs", filename);
    fs.writeFileSync(outputPath, buffer);

    res.json({ success: true, filename, downloadPath: `/outputs/${filename}`, changesCount: changes?.length || 0 });
  } catch (err) {
    res.status(500).json({ error: "Adapted CV generation failed: " + err.message });
  }
});

/**
 * POST /api/documents/review
 * Accept the user's per-change decisions and generate a final merged CV DOCX.
 *
 * Body:
 *   originalCV  – the parsed CV object (source of truth for rejected changes)
 *   adaptedCV   – the AI-proposed CV object (source of truth for accepted changes)
 *   changes     – array of { id, field, original, adapted, reason }
 *   decisions   – object keyed by change id: { "0": "accepted"|"rejected", ... }
 *   jobTitle    – string (used in filename / footer)
 *   company     – string
 */
router.post("/review", async (req, res) => {
  const { originalCV, adaptedCV, changes = [], decisions = {}, jobTitle, company } = req.body;

  if (!originalCV || !adaptedCV) {
    return res.status(400).json({ error: "originalCV and adaptedCV are required" });
  }

  try {
    // Build the merged CV: start from a deep clone of originalCV, then apply
    // each accepted change's `adapted` text directly to its field path.
    // This preserves user modifications since change.adapted carries the latest
    // edited value (originally AI-suggested, optionally rewritten by user).
    const merged = JSON.parse(JSON.stringify(originalCV));
    const acceptedFields = new Set();

    const applyChange = (target, field, value) => {
      if (!field) return false;
      // Top-level scalar fields
      if (["name", "headline", "summary", "phone", "email", "location"].includes(field)) {
        target[field] = value;
        return true;
      }
      // experience[i].subfield
      const expMatch = field.match(/^experience\[(\d+)\]\.(\w+)$/i);
      if (expMatch) {
        const i = parseInt(expMatch[1], 10);
        const sub = expMatch[2];
        if (!Array.isArray(target.experience)) target.experience = [];
        if (!target.experience[i]) target.experience[i] = {};
        target.experience[i][sub] = value;
        return true;
      }
      // education[i].subfield
      const eduMatch = field.match(/^education\[(\d+)\]\.(\w+)$/i);
      if (eduMatch) {
        const i = parseInt(eduMatch[1], 10);
        const sub = eduMatch[2];
        if (!Array.isArray(target.education)) target.education = [];
        if (!target.education[i]) target.education[i] = {};
        target.education[i][sub] = value;
        return true;
      }
      // projects[i].subfield
      const projMatch = field.match(/^projects?\[(\d+)\]\.(\w+)$/i);
      if (projMatch) {
        const i = parseInt(projMatch[1], 10);
        const sub = projMatch[2];
        if (!Array.isArray(target.projects)) target.projects = [];
        if (!target.projects[i]) target.projects[i] = {};
        target.projects[i][sub] = value;
        return true;
      }
      return false;
    };

    changes.forEach((change) => {
      const dec = decisions[String(change.id)];
      if (dec !== "accepted") return;
      acceptedFields.add(change.field);

      // Skills change uses the reordered array from adaptedCV, not the change.adapted string
      if (change.field === "skills" || change.field === "skills order") {
        if (Array.isArray(adaptedCV.skills)) merged.skills = adaptedCV.skills;
        return;
      }
      // All other fields: write change.adapted directly into merged at the path
      applyChange(merged, change.field, change.adapted);
    });

    // ── DOCX builder ────────────────────────────────────────────────────────
    const ACCEPTED_BG  = "E8F5E9"; // very light green
    const REJECTED_BG  = "FFEBEE"; // very light red  (not used inline, just for legend)
    const NEUTRAL_TEXT = "111111";
    const MUTED_TEXT   = "555555";
    const DIM_TEXT     = "888888";

    const sectionHeader = (text) =>
      new Paragraph({
        spacing: { before: 320, after: 80 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" } },
        children: [
          new TextRun({ text: text.toUpperCase(), bold: true, size: 20, color: "444444", characterSpacing: 40 }),
        ],
      });

    // Final document: render accepted edits as plain text (no green highlight) so the
    // downloaded CV looks clean. The highlight stays in the on-screen review view only.
    const highlight = (text /* , accept */) =>
      new TextRun({ text, size: 22, color: NEUTRAL_TEXT });

    const children = [];

    // helper: did any accepted change target this path (e.g. "experience[0].title")?
    const fieldAccepted = (path) => acceptedFields.has(path);
    const expFieldAccepted = (i, sub) => fieldAccepted(`experience[${i}].${sub}`);
    const eduFieldAccepted = (i, sub) => fieldAccepted(`education[${i}].${sub}`);

    // ── Header ──
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: merged.name,
            bold: true, size: 32,
            color: NEUTRAL_TEXT,
          }),
        ],
      })
    );
    if (merged.headline) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: merged.headline,
              italics: true, size: 22, color: "444444",
            }),
          ],
        })
      );
    }
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: [merged.email, merged.phone, merged.location].filter(Boolean).join("  |  "),
            size: 19, color: MUTED_TEXT,
          }),
        ],
      })
    );
    if (Array.isArray(merged.links) && merged.links.length > 0) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 320 },
          children: [
            new TextRun({
              text: merged.links.join("  ·  "),
              size: 18, color: "4f6df5",
            }),
          ],
        })
      );
    } else {
      children.push(new Paragraph({ spacing: { after: 240 } }));
    }

    // ── Summary ──
    if (merged.summary) {
      children.push(sectionHeader("Professional Summary"));
      children.push(
        new Paragraph({
          spacing: { after: 200 },
          children: [highlight(merged.summary, fieldAccepted("summary"))],
        })
      );
    }

    // ── Skills ──
    if (merged.skills?.length) {
      const skillsChanged = acceptedFields.has("skills") || acceptedFields.has("skills order");
      children.push(sectionHeader("Skills"));
      children.push(
        new Paragraph({
          spacing: { after: 200 },
          children: [highlight(merged.skills.join("  •  "), skillsChanged)],
        })
      );
    }

    // ── Experience ──
    if (merged.experience?.length) {
      children.push(sectionHeader("Experience"));
      merged.experience.forEach((exp, i) => {
        children.push(
          new Paragraph({
            spacing: { before: 160, after: 40 },
            children: [
              new TextRun({ text: exp.title, bold: true, size: 22, color: NEUTRAL_TEXT }),
              new TextRun({ text: `  —  ${exp.company}`, size: 22, color: MUTED_TEXT }),
              new TextRun({ text: exp.duration ? `   (${exp.duration})` : "", size: 20, color: DIM_TEXT }),
            ],
          })
        );
        // Description with bullet preservation
        const desc = exp.description || "";
        const descAccepted = expFieldAccepted(i, "description");
        if (/\n/.test(desc)) {
          const bullets = desc.split(/\n+/).map((l) => l.trim().replace(/^[•\-*]\s*/, "")).filter(Boolean);
          bullets.forEach((b) => {
            children.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 60 },
                children: [highlight(b, descAccepted)],
              })
            );
          });
        } else if (desc) {
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [highlight(desc, descAccepted)],
            })
          );
        }
      });
    }

    // ── Education ──
    if (merged.education?.length) {
      children.push(sectionHeader("Education"));
      merged.education.forEach((edu, i) => {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 40 },
            children: [
              new TextRun({ text: edu.degree, bold: true, size: 22, color: NEUTRAL_TEXT }),
              new TextRun({ text: `  —  ${edu.institution}`, size: 22, color: MUTED_TEXT }),
              new TextRun({ text: edu.year ? `   (${edu.year})` : "", size: 20, color: DIM_TEXT }),
            ],
          })
        );
        if (edu.details) {
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [new TextRun({ text: edu.details, size: 20, color: MUTED_TEXT })],
            })
          );
        }
      });
    }

    // ── Projects ──
    if (merged.projects?.length) {
      children.push(sectionHeader("Projects"));
      merged.projects.forEach((proj) => {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 40 },
            children: [new TextRun({ text: proj.name || "", bold: true, size: 22, color: NEUTRAL_TEXT })],
          })
        );
        if (proj.description) {
          const desc = proj.description;
          if (/\n/.test(desc)) {
            desc.split(/\n+/).map((l) => l.trim().replace(/^[•\-*]\s*/, "")).filter(Boolean).forEach((b) => {
              children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: b, size: 21 })] }));
            });
          } else {
            children.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: desc, size: 21 })] }));
          }
        }
        if (Array.isArray(proj.technologies) && proj.technologies.length) {
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [new TextRun({ text: proj.technologies.join("  ·  "), size: 19, color: MUTED_TEXT, italics: true })],
            })
          );
        }
      });
    }

    // ── Awards ──
    if (merged.awards?.length) {
      children.push(sectionHeader("Awards"));
      merged.awards.forEach((a) => {
        children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: a, size: 21 })] }));
      });
    }

    // ── Publications ──
    if (merged.publications?.length) {
      children.push(sectionHeader("Publications"));
      merged.publications.forEach((p) => {
        children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: p, size: 21 })] }));
      });
    }

    // ── Languages ──
    if (merged.languages?.length) {
      children.push(sectionHeader("Languages"));
      children.push(
        new Paragraph({
          spacing: { after: 160 },
          children: [new TextRun({ text: merged.languages.join("  ·  "), size: 21, color: NEUTRAL_TEXT })],
        })
      );
    }

    // ── Certifications ──
    if (merged.certifications?.length) {
      children.push(sectionHeader("Certifications"));
      merged.certifications.forEach((c) => {
        children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: c, size: 21 })] }));
      });
    }

    // ── Extra / custom sections ──
    if (Array.isArray(merged.extraSections) && merged.extraSections.length) {
      merged.extraSections.forEach((sec) => {
        if (!sec || !sec.content) return;
        children.push(sectionHeader(sec.heading || "Additional"));
        const content = String(sec.content);
        if (/\n/.test(content)) {
          content.split(/\n+/).map((l) => l.trim().replace(/^[•\-*]\s*/, "")).filter(Boolean).forEach((b) => {
            children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: b, size: 21 })] }));
          });
        } else {
          children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: content, size: 21 })] }));
        }
      });
    }

    // ── Legend footer ──
    const acceptedCount = Object.values(decisions).filter((d) => d === "accepted").length;
    const rejectedCount = Object.values(decisions).filter((d) => d === "rejected").length;
    if (acceptedCount > 0 || rejectedCount > 0) {
      children.push(
        new Paragraph({ spacing: { before: 600 } }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Generated by JobAI for ${company || "this role"}${jobTitle ? ` — ${jobTitle}` : ""}. ` +
                `${acceptedCount} AI suggestion(s) accepted, ${rejectedCount} rejected (original kept).`,
              size: 17,
              color: "AAAAAA",
              italics: true,
            }),
          ],
        })
      );
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } },
          },
          children,
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    const safeCo = (company || "job").replace(/[^a-z0-9]/gi, "_").toLowerCase();
    const filename = `final_cv_${safeCo}_${uuidv4().slice(0, 8)}.docx`;
    const outputPath = path.join(__dirname, "../outputs", filename);
    fs.writeFileSync(outputPath, buffer);

    res.json({
      success: true,
      filename,
      downloadPath: `/outputs/${filename}`,
      acceptedCount,
      rejectedCount,
      mergedCV: merged,
    });
  } catch (err) {
    console.error("Review endpoint error:", err);
    res.status(500).json({ error: "Final CV generation failed: " + err.message });
  }
});

// ── PDF via print-ready HTML pages ───────────────────────────────────────────

function esc(s) { return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

function coverLetterHtml(coverLetter, cvData, jobTitle, company) {
  const paras = coverLetter.split("\n").filter((p) => p.trim()).map((p) => `<p>${esc(p)}</p>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cover Letter</title><style>
    @page{margin:20mm 15mm;size:A4}
    body{font-family:Georgia,'Times New Roman',serif;font-size:12pt;line-height:1.7;color:#222;max-width:680px;margin:0 auto;padding:40px}
    h1{font-size:16pt;margin:0 0 4px} .contact{font-size:10pt;color:#666;margin-bottom:24px}
    .date{font-size:11pt;margin-bottom:8px} .re{font-weight:bold;margin-bottom:16px}
    p{margin:0 0 12px}
  </style></head><body>
    <h1>${esc(cvData.name)}</h1>
    <div class="contact">${[cvData.email, cvData.phone, cvData.location].filter(Boolean).map(esc).join(" | ")}</div>
    <div class="date">${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</div>
    <div class="re">Re: ${esc(jobTitle)} position at ${esc(company)}</div>
    ${paras}
  </body></html>`;
}

function cvHtml(cv /* , changes, decisions, company, jobTitle */) {
  // Final document: render content as plain text without any review-time highlights.
  // (The on-screen review still shows the green/yellow highlights — only the downloaded
  // file is clean, the way the user expects a finished CV to look.)

  const renderDesc = (text) => {
    if (!text) return "";
    if (/\n/.test(text)) {
      const items = text.split(/\n+/).map((l) => l.trim().replace(/^[•\-*]\s*/, "")).filter(Boolean);
      return `<ul>${items.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;
    }
    return `<p>${esc(text)}</p>`;
  };

  const headline = cv.headline ? `<div class="headline">${esc(cv.headline)}</div>` : "";

  const linksHtml = Array.isArray(cv.links) && cv.links.length
    ? `<div class="links">${cv.links.map((l) => `<a href="${esc(l)}">${esc(l.replace(/^https?:\/\/(www\.)?/, ""))}</a>`).join(" · ")}</div>`
    : "";

  const skills = (cv.skills || []).map((s) => `<span class="sk">${esc(s)}</span>`).join(" ");

  const experience = (cv.experience || []).map((e) =>
    `<div class="exp">
      <div class="exp-head">
        <strong>${esc(e.title || "")}</strong>
        <span> — <span class="muted">${esc(e.company || "")}</span></span>
        <span class="dur">${esc(e.duration || "")}</span>
      </div>
      ${renderDesc(e.description)}
    </div>`
  ).join("");

  const education = (cv.education || []).map((e) =>
    `<div class="edu">
      <strong>${esc(e.degree || "")}</strong> — <span>${esc(e.institution || "")}</span>
      ${e.year ? `<span class="dur">(${esc(e.year)})</span>` : ""}
      ${e.details ? `<div class="edu-details">${esc(e.details)}</div>` : ""}
    </div>`
  ).join("");

  const projects = (cv.projects || []).map((p) =>
    `<div class="proj">
      <strong>${esc(p.name || "")}</strong>
      ${p.description ? renderDesc(p.description, "") : ""}
      ${(p.technologies && p.technologies.length) ? `<div class="proj-tech">${p.technologies.map((t) => esc(t)).join(" · ")}</div>` : ""}
    </div>`
  ).join("");

  const awards = (cv.awards || []).map((a) => `<li>${esc(a)}</li>`).join("");
  const publications = (cv.publications || []).map((p) => `<li>${esc(p)}</li>`).join("");
  const languages = (cv.languages || []).map((l) => esc(l)).join("  ·  ");
  const certifications = (cv.certifications || []).map((c) => `<li>${esc(c)}</li>`).join("");

  const extraSections = (cv.extraSections || [])
    .filter((s) => s && s.content)
    .map((s) => {
      const content = String(s.content);
      const inner = /\n/.test(content)
        ? `<ul>${content.split(/\n+/).map((l) => l.trim().replace(/^[•\-*]\s*/, "")).filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
        : `<p>${esc(content)}</p>`;
      return `<h2>${esc(s.heading || "Additional")}</h2>${inner}`;
    }).join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>CV</title><style>
    @page{margin:20mm 15mm;size:A4}
    body{font-family:'Segoe UI',Helvetica,sans-serif;font-size:11pt;line-height:1.6;color:#222;max-width:680px;margin:0 auto;padding:30px}
    h1{font-size:20pt;text-align:center;margin:0 0 4px}
    .headline{text-align:center;font-style:italic;font-size:11pt;color:#444;margin-bottom:8px}
    .contact{text-align:center;font-size:9pt;color:#666;margin-bottom:6px}
    .links{text-align:center;font-size:9pt;color:#4f6df5;margin-bottom:20px}
    .links a{color:#4f6df5;text-decoration:none}
    h2{font-size:10pt;text-transform:uppercase;letter-spacing:1px;color:#666;border-bottom:1px solid #ddd;padding-bottom:4px;margin:18px 0 8px}
    .sk{display:inline-block;padding:2px 8px;border-radius:100px;font-size:9pt;border:1px solid #ddd;margin:2px}
    .exp{margin-bottom:12px}
    .exp-head{margin-bottom:2px}
    .muted{color:#666} .dur{font-size:9pt;color:#888;margin-left:6px}
    .edu{margin-bottom:8px} .edu-details{font-size:10pt;color:#555;margin-top:2px}
    .proj{margin-bottom:10px}
    .proj-tech{font-size:9pt;color:#666;font-style:italic;margin-top:2px}
    ul{padding-left:22px;margin:4px 0}
    li{margin-bottom:3px}
    p{margin:4px 0 0}
  </style></head><body>
    <h1>${esc(cv.name || "")}</h1>
    ${headline}
    <div class="contact">${[cv.email, cv.phone, cv.location].filter(Boolean).map(esc).join("  |  ")}</div>
    ${linksHtml}
    ${cv.summary ? `<h2>Professional Summary</h2><p>${esc(cv.summary)}</p>` : ""}
    ${skills ? `<h2>Skills</h2><div>${skills}</div>` : ""}
    ${experience ? `<h2>Experience</h2>${experience}` : ""}
    ${education ? `<h2>Education</h2>${education}` : ""}
    ${projects ? `<h2>Projects</h2>${projects}` : ""}
    ${awards ? `<h2>Awards</h2><ul>${awards}</ul>` : ""}
    ${publications ? `<h2>Publications</h2><ul>${publications}</ul>` : ""}
    ${languages ? `<h2>Languages</h2><p>${languages}</p>` : ""}
    ${certifications ? `<h2>Certifications</h2><ul>${certifications}</ul>` : ""}
    ${extraSections}
  </body></html>`;
}

/**
 * POST /api/documents/cover-letter-pdf
 * Returns an HTML page optimized for Save as PDF via browser print.
 */
router.post("/cover-letter-pdf", (req, res) => {
  const { coverLetter, cvData, jobTitle, company } = req.body;
  try {
    const html = coverLetterHtml(coverLetter, cvData, jobTitle, company);
    const filename = `cover_letter_${(company || "job").replace(/\s+/g, "_")}_${uuidv4().slice(0, 8)}.html`;
    const outputPath = path.join(__dirname, "../outputs", filename);
    fs.writeFileSync(outputPath, html);
    res.json({ success: true, filename, downloadPath: `/outputs/${filename}`, isPrintPage: true });
  } catch (err) {
    res.status(500).json({ error: "PDF page generation failed: " + err.message });
  }
});

/**
 * POST /api/documents/review-pdf
 * Returns an HTML page optimized for Save as PDF via browser print.
 */
router.post("/review-pdf", (req, res) => {
  const { originalCV, adaptedCV, changes = [], decisions = {}, jobTitle, company } = req.body;
  if (!originalCV || !adaptedCV) return res.status(400).json({ error: "originalCV and adaptedCV required" });

  try {
    const merged = JSON.parse(JSON.stringify(originalCV));

    const applyChange = (target, field, value) => {
      if (!field) return false;
      if (["name", "headline", "summary", "phone", "email", "location"].includes(field)) {
        target[field] = value; return true;
      }
      const expMatch = field.match(/^experience\[(\d+)\]\.(\w+)$/i);
      if (expMatch) {
        const i = parseInt(expMatch[1], 10), sub = expMatch[2];
        if (!Array.isArray(target.experience)) target.experience = [];
        if (!target.experience[i]) target.experience[i] = {};
        target.experience[i][sub] = value; return true;
      }
      const eduMatch = field.match(/^education\[(\d+)\]\.(\w+)$/i);
      if (eduMatch) {
        const i = parseInt(eduMatch[1], 10), sub = eduMatch[2];
        if (!Array.isArray(target.education)) target.education = [];
        if (!target.education[i]) target.education[i] = {};
        target.education[i][sub] = value; return true;
      }
      const projMatch = field.match(/^projects?\[(\d+)\]\.(\w+)$/i);
      if (projMatch) {
        const i = parseInt(projMatch[1], 10), sub = projMatch[2];
        if (!Array.isArray(target.projects)) target.projects = [];
        if (!target.projects[i]) target.projects[i] = {};
        target.projects[i][sub] = value; return true;
      }
      return false;
    };

    (changes || []).forEach((change) => {
      if (decisions[String(change.id)] !== "accepted") return;
      if (change.field === "skills" || change.field === "skills order") {
        if (Array.isArray(adaptedCV.skills)) merged.skills = adaptedCV.skills;
        return;
      }
      applyChange(merged, change.field, change.adapted);
    });

    const html = cvHtml(merged, changes, decisions, company, jobTitle);
    const safeCo = (company || "job").replace(/[^a-z0-9]/gi, "_").toLowerCase();
    const filename = `final_cv_${safeCo}_${uuidv4().slice(0, 8)}.html`;
    const outputPath = path.join(__dirname, "../outputs", filename);
    fs.writeFileSync(outputPath, html);

    const acceptedCount = Object.values(decisions).filter((d) => d === "accepted").length;
    res.json({ success: true, filename, downloadPath: `/outputs/${filename}`, isPrintPage: true, acceptedCount });
  } catch (err) {
    res.status(500).json({ error: "PDF generation failed: " + err.message });
  }
});

/**
 * POST /api/documents/adapt-original-cv
 *
 * The "right way" to tailor an uploaded .docx CV: open the user's ORIGINAL file
 * and apply text replacements in place, preserving fonts, tables, colours, bullet
 * styles, headers — everything they designed deliberately.
 *
 * This avoids the long-standing complaint that downloading the adapted CV
 * produced a generic Calibri rebuild that lost the user's visual identity.
 *
 * Body:
 *   fileId    – the upload's stored filename (e.g. "cv_<uuid>.docx"); the file
 *               must still exist in uploads/.
 *   changes   – array of { id, field, original, adapted, reason }
 *   decisions – { [id]: "accepted" | "rejected" | "pending" }
 *   company   – string (used to name the output file)
 *
 * Only changes with decisions[id] === "accepted" are applied. For each accepted
 * change, the literal text of `original` is replaced with `adapted` inside the
 * docx XML — both exact and whitespace-collapsed match are attempted, and any
 * unmatched changes are returned so the frontend can warn the user.
 *
 * Falls back with a 415 / a clear error if the source isn't .docx — in that
 * case the frontend should call /api/documents/review instead.
 */
router.post("/adapt-original-cv", async (req, res) => {
  const { fileId, changes = [], decisions = {}, company } = req.body;

  if (!fileId) return res.status(400).json({ error: "fileId is required" });
  if (!/\.docx?$/i.test(fileId)) {
    return res.status(415).json({
      error: "Original-CV editing only supports .docx uploads. Use /api/documents/review for PDF/TXT sources.",
      fallbackTo: "/api/documents/review",
    });
  }

  const srcPath = safeJoin(path.join(__dirname, "../uploads"), fileId);
  if (!srcPath || !fs.existsSync(srcPath)) {
    return res.status(404).json({ error: "Uploaded CV file not found on server" });
  }

  // Collect only accepted changes
  const accepted = (changes || []).filter((c) => decisions[String(c.id)] === "accepted");
  if (accepted.length === 0) {
    return res.status(400).json({ error: "No accepted changes — nothing to apply" });
  }

  try {
    const zip = await JSZip.loadAsync(fs.readFileSync(srcPath));
    const docXmlFile = zip.file("word/document.xml");
    if (!docXmlFile) {
      return res.status(500).json({ error: "Source .docx has no word/document.xml — file may be corrupted" });
    }
    let xml = await docXmlFile.async("string");

    // Helpers
    const escXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const collapseWs = (s) => String(s).replace(/\s+/g, " ").trim();

    const applied   = [];
    const unmatched = [];

    for (const change of accepted) {
      const orig = String(change.original || "").trim();
      const next = String(change.adapted  || "").trim();
      if (!orig || orig === next) continue;

      const origEsc = escXml(orig);
      const nextEsc = escXml(next);

      if (xml.includes(origEsc)) {
        // Exact match — single text run case
        xml = xml.replace(origEsc, nextEsc);
        applied.push({ field: change.field, mode: "exact" });
        continue;
      }

      // Fallback: try matching after stripping the XML run tags inside a paragraph.
      // We search at the paragraph (<w:p>) level — if a paragraph's combined text
      // collapsed-whitespace equals our original, replace the whole paragraph's
      // text runs with a single new one (loses inline bold/italic inside that
      // specific paragraph, but preserves paragraph-level styling like bullets).
      const collapsedOrig = collapseWs(orig);
      const paraRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
      let replacedInFallback = false;
      xml = xml.replace(paraRe, (paraMatch, paraInner) => {
        if (replacedInFallback) return paraMatch;
        // Extract visible text from this paragraph
        const textOnly = collapseWs(
          (paraInner.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [])
            .map((t) => t.replace(/<[^>]+>/g, ""))
            .join("")
            // un-escape so we compare like with like
            .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        );
        if (textOnly !== collapsedOrig) return paraMatch;

        // Replace inner runs with a single run carrying the new text.
        // We keep <w:pPr>…</w:pPr> (paragraph properties — bullet, spacing, alignment)
        // so the bullet style etc. survives.
        const pPrMatch = paraInner.match(/^<w:pPr\b[\s\S]*?<\/w:pPr>/);
        const pPr = pPrMatch ? pPrMatch[0] : "";

        // Try to preserve the run properties (<w:rPr>) from the first existing run
        // so font/size/color carry over.
        const firstRunRPr = (paraInner.match(/<w:r\b[^>]*>\s*<w:rPr>[\s\S]*?<\/w:rPr>/) || [])[0] || "";
        const rPr = firstRunRPr ? firstRunRPr.replace(/^<w:r\b[^>]*>\s*/, "") : "";

        const newRun = `<w:r>${rPr}<w:t xml:space="preserve">${nextEsc}</w:t></w:r>`;
        replacedInFallback = true;
        applied.push({ field: change.field, mode: "paragraph" });
        return `<w:p>${pPr}${newRun}</w:p>`;
      });

      if (!replacedInFallback) {
        unmatched.push({ field: change.field, originalPreview: orig.slice(0, 80) });
      }
    }

    if (applied.length === 0) {
      return res.status(422).json({
        error: "Could not match any accepted change against the original DOCX text",
        unmatched,
      });
    }

    zip.file("word/document.xml", xml);
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

    const safeCo = (company || "job").replace(/[^a-z0-9]/gi, "_").toLowerCase();
    const outName = `adapted_original_${safeCo}_${uuidv4().slice(0, 8)}.docx`;
    const outPath = path.join(__dirname, "../outputs", outName);
    fs.writeFileSync(outPath, buf);

    res.json({
      success:      true,
      filename:     outName,
      downloadPath: `/outputs/${outName}`,
      appliedCount: applied.length,
      applied,
      unmatched,                    // surfaced so the UI can warn about anything that didn't land
      preservedFormat: true,
    });
  } catch (err) {
    console.error("[adapt-original-cv]", err);
    res.status(500).json({ error: "In-place CV adaptation failed: " + err.message });
  }
});

module.exports = router;
