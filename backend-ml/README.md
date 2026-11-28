# CareerLens — Intelligence Engine (`backend-ml/`)

Python / FastAPI microservice responsible for document parsing, OCR, resume & job description entity extraction, canonical skill normalization, and semantic compatibility evaluation.

## Responsibilities

- **Document Parsing & OCR**: Extracts text from PDFs (`pdfplumber` with `pytesseract` fallback for scanned pages), DOCX (`python-docx`), plain text/markdown, and images (`PNG`, `JPG`, `JPEG`, `WEBP`, `BMP`, `TIFF`).
- **Resume Extraction (`/extract/resume`)**: Identifies headline, target roles, normalized skills, experience, education, and project records.
- **JD Understanding (`/extract/job-description`)**: Validates job content, extracts title, employer, location, deadline, technical/nontechnical skills, responsibilities, and source-linked requirements (`REQUIRED` vs `NICE_TO_HAVE` with supporting quotes).
- **Skill Catalog & Semantic Matching (`/skills/*`, `/match/semantic`)**: Normalizes skill aliases using `skill_catalog.py` (1,000+ lines of canonical skills, categories, and relationships) and evaluates semantic/transferable skill matches against the student evidence graph.

---

## Prerequisites

- **Python** `>= 3.10`
- **Tesseract OCR** installed at system level (required for image JDs and scanned PDFs):
  - **Ubuntu / Debian:**
    ```bash
    sudo apt update && sudo apt install -y tesseract-ocr
    ```
  - **macOS:**
    ```bash
    brew install tesseract
    ```

---

## How to Run

1. **Create and activate a virtual environment:**
   ```bash
   cd backend-ml
   python3 -m venv venv
   source venv/bin/activate
   ```
   *(On Windows PowerShell: `.\venv\Scripts\Activate.ps1`)*

2. **Install Python dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Start the FastAPI server on port `8000`:**
   ```bash
   uvicorn main:app --host 0.0.0.0 --port 8000 --reload
   ```
   > **Note:** `backend-api` connects directly to `http://localhost:8000`. Keep this service running on port `8000`.

4. **Verify health & interactive Swagger docs:**
   - Health check: `curl http://localhost:8000/health`
   - Interactive OpenAPI UI: **[http://localhost:8000/docs](http://localhost:8000/docs)**

---

## Key Files

```text
backend-ml/
├── main.py            # FastAPI application & extraction/matching endpoints
├── skill_catalog.py   # Canonical skill taxonomy, aliases & semantic evaluator
├── requirements.txt   # Python dependencies
└── temp/              # Temporary storage for multipart uploads
```
