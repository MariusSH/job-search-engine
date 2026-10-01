const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const { v4: uuidv4 } = require("uuid");
const { parseCV } = require("../services/claudeService");
const { safeJoin } = require("../services/safePath");

const router = express.Router();

// Configure multer for CV uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `cv_${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = [".pdf", ".docx", ".doc", ".txt"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF, DOCX, DOC, and TXT files are allowed"));
    }
  },
});

/**
 * POST /api/cv/upload
 * Upload and parse a CV file
 */
router.post("/upload", upload.single("cv"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  try {
    const filePath = req.file.path;
    const ext = path.extname(req.file.originalname).toLowerCase();
    let rawText = "";

    // Extract text based on file type
    let rawHtml = null;
    if (ext === ".pdf") {
      const buffer = fs.readFileSync(filePath);
      const data = await pdfParse(buffer);
      rawText = data.text;
    } else if (ext === ".docx" || ext === ".doc") {
      const [textResult, htmlResult] = await Promise.all([
        mammoth.extractRawText({ path: filePath }),
        mammoth.convertToHtml({ path: filePath }),
      ]);
      rawText = textResult.value;
      rawHtml = htmlResult.value;
    } else if (ext === ".txt") {
      rawText = fs.readFileSync(filePath, "utf-8");
    }

    if (!rawText || rawText.trim().length < 50) {
      return res.status(422).json({ error: "Could not extract text from file. Please check the file is not empty or image-only." });
    }

    // Clean up common PDF extraction artifacts
    rawText = rawText
      // Fix bullet characters: { at start of line → •
      .replace(/^\{/gm, "•")
      .replace(/\n\{/g, "\n•")
      // Fix merged year+text: "2015-2020Dual" → "2015-2020 Dual"
      .replace(/(\d{4}(?:\s*[-–]\s*\d{4})?)\s*([A-Z])/g, "$1 $2")
      // Fix merged text before CGPA/GPA: "IndiaCGPA" → "India CGPA"
      .replace(/([a-z])([A-Z]{2,})/g, "$1 $2")
      // Fix merged percentage: "Bangalore97.30" → "Bangalore 97.30"
      .replace(/([a-zA-Z])(\d{2,}\.)/g, "$1 $2")
      // Fix merged percentage at end: "Bangalore96.33%" → "Bangalore 96.33%"
      .replace(/([a-zA-Z])(\d+%)/g, "$1 $2")
      // Clean up icon characters from PDF (H, B, Õ at line start used as icons)
      .replace(/^[HBÕ](?=[+\w])/gm, "")
      // Remove excessive blank lines
      .replace(/\n{3,}/g, "\n\n");

    // Heuristic quick-parse — fast, no AI. Used to populate the UI immediately.
    const heuristicParse = (text) => {
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      const name = lines[0] || "Candidate";
      const headline = lines[1] && !/[@\d]/.test(lines[1]) ? lines[1] : "";
      const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.\w+/);
      const phoneMatch = text.match(/[+]?\d[\d\s\-().]{6,18}\d/);
      const links = (text.match(/https?:\/\/[^\s)]+/g) || []).slice(0, 8);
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
        _rawText: text,
        _parsing: true, // marker — frontend knows to call /parse next
      };
    };

    const skipParse = req.query.skipParse === "1" || req.query.skipParse === "true";
    const parsedCV = skipParse ? heuristicParse(rawText) : await parseCV(rawText);

    res.json({
      success: true,
      fileId: path.basename(filePath),
      fileExt: ext,
      fileName: req.file.originalname,
      rawText,
      rawHtml, // populated for .docx uploads — used by the rich rendering view
      parsedCV,
    });
  } catch (err) {
    console.error("CV upload error:", err);
    res.status(500).json({ error: "Failed to process CV: " + err.message });
  }
});

/**
 * POST /api/cv/parse
 * Run the AI-powered structured parse on already-uploaded raw text.
 * Used so the upload step can return instantly while parse runs in parallel.
 */
router.post("/parse", express.json({ limit: "5mb" }), async (req, res) => {
  const { rawText } = req.body || {};
  if (!rawText || typeof rawText !== "string" || rawText.length < 50) {
    return res.status(400).json({ error: "rawText required" });
  }
  try {
    const parsedCV = await parseCV(rawText);
    res.json({ parsedCV });
  } catch (err) {
    console.error("CV parse error:", err);
    res.status(500).json({ error: "Failed to parse CV: " + err.message });
  }
});

/**
 * GET /api/cv/:fileId
 * Retrieve a stored CV
 */
router.get("/:fileId", async (req, res) => {
  const filePath = safeJoin(path.join(__dirname, "../uploads"), req.params.fileId);
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: "CV not found" });
  }
  res.sendFile(filePath);
});

module.exports = router;
