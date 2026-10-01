# Evaluation Notebook

Quantitative evaluation of the job-CV fit ranker that powers JobAI. Compares three scoring methods (LLM, sentence-transformer embeddings, TF-IDF) on a hand-labeled dataset using standard IR metrics (Precision@5, NDCG@10, MRR, ROC-AUC).

## Run it

**Option 1 — Google Colab** (no install required):
1. Open https://colab.research.google.com/
2. File → Upload notebook → choose `evaluation.ipynb`
3. Also upload the `data/` folder contents (or mount Google Drive)
4. Run all cells

**Option 2 — Local Python**:
```bash
cd notebooks
pip install -r requirements.txt
jupyter notebook evaluation.ipynb
```

**Option 3 — VS Code**: open `evaluation.ipynb`, install the Python + Jupyter extensions when prompted, pick a Python interpreter, run cells.

## What's in `data/`

| File | Description |
|---|---|
| `target_cv.json` | Sample data-scientist CV used as the query side of the ranking. |
| `labeled_jobs.json` | 15 hand-labeled job postings (label=1 good fit, label=0 mismatch) with the annotator's reasoning. |
| `llm_scores_cached.json` | Cached DeepSeek `deepseek-v4-pro` scores (averaged over 3 runs, T=0.2) so the notebook reproduces without an API key. Set `JOBAI_LIVE_LLM=1` to re-score against the live API. |

## Why this exists

A ranking system without an evaluation harness is a guess, not a model. The JobAI README has been claiming "AI-ranked jobs" without ever measuring whether that ranking is actually good. This notebook closes that loop — and provides the v2 roadmap (two-stage retrieval, level filter, recruiter cross-labeling) backed by numbers rather than vibes.
