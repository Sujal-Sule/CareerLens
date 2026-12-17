from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, Request
from pydantic import BaseModel
import shutil
import os
import uuid
import pdfplumber
import docx
import pytesseract
from PIL import Image
import re
from typing import List, Optional
from skill_catalog import (
    extract_normalized_skills,
    normalize_skill,
    get_catalog_summary,
    evaluate_candidate_match
)
from assessment_engine import (
    select_next_question,
    evaluate_response
)
from interview_engine import (
    generate_next_interview_turn,
    evaluate_interview_answer
)
from observability import (
    extract_trace_context,
    flush_langfuse,
    trace_ai_call,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    flush_langfuse()


app = FastAPI(title="CareerLens Intelligence Engine", lifespan=lifespan)

class ExtractedData(BaseModel):
    headline: Optional[str] = None
    targetRoles: List[str] = []
    skills: List[str] = []
    normalizedSkills: List[dict] = []
    experience: List[dict] = []
    education: List[dict] = []
    projects: List[dict] = []
    raw_text: str = ""

class JDExtractedData(BaseModel):
    is_valid_jd: bool = True
    validation_error: Optional[str] = None
    title: Optional[str] = None
    company: Optional[str] = None
    location: Optional[str] = None
    source_url: Optional[str] = None
    application_deadline: Optional[str] = None
    raw_text: str = ""
    description: Optional[str] = None
    skills: List[str] = []
    normalizedSkills: List[dict] = []
    nontechnicalSkills: List[str] = []
    responsibilities: List[str] = []
    experienceRequirements: List[str] = []
    educationRequirements: List[str] = []
    requirements: List[dict] = []

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "CareerLens ML"}

class ExtractRequest(BaseModel):
    file_path: Optional[str] = None

class JDExtractRequest(BaseModel):
    text: Optional[str] = None
    file_path: Optional[str] = None
    url: Optional[str] = None

class NormalizeSkillsRequest(BaseModel):
    skills: List[str] = []

class SemanticMatchRequest(BaseModel):
    candidate_skills: List[str] = []
    candidate_graph: Optional[List[dict]] = None
    requirements: List[dict] = []
    candidate_context_text: Optional[str] = ""
    opportunity_state: Optional[dict] = None

def clean_spaced_letters(text: str) -> str:
    return re.sub(r'(?<=\b[A-Za-z])\s+(?=[A-Za-z]\b)', '', text)

def _rejoin_wrapped_hyphens(text: str) -> str:
    return re.sub(r'([A-Za-z])-\s*\n\s*([a-z])', r'\1\2', text or '')

def _words_to_lines(words: List[dict], y_tolerance: float = 4.0) -> List[str]:
    if not words:
        return []
    sorted_words = sorted(words, key=lambda w: (round(w['top'] / y_tolerance), w['x0']))
    rows: List[List[dict]] = []
    for w in sorted_words:
        if not rows or abs(w['top'] - rows[-1][0]['top']) > y_tolerance:
            rows.append([w])
        else:
            rows[-1].append(w)

    lines: List[str] = []
    for row in rows:
        row.sort(key=lambda w: w['x0'])
        parts: List[str] = []
        for idx, w in enumerate(row):
            tok = w.get('text', '').strip()
            if not tok:
                continue
            if idx > 0:
                gap = w['x0'] - row[idx - 1]['x1']
                if gap >= 0.8 or not parts[-1].endswith('-'):
                    parts.append(' ')
            parts.append(tok)
        line = re.sub(r'\s+', ' ', ''.join(parts)).strip()
        if line:
            lines.append(line)
    return lines

def _detect_two_column_split(words: List[dict], page_width: float, page_height: float) -> Optional[tuple]:
    if len(words) < 25 or page_width <= 0:
        return None
    best_split = None
    best_score = -1
    for x in range(int(page_width * 0.24), int(page_width * 0.56), 4):
        left_w = [w for w in words if w['x1'] <= x - 2]
        right_w = [w for w in words if w['x0'] >= x + 2]
        cross_w = [w for w in words if w['x0'] < x + 2 and w['x1'] > x - 2]
        if len(left_w) < 10 or len(right_w) < 15:
            continue
        banner_limit = min([w['top'] for w in left_w] + [page_height]) + page_height * 0.16
        non_banner_cross = [w for w in cross_w if w['top'] > banner_limit]
        if len(non_banner_cross) > 1:
            continue
        left_ys = {round(w['top'] / 6) for w in left_w}
        right_ys = {round(w['top'] / 6) for w in right_w}
        if len(left_ys) < 4 or len(right_ys) < 4:
            continue
        right_span = max(w['x1'] for w in right_w) - min(w['x0'] for w in right_w)
        if right_span < page_width * 0.25:
            continue
        banner_bottom = max((w['bottom'] for w in cross_w if w['top'] <= banner_limit), default=0.0)
        score = len(left_w) + len(right_w) - len(non_banner_cross) * 50
        if score > best_score:
            best_score = score
            best_split = (float(x), float(banner_bottom))
    return best_split

def _extract_pdf_page_text(page) -> str:
    words = page.extract_words(x_tolerance=1.5, y_tolerance=3.0, keep_blank_chars=False) or []
    if words:
        split_info = _detect_two_column_split(words, float(page.width or 0), float(page.height or 0))
        if split_info is not None:
            split_x, banner_bottom = split_info
            banner_words = [w for w in words if w['top'] < banner_bottom - 1]
            left_words = [w for w in words if w['top'] >= banner_bottom - 1 and w['x1'] <= split_x]
            right_words = [w for w in words if w['top'] >= banner_bottom - 1 and w['x0'] > split_x]
            chunks: List[str] = []
            if banner_words:
                chunks.append('\n'.join(_words_to_lines(banner_words)))
            top_right_limit = banner_bottom + float(page.height or 0) * 0.12
            right_header_words = [w for w in right_words if w['top'] <= top_right_limit]
            right_body_words = [w for w in right_words if w['top'] > top_right_limit]
            if right_header_words:
                chunks.append('\n'.join(_words_to_lines(right_header_words)))
            if left_words:
                chunks.append('\n'.join(_words_to_lines(left_words)))
            if right_body_words:
                chunks.append('\n'.join(_words_to_lines(right_body_words)))
            return '\n\n'.join(c for c in chunks if c.strip())
        return '\n'.join(_words_to_lines(words))

    pt = page.extract_text(x_tolerance=1.5)
    if pt and pt.strip():
        return pt
    try:
        pil_img = page.to_image(resolution=180).original
        return pytesseract.image_to_string(pil_img) or ""
    except Exception:
        return ""

def extract_text_from_any_file(file_path: str) -> str:
    ext = os.path.splitext(file_path)[1].lower()
    text = ""
    try:
        if ext == '.pdf':
            page_texts = []
            with pdfplumber.open(file_path) as pdf:
                for page in pdf.pages:
                    pt = _extract_pdf_page_text(page)
                    if pt and pt.strip():
                        page_texts.append(pt)
            text = "\n\n".join(page_texts)
        elif ext in ['.docx', '.doc']:
            try:
                doc = docx.Document(file_path)
                parts = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
                for tbl in doc.tables:
                    num_cols = max((len(r.cells) for r in tbl.rows), default=0)
                    for col_idx in range(num_cols):
                        for row in tbl.rows:
                            if col_idx < len(row.cells):
                                cell_txt = row.cells[col_idx].text.strip()
                                if cell_txt:
                                    parts.append(cell_txt)
                text = "\n".join(parts)
            except Exception:
                with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                    text = f.read()
        elif ext in ['.txt', '.md', '.json', '.html', '.csv', '.rtf']:
            with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                text = f.read()
        elif ext in ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff']:
            image = Image.open(file_path)
            text = pytesseract.image_to_string(image)
    except Exception as e:
        print(f"Error extracting from {file_path}: {e}")
    return _rejoin_wrapped_hyphens(text)

_SECTION_ALIASES = {
    'CONTACT': 'CONTACT',
    'CONTACT DETAILS': 'CONTACT',
    'PROFILE': 'SUMMARY',
    'SUMMARY': 'SUMMARY',
    'PROFESSIONAL SUMMARY': 'SUMMARY',
    'CAREER OBJECTIVE': 'SUMMARY',
    'OBJECTIVE': 'SUMMARY',
    'ABOUT': 'SUMMARY',
    'ABOUT ME': 'SUMMARY',
    'EDUCATION': 'EDUCATION',
    'ACADEMIC QUALIFICATIONS': 'EDUCATION',
    'ACADEMIC BACKGROUND': 'EDUCATION',
    'QUALIFICATIONS': 'EDUCATION',
    'EXPERIENCE': 'EXPERIENCE',
    'WORK EXPERIENCE': 'EXPERIENCE',
    'PROFESSIONAL EXPERIENCE': 'EXPERIENCE',
    'INTERNSHIPS': 'EXPERIENCE',
    'INTERNSHIP': 'EXPERIENCE',
    'EMPLOYMENT': 'EXPERIENCE',
    'EMPLOYMENT HISTORY': 'EXPERIENCE',
    'POSITIONS OF RESPONSIBILITY': 'EXPERIENCE',
    'PROJECTS': 'PROJECTS',
    'PERSONAL PROJECTS': 'PROJECTS',
    'ACADEMIC PROJECTS': 'PROJECTS',
    'KEY PROJECTS': 'PROJECTS',
    'SELECTED PROJECTS': 'PROJECTS',
    'SKILLS': 'SKILLS',
    'TECHNICAL SKILLS': 'SKILLS',
    'CORE COMPETENCIES': 'SKILLS',
    'CERTIFICATIONS': 'CERTIFICATIONS',
    'CERTIFICATES': 'CERTIFICATIONS',
    'LICENSES & CERTIFICATIONS': 'CERTIFICATIONS',
    'ACHIEVEMENTS': 'ACHIEVEMENTS',
    'AWARDS': 'ACHIEVEMENTS',
    'HONORS': 'ACHIEVEMENTS',
    'EXTRACURRICULAR': 'ACHIEVEMENTS',
    'DECLARATION': 'OTHER',
}

def _detect_section_header(line: str) -> Optional[str]:
    stripped = re.sub(r'^[\s•\-*#|]+|[\s:|\-]+$', '', line).strip()
    if not stripped or len(stripped) > 40 or '@' in stripped or 'http' in stripped.lower():
        return None
    upper = re.sub(r'\s+', ' ', stripped).upper()
    if upper in _SECTION_ALIASES:
        return _SECTION_ALIASES[upper]
    return None

def _split_resume_sections(text: str) -> dict:
    sections: dict = {'PREAMBLE': []}
    current = 'PREAMBLE'
    for raw_line in text.splitlines():
        line = re.sub(r'\s+', ' ', raw_line).strip()
        if not line:
            continue
        sec = _detect_section_header(line)
        if sec:
            current = sec
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line)
    return sections

def extract_headline_text(text: str, lines: List[str]) -> str:
    sections = _split_resume_sections(text)
    preamble_lines = sections.get('PREAMBLE', [])
    for line in preamble_lines:
        if '@' in line or '+' in line or 'http' in line.lower() or 'linkedin' in line.lower() or 'github' in line.lower():
            continue
        if _detect_section_header(line):
            continue
        cleaned = clean_spaced_letters(line).strip()
        if re.search(r'\bintern\b', cleaned, re.IGNORECASE) or re.search(r'\s(?:at|@|–|—|-)\s+[A-Z]', cleaned):
            continue
        if re.search(r'\b(engineer|developer|architect|designer|analyst|scientist|programmer)\b', cleaned, re.IGNORECASE):
            cleaned = re.sub(r'\s+', ' ', cleaned).strip()
            if len(cleaned) < 55 and len(cleaned.split()) <= 7:
                return cleaned

    summary_text = " ".join(sections.get('SUMMARY', []))
    if summary_text:
        role_m = re.search(r'\b(full[- ]stack developer|software engineer|frontend developer|backend developer|data scientist)\b', summary_text, re.IGNORECASE)
        if role_m:
            return role_m.group(1).title()

    return "Software Engineer"

def extract_target_roles(text: str, headline: str, skills: List[str]) -> List[str]:
    roles = []

    target_match = re.search(r'(?:target roles?|objective|seeking roles?|seeking positions?|applying for|interested in)\s*[:–—\-]?\s*(.*?)(?:\.|\n|$)', text, re.IGNORECASE)
    if target_match:
        found_target = target_match.group(1).strip()
        for r in re.split(r'[,/|•]', found_target):
            clean_r = r.strip()
            if 3 < len(clean_r) < 35 and clean_r.lower() not in ['roles', 'opportunities', 'a position', 'a job']:
                roles.append(clean_r.title())

    summary_match = re.search(r'specializing in\s*(.*?)(?:,|\.|\n|with)', text, re.IGNORECASE)
    if summary_match:
        spec = summary_match.group(1).strip()
        if 'full-stack' in spec.lower() or 'full stack' in spec.lower():
            roles.append('Full-Stack Developer')
        elif 'frontend' in spec.lower():
            roles.append('Frontend Developer')
        elif 'backend' in spec.lower():
            roles.append('Backend Developer')
        elif 'ai' in spec.lower() or 'machine learning' in spec.lower():
            roles.append('AI/ML Engineer')

    skills_lower = {s.lower() for s in skills}
    has_frontend = bool({'react', 'vue', 'angular', 'next.js', 'html', 'css', 'javascript'} & skills_lower)
    has_backend = bool({'node.js', 'express', 'express.js', 'fastapi', 'flask', 'django', 'spring boot', 'python', 'mongodb', 'sql'} & skills_lower)

    if has_frontend and has_backend:
        roles.append('Full-Stack Developer')
        roles.append('Software Engineer')
    elif has_frontend:
        roles.append('Frontend Developer')
    elif has_backend:
        roles.append('Backend Developer')

    if 'mern stack' in text.lower() or 'mern' in text.lower():
        roles.append('MERN Stack Developer')
    if 'python' in skills_lower and ('fastapi' in skills_lower or 'django' in skills_lower or 'flask' in skills_lower):
        roles.append('Python Backend Developer')

    seen = set()
    unique_roles = []
    for r in roles:
        r_clean = r.strip()
        if r_clean and r_clean.lower() not in seen:
            seen.add(r_clean.lower())
            unique_roles.append(r_clean)

    return unique_roles[:4]

def extract_all_skills(text: str) -> List[str]:
    norm_entries = extract_normalized_skills(text)
    return [entry["canonical"] for entry in norm_entries if entry.get("category") not in ["Soft Skill", "Methodology"]]

def _extract_year_span(lines: List[str], match_idx: int, default_year: str) -> str:
    candidate_windows = [
        lines[match_idx],
        " ".join(lines[match_idx:min(len(lines), match_idx + 3)]),
        " ".join(lines[max(0, match_idx - 1):min(len(lines), match_idx + 4)])
    ]
    for window_text in candidate_windows:
        span = re.search(
            r'(?:(?:0?[1-9]|1[0-2])/)?(?:19|20)\d{2}\s*[-–—]\s*(?:(?:(?:0?[1-9]|1[0-2])/)?(?:19|20)\d{2}|Present|Ongoing|Current|Expected\s+(?:19|20)\d{2})',
            window_text,
            re.IGNORECASE
        )
        if span:
            return re.sub(r'\s+', ' ', span.group(0)).strip()
        years = re.findall(r'\b(?:19|20)\d{2}\b', window_text)
        if len(years) >= 2:
            return f"{years[0]} - {years[1]}"
        if len(years) == 1:
            return years[0]
    return default_year

def _clean_institution_candidate(raw: str) -> str:
    cleaned = re.sub(r'\(\s*(?:19|20)\d{2}.*', '', raw)
    cleaned = re.sub(r'\b(?:19|20)\d{2}\b.*', '', cleaned)
    cleaned = re.sub(r'\b(?:CGPA|GPA|Percentage|Score|Marks)\b.*', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\d+(?:\.\d+)?\s*%', '', cleaned)
    cleaned = re.sub(r'^[-–—|•:,.\s()]+|[-–—|•:,.\s()]+$', '', cleaned)
    cleaned = re.sub(r'^(?:CBSE|ICSE|ISC|SSC|HSC|State\s+Board)\s*[-–—|•:,.\s)]*', '', cleaned, flags=re.IGNORECASE)
    return cleaned.strip(' -–—|•:,.)(')

def _extract_edu_score(block: List[str]) -> str:
    joined = " | ".join(block)
    m = re.search(
        r'\b(?:CGPA|SGPA|GPA)\s*[:/\-]?\s*\d+(?:\.\d+)?(?:\s*/\s*\d+(?:\.\d+)?)?',
        joined,
        re.IGNORECASE
    )
    if m:
        return re.sub(r'\s+', ' ', m.group(0)).strip()
    m_pct = re.search(r'(\d{1,3}(?:\.\d+)?)\s*%', joined)
    if m_pct:
        return f"{m_pct.group(1)}%"
    m_named = re.search(
        r'\b(?:Percentage|Aggregate|Marks|Score)\s*[:/\-]?\s*(\d{1,3}(?:\.\d+)?)\s*%?',
        joined,
        re.IGNORECASE
    )
    if m_named:
        return f"{m_named.group(1)}%"
    return ""

def _extract_edu_degree_and_field(line: str, institution: str = "") -> tuple:
    cleaned = re.sub(r'\b(?:19|20)\d{2}\b.*', '', line).strip(' -–—|•:,')
    cleaned = re.sub(r'\b(?:CGPA|SGPA|GPA|Percentage|Aggregate|Marks|Score)\b.*', '', cleaned, flags=re.IGNORECASE).strip(' -–—|•:,')
    cleaned = re.sub(r'\d{1,3}(?:\.\d+)?\s*%.*', '', cleaned).strip(' -–—|•:,')
    cleaned = re.sub(r'\s+at\s+.*$', '', cleaned, flags=re.IGNORECASE).strip(' -–—|•:,')
    if institution and institution.lower() in cleaned.lower():
        idx = cleaned.lower().find(institution.lower())
        if idx > 0:
            cleaned = cleaned[:idx].strip(' -–—|•:,')
    field = ""
    field_m = re.search(r'\b(?:in|of)\s+([A-Za-z0-9\s&/+,.-]{2,70})$', cleaned, re.IGNORECASE)
    if field_m:
        cand_field = field_m.group(1).strip(' -–—|•:,.')
        if not re.search(r'\b(?:College|University|Institute|School|Academy|Vidyalaya)\b', cand_field, re.IGNORECASE):
            field = re.sub(r'\s*\([^)]*\)\s*$', '', cand_field).strip()
    if not field:
        paren_m = re.search(r'\(([A-Za-z0-9\s&/+.-]{2,35})\)', cleaned)
        if paren_m:
            field = paren_m.group(1).strip()
    return cleaned[:90], field[:70]

def extract_education_entries(text: str) -> List[dict]:
    sections = _split_resume_sections(text)
    in_edu_section = bool(sections.get('EDUCATION'))
    edu_lines = sections['EDUCATION'] if in_edu_section else [
        re.sub(r'\s+', ' ', l).strip() for l in text.splitlines() if l.strip()
    ]
    scrubbed_lines = [
        re.sub(
            r'\b\d{1,2}\s*(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b',
            '',
            line,
            flags=re.IGNORECASE
        ).strip()
        for line in edu_lines
    ]
    scrubbed_lines = [l for l in scrubbed_lines if l]

    degree_start_pat = re.compile(
        r'^(?:B\.?\s*Tech|M\.?\s*Tech|B\.?\s*E\.?|M\.?\s*E\.?|B\.?\s*S\.?c|M\.?\s*S\.?c|B\.?\s*C\.?\s*A|M\.?\s*C\.?\s*A|B\.?\s*B\.?\s*A|M\.?\s*B\.?\s*A|Ph\.?\s*D|Bachelor|Master|Diploma|Associate|'
        r'(?:Class|Std\.?|Grade)\s*(?:XII|XI|X|12|10)|'
        r'12\s*(?:th)?(?:\s+in\b|\s*\(|\s*[-–—|]|\s*$)|'
        r'10\s*(?:th)?(?:\s+in\b|\s*\(|\s*[-–—|]|\s*$)|'
        r'H\.?\s*S\.?\s*C\.?|S\.?\s*S\.?\s*C\.?|Higher\s+Secondary|Senior\s+Secondary|Intermediate|Matric(?:ulation)?|\+2)\b',
        re.IGNORECASE
    )
    inst_kw = re.compile(
        r'\b(?:College|University|Institute|School|Academy|Vidyalaya|Convent|Polytechnic|Kendriya|IIT|NIT|IIIT|BITS|VIT|SRM|MIT)\b',
        re.IGNORECASE
    )
    meta_only_pat = re.compile(
        r'^(?:CGPA|SGPA|GPA|Percentage|Score|Marks|Grade|\d{4}\s*[-–—]|\d+(?:\.\d+)?\s*%)\b',
        re.IGNORECASE
    )

    blocks: List[List[str]] = []
    for line in scrubbed_lines:
        is_deg = bool(degree_start_pat.search(line))
        if is_deg and not (not in_edu_section and re.match(r'^(?:10|12)\s*$', line)):
            blocks.append([line])
        elif blocks:
            blocks[-1].append(line)

    education: List[dict] = []
    for block in blocks:
        deg_line = block[0]
        body_start = 1
        while body_start < len(block):
            nxt = block[body_start].strip()
            if (
                re.search(r'\b(?:and|&|in|of)\s*$', deg_line, re.IGNORECASE)
                or re.match(r'^(?:Engineering|Technology|Science|Applications|Studies|Management)\b', nxt, re.IGNORECASE)
            ) and not inst_kw.search(nxt) and not meta_only_pat.search(nxt):
                deg_line = f"{deg_line} {nxt}"
                body_start += 1
            else:
                break

        institution = ""
        at_m = re.search(r'\bat\s+([A-Za-z0-9\s&.,()-]{3,80})', deg_line, re.IGNORECASE)
        if at_m:
            institution = _clean_institution_candidate(at_m.group(1))
        if not institution:
            for seg in re.split(r'\s*[|•—–]\s*|\s+-\s+', deg_line)[1:]:
                cand = _clean_institution_candidate(seg)
                if cand and (inst_kw.search(cand) or len(cand) >= 5):
                    institution = cand
                    break
        if not institution:
            for sub in block[body_start:]:
                if meta_only_pat.search(sub):
                    continue
                cand = _clean_institution_candidate(sub)
                if cand and len(cand) >= 3:
                    institution = cand
                    break

        degree, field = _extract_edu_degree_and_field(deg_line, institution)

        year = _extract_year_span(block, 0, "")
        score = _extract_edu_score(block)
        if not field:
            if re.search(r'\b(?:12|XII|Higher\s+Secondary|Senior\s+Secondary|HSC|\+2)\b', degree, re.IGNORECASE):
                field = "Higher Secondary"
            elif re.search(r'\b(?:10|X|Secondary|SSC|Matric)\b', degree, re.IGNORECASE):
                field = "Secondary School"

        end_years = [int(y) for y in re.findall(r'\b(20\d{2})\b', year)]
        is_current = ("present" in year.lower() or "current" in year.lower() or "ongoing" in year.lower()
                      or (bool(end_years) and max(end_years) >= 2026))

        if degree:
            education.append({
                "degree": degree,
                "institution": institution or "Academic Institution",
                "field": field,
                "year": year,
                "score": score,
                "current": is_current
            })

    return education

_DATE_SPAN_RE = re.compile(
    r'((?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+)?(?:19|20)\d{2}|(?:0?[1-9]|1[0-2])/(?:19|20)\d{2})\s*[-–—to]+\s*((?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+)?(?:19|20)\d{2}|(?:0?[1-9]|1[0-2])/(?:19|20)\d{2}|Present|Current|Ongoing)',
    re.IGNORECASE
)

def _clean_bullet_lines(lines: List[str]) -> str:
    cleaned_parts: List[str] = []
    for raw in lines:
        s = re.sub(r'^[•\-\*▪◦►]+\s*', '', raw).strip()
        if not s:
            continue
        if cleaned_parts and not cleaned_parts[-1].endswith(('.', '!', '?')) and not raw.lstrip().startswith(('•', '-', '*')):
            cleaned_parts[-1] = f"{cleaned_parts[-1]} {s}"
        else:
            cleaned_parts.append(s)
    return re.sub(r'\s+', ' ', ' '.join(cleaned_parts)).strip()

def extract_experience_entries(text: str) -> List[dict]:
    sections = _split_resume_sections(text)
    exp_lines = sections.get('EXPERIENCE', [])
    if not exp_lines:
        return []

    blocks: List[List[str]] = []
    for line in exp_lines:
        is_bullet = line.lstrip().startswith(('•', '-', '*', '▪', '◦'))
        has_date = bool(_DATE_SPAN_RE.search(line))
        if not is_bullet and has_date:
            blocks.append([line])
        elif not is_bullet and not blocks:
            blocks.append([line])
        elif blocks:
            blocks[-1].append(line)

    experience: List[dict] = []
    for block in blocks:
        header = block[0]
        duration_m = _DATE_SPAN_RE.search(header)
        duration = re.sub(r'\s+', ' ', duration_m.group(0)).strip() if duration_m else ""
        title_part = _DATE_SPAN_RE.sub('', header).strip(' -–—|•:,()')
        company = ""
        title = title_part

        if '|' in title_part:
            segs = [s.strip() for s in title_part.split('|') if s.strip()]
            title = segs[0]
            if len(segs) > 1:
                company = segs[1]
        elif re.search(r'\s+at\s+', title_part, re.IGNORECASE):
            parts = re.split(r'\s+at\s+', title_part, maxsplit=1, flags=re.IGNORECASE)
            title = parts[0].strip()
            company = parts[1].strip()

        desc_start_idx = 1
        if not company and len(block) > 1:
            comp_lines: List[str] = []
            idx = 1
            action_start_re = re.compile(
                r'^(?:Serving|Responsible|Focused|Built|Developed|Created|Designed|Implemented|Led|Worked|Managed|Contributed|Collaborated|Completed|Assisted|Maintained|Engineered|Executed|Participated|Delivered|Trained|Optimized|Automated)\b',
                re.IGNORECASE
            )
            while idx < len(block) and not block[idx].lstrip().startswith(('•', '-', '*', '▪', '◦')) and len(comp_lines) < 3:
                cur_line = block[idx].strip()
                if comp_lines and (action_start_re.match(cur_line) or len(cur_line) > 95 or (not comp_lines[-1].endswith((',', '&')) and not re.search(r'\b(?:of|and|for)\s*$', comp_lines[-1], re.IGNORECASE))):
                    break
                if not duration and _DATE_SPAN_RE.search(block[idx]):
                    dm = _DATE_SPAN_RE.search(block[idx])
                    duration = dm.group(0).strip()
                    rem = _DATE_SPAN_RE.sub('', block[idx]).strip(' -–—|•:,()')
                    if rem:
                        comp_lines.append(rem)
                else:
                    comp_lines.append(block[idx])
                idx += 1
            company = re.sub(r'\s+', ' ', ' '.join(comp_lines)).strip(' ,|')
            desc_start_idx = idx

        description = _clean_bullet_lines(block[desc_start_idx:])
        is_current = any(k in duration.lower() for k in ('present', 'current', 'ongoing'))
        if title or company:
            experience.append({
                "title": (title or company)[:80],
                "company": (company or "Organization")[:120],
                "description": description[:500],
                "duration": duration or "Past",
                "current": is_current
            })

    return experience

def _split_trailing_parens(header: str) -> tuple:
    s = header.rstrip().rstrip('.').rstrip()
    if not s.endswith(')'):
        return header, ""
    depth = 0
    for idx in range(len(s) - 1, -1, -1):
        ch = s[idx]
        if ch == ')':
            depth += 1
        elif ch == '(':
            depth -= 1
            if depth == 0:
                title_part = s[:idx].strip(' -–—|•:,')
                stack_part = s[idx + 1:-1].strip()
                if title_part and len(stack_part) >= 2:
                    return title_part, stack_part
                return header, ""
    return header, ""

def _looks_like_project_header(line: str, prev_line: str) -> bool:
    s = line.strip()
    if not s or s.lstrip().startswith(('•', '-', '*', '▪', '◦')):
        return False
    if re.match(r'^(?:\d+/\d+|Page\s+\d+|file:///|\d{1,2}/\d{1,2}/\d{2,4})', s, re.IGNORECASE):
        return False
    if re.match(r'^(?:Developed|Built|Created|Designed|Implemented|Engineered|Focused|Responsible|Serving|Used|Integrated|Live\s+project|GitHub|Demo)\b', s, re.IGNORECASE):
        return False
    if re.match(r'^https?://', s, re.IGNORECASE):
        return False
    prev_ended = (not prev_line) or prev_line.rstrip().endswith(('.', '!', '?')) or bool(re.search(r'https?://\S+$', prev_line))
    if not prev_ended:
        return False
    has_sep = bool(re.search(r'\s[—–-]\s|\s\|\s', s))
    has_paren_stack = '(' in s and (len(s) < 160)
    is_short_title = len(s.split()) <= 10 and not s.endswith('.')
    return has_sep or has_paren_stack or is_short_title

def extract_project_entries(text: str) -> List[dict]:
    sections = _split_resume_sections(text)
    proj_lines = [
        l for l in sections.get('PROJECTS', [])
        if not re.match(r'^(?:\d+/\d+|Page\s+\d+|file:///|\d{1,2}/\d{1,2}/\d{2,4})', l.strip(), re.IGNORECASE)
    ]

    if not proj_lines:
        return []

    blocks: List[List[str]] = []
    for idx, line in enumerate(proj_lines):
        prev_line = proj_lines[idx - 1] if idx > 0 else ""
        if _looks_like_project_header(line, prev_line):
            blocks.append([line])
        elif blocks:
            blocks[-1].append(line)

    projects: List[dict] = []
    for block in blocks:
        header_lines = [block[0]]
        body_idx = 1
        open_parens = block[0].count('(') - block[0].count(')')
        while open_parens > 0 and body_idx < len(block) and body_idx <= 4:
            header_lines.append(block[body_idx])
            open_parens += block[body_idx].count('(') - block[body_idx].count(')')
            body_idx += 1

        full_header = re.sub(r'\s+', ' ', ' '.join(header_lines)).strip()
        title, stack_text = _split_trailing_parens(full_header)
        if not stack_text and '|' in full_header:
            parts = [p.strip() for p in full_header.split('|', 1)]
            title = parts[0]
            stack_text = parts[1] if len(parts) > 1 else ""

        body_lines = block[body_idx:]
        body_raw = ' '.join(body_lines)
        link = ""
        repository = ""
        for url in re.findall(r'https?://[^\s,)\]]+', body_raw):
            clean_url = url.rstrip('.,;')
            if 'github.com' in clean_url.lower() and not repository:
                repository = clean_url
            elif not link:
                link = clean_url

        description = _clean_bullet_lines(body_lines)
        description = re.sub(
            r'(?:Live\s+project|Live\s+demo|Demo|GitHub|Repository)\s*:\s*https?://\S+',
            '',
            description,
            flags=re.IGNORECASE
        ).strip()
        if not description and not stack_text and len(title) < 20:
            continue

        tech_source = f"{stack_text} {title} {description}"
        norm_techs = extract_normalized_skills(tech_source)
        technologies = [
            t["canonical"] for t in norm_techs
            if t.get("category") not in ["Soft Skill", "Methodology"]
        ]
        if not technologies and stack_text:
            technologies = [tok.strip(' .') for tok in re.split(r'[,/|]', stack_text) if 1 < len(tok.strip(' .')) < 30][:8]

        if title and len(title) >= 2:
            projects.append({
                "title": title[:120],
                "description": description[:500],
                "technologies": technologies[:12],
                "link": link,
                "repository": repository
            })

    return projects

def extract_jd_entities(text: str, default_url: Optional[str] = None) -> JDExtractedData:
    clean_text = text.strip() if text else ""
    if not clean_text or len(clean_text) < 30:
        return JDExtractedData(
            is_valid_jd=False,
            validation_error="Input text is empty or too short to be a usable job description.",
            raw_text=clean_text
        )

    jd_signals = [
        r'\bjob\b', r'\brole\b', r'\bposition\b', r'\brequirements?\b', r'\bresponsibilities\b',
        r'\bqualifications?\b', r'\bexperience\b', r'\bskills?\b', r'\bduties\b', r'\bengineer\b',
        r'\bdeveloper\b', r'\bhiring\b', r'\bapply\b', r'\bcandidate\b', r'\bapplicant\b',
        r'\bopportunity\b', r'\bteam\b', r'\btechnology\b', r'\btechnologies\b', r'\bstack\b',
        r'\bemployment\b', r'\bworkplace\b', r'\bsalary\b', r'\bcompensation\b', r'\bfull[- ]time\b',
        r'\bpart[- ]time\b', r'\binternship\b', r'\bcontract\b'
    ]
    matched_signals = sum(1 for sig in jd_signals if re.search(sig, clean_text, re.IGNORECASE))
    skill_hits = extract_normalized_skills(clean_text)
    if matched_signals < 2 and not (matched_signals >= 1 and len(skill_hits) >= 2):
        return JDExtractedData(
            is_valid_jd=False,
            validation_error="Content does not appear to be a usable job description (no job, role, or requirement indicators found).",
            raw_text=clean_text
        )

    title = None
    title_m = re.search(r'(?:hiring|looking for|seeking|position:|role:|job title:)\s*(?:an?|the)?\s*([A-Za-z0-9\s,\/\-\(\)]{3,55}?)(?:!|\.|\n|\(|\bat\b|\bin\b)', clean_text, re.IGNORECASE)
    if title_m:
        cand = title_m.group(1).strip()
        if len(cand) > 3 and not any(b in cand.lower() for b in ['someone', 'candidate', 'individual']):
            title = cand
    if not title:
        lines = [l.strip() for l in clean_text.split('\n') if l.strip()]
        for l in lines[:5]:
            if any(w in l.lower() for w in ['engineer', 'developer', 'architect', 'designer', 'analyst', 'manager', 'lead', 'intern', 'specialist']):
                title = l[:60].strip()
                break

    company = None
    comp_m = re.search(r'([A-Za-z0-9\s&\.\-]{2,35}?)\s*(?:is hiring|is looking for|is seeking|\bcareers\b)', clean_text, re.IGNORECASE)
    if comp_m:
        cand = comp_m.group(1).strip()
        if len(cand) > 1 and cand.lower() not in ['we', 'team', 'company', 'our client', 'our team']:
            company = cand
    if not company:
        at_m = re.search(r'\bat\s+([A-Z][A-Za-z0-9\s]{1,25})(?:\.|\n|,|$)', clean_text)
        if at_m:
            company = at_m.group(1).strip()

    location = None
    loc_m = re.search(r'(?:Location|Workplace|Based in)\s*[:–—\-]\s*(.*?)(?:\n|\.|$)', clean_text, re.IGNORECASE)
    if loc_m:
        location = loc_m.group(1).strip()
    else:
        city_m = re.search(r'\bin\s+([A-Z][A-Za-z\s]{2,20},\s*[A-Z]{2})\b', clean_text)
        if city_m:
            location = city_m.group(1).strip()
        elif re.search(r'\b(remote|work from home)\b', clean_text, re.IGNORECASE):
            location = "Remote"
        elif re.search(r'\bhybrid\b', clean_text, re.IGNORECASE):
            location = "Hybrid"

    deadline = None
    dead_m = re.search(r'(?:apply by|deadline|closing date|application deadline)\s*[:–—\-]\s*(.*?)(?:\n|\.|$)', clean_text, re.IGNORECASE)
    if dead_m:
        deadline = dead_m.group(1).strip()

    source_url = default_url
    if not source_url:
        url_m = re.search(r'https?://[^\s\)]+', clean_text)
        if url_m:
            source_url = url_m.group(0)

    normalized_skills = extract_normalized_skills(clean_text)
    skills = [s["canonical"] for s in normalized_skills if s["category"] not in ["Soft Skill", "Methodology"]]
    nontechnical_skills = [s["canonical"] for s in normalized_skills if s["category"] in ["Soft Skill", "Methodology"]]

    clauses = re.split(r'\n+|(?<!\.js)(?<!\.io)(?<!e\.g)(?<!i\.e)\.\s+(?=[A-Z])', clean_text)
    clauses = [c.strip("•-* \t\r") for c in clauses if c and len(c.strip("•-* \t\r")) > 4]

    responsibilities = []
    experience_reqs = []
    education_reqs = []
    structured_requirements = []
    seen_req_keys = set()

    current_section = "GENERAL"

    for clause in clauses:
        low = clause.lower()

        if re.search(r'\b(nice to have|preferred qualifications?|preferred skills?|preferred|desired qualifications?|desired skills?|bonus points?|bonus|optional|good to have)\b', low):
            current_section = "PREFERRED"
        elif re.search(r'\b(required qualifications?|minimum qualifications?|requirements?|must have|essential skills?)\b', low):
            current_section = "REQUIRED"
        elif re.search(r'\b(responsibilities|what you\'ll do|your duties|key deliverables)\b', low):
            current_section = "RESPONSIBILITIES"
        elif re.search(r'\b(education|academic background)\b', low):
            current_section = "EDUCATION"

        clause_importance = "NICE_TO_HAVE" if (
            current_section == "PREFERRED" or
            re.search(r'\b(nice to have|preferred|bonus|optional|good to have|a plus)\b', low)
        ) else "REQUIRED"

        has_explicit_marker = current_section in ["REQUIRED", "PREFERRED"] or bool(
            re.search(r'\b(must|required|minimum|preferred|nice to have|proficient|experience with)\b', low)
        )
        base_confidence = 0.92 if has_explicit_marker else 0.70

        if re.search(r'\b(\d+\+?\s*(?:to|-|–)?\s*\d*\s*years?|minimum of \d+ years?|prior experience|entry level|fresher)\b', low):
            if clause not in experience_reqs:
                experience_reqs.append(clause)
                structured_requirements.append({
                    "skill": "Relevant Experience",
                    "canonicalSkill": "Experience",
                    "rawSkill": clause[:40],
                    "category": "EXPERIENCE",
                    "importance": clause_importance,
                    "supportingText": clause,
                    "confidence": base_confidence,
                    "isUncertain": base_confidence < 0.75,
                    "userVerified": False
                })

        if re.search(r'\b(bachelor|master|b\.?tech|b\.?e\.?|m\.?tech|m\.?s\.?|phd|degree in|computer science|cgpa|gpa|currently enrolled)\b', low):
            if clause not in education_reqs:
                education_reqs.append(clause)
                structured_requirements.append({
                    "skill": "Academic Qualification",
                    "canonicalSkill": "Education",
                    "rawSkill": clause[:40],
                    "category": "EDUCATION",
                    "importance": clause_importance,
                    "supportingText": clause,
                    "confidence": base_confidence,
                    "isUncertain": base_confidence < 0.75,
                    "userVerified": False
                })

        if current_section == "RESPONSIBILITIES" or re.match(r'^(design|develop|build|architect|collaborate|maintain|deploy|lead|implement|optimize|write|create|manage)\b', low):
            clean_resp = clause
            if len(clean_resp) > 15 and clean_resp not in responsibilities:
                responsibilities.append(clean_resp)

        clause_skills = extract_normalized_skills(clause)
        for cs in clause_skills:
            req_cat = "NONTECHNICAL_SKILL" if cs["category"] in ["Soft Skill", "Methodology"] else "TECHNICAL_SKILL"
            req_key = f"{cs['canonical']}:{clause_importance}"
            if req_key not in seen_req_keys:
                seen_req_keys.add(req_key)
                conf = round(min(base_confidence, cs["confidence"]), 2)
                structured_requirements.append({
                    "skill": cs["canonical"],
                    "canonicalSkill": cs["canonical"],
                    "rawSkill": cs["raw"],
                    "category": req_cat,
                    "importance": clause_importance,
                    "supportingText": clause,
                    "confidence": conf,
                    "isUncertain": conf < 0.75,
                    "userVerified": False
                })

    return JDExtractedData(
        is_valid_jd=True,
        title=title,
        company=company,
        location=location,
        source_url=source_url,
        application_deadline=deadline,
        raw_text=clean_text[:4000],
        description=clean_text[:500] + ("..." if len(clean_text) > 500 else ""),
        skills=skills,
        normalizedSkills=normalized_skills,
        nontechnicalSkills=nontechnical_skills,
        responsibilities=responsibilities[:8],
        experienceRequirements=experience_reqs[:5],
        educationRequirements=education_reqs[:5],
        requirements=structured_requirements
    )

@app.get("/skills/catalog")
def get_skill_catalog():
    return get_catalog_summary()

@app.post("/skills/normalize")
def normalize_skills_endpoint(request: NormalizeSkillsRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.skills.normalize",
        feature="skill-normalize",
        model="careerlens-skill-catalog-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={"skillsCount": len(request.skills)},
    ) as span:
        result = {
            "normalized": [normalize_skill(s) for s in request.skills]
        }
        span.set_output({"normalizedCount": len(result["normalized"])})
        return result

@app.post("/match/semantic")
def semantic_match_endpoint(request: SemanticMatchRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.match.semantic",
        feature="jd-match",
        model="careerlens-semantic-matcher-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={
            "candidateSkillsCount": len(request.candidate_skills),
            "requirementsCount": len(request.requirements),
            "hasGraph": request.candidate_graph is not None,
        },
    ) as span:
        result = evaluate_candidate_match(
            request.candidate_skills,
            request.requirements,
            request.candidate_context_text or "",
            request.candidate_graph,
            request.opportunity_state
        )
        span.set_output({
            "overallScore": result.get("overallScore"),
            "analysisState": result.get("analysisState"),
            "summary": result.get("summary"),
        })
        return result

@app.post("/extract/resume", response_model=ExtractedData)
async def extract_resume(raw_request: Request, request: Optional[ExtractRequest] = None, file_path: str = None, document: Optional[UploadFile] = None):
    ctx = extract_trace_context(raw_request)
    path_to_read = None
    temp_file_path = None
    body_file_path = request.file_path if request else None

    if document and hasattr(document, "filename") and document.filename:
        os.makedirs("temp", exist_ok=True)
        temp_file_path = os.path.join("temp", f"{uuid.uuid4().hex}_{os.path.basename(document.filename)}")
        path_to_read = temp_file_path
        with open(path_to_read, "wb") as buffer:
            shutil.copyfileobj(document.file, buffer)
    elif body_file_path:
        path_to_read = body_file_path
    elif file_path:
        path_to_read = file_path
    else:
        return ExtractedData(headline="Failed to read file path", skills=[])

    try:
        file_ext = os.path.splitext(path_to_read)[1].lower() if path_to_read else ""
        with trace_ai_call(
            name="ml.extract.resume",
            feature="resume-parse",
            model="careerlens-resume-parser-v1",
            user_id=ctx["user_id"],
            session_id=ctx["session_id"],
            input_data={"fileExt": file_ext, "hasUpload": bool(document and document.filename)},
        ) as span:
            extracted_text = extract_text_from_any_file(path_to_read)
            lines = [l.strip() for l in extracted_text.split('\n') if l.strip()]

            headline = extract_headline_text(extracted_text, lines)
            norm_skills = extract_normalized_skills(extracted_text)
            skills = [s["canonical"] for s in norm_skills]
            target_roles = extract_target_roles(extracted_text, headline, skills)
            education = extract_education_entries(extracted_text)
            projects = extract_project_entries(extracted_text)
            experience = extract_experience_entries(extracted_text)

            span.set_output({
                "textLength": len(extracted_text),
                "skillsCount": len(skills),
                "projectsCount": len(projects),
                "experienceCount": len(experience),
                "educationCount": len(education),
            })

            return ExtractedData(
                headline=headline,
                targetRoles=target_roles,
                skills=skills,
                normalizedSkills=norm_skills,
                experience=experience,
                education=education,
                projects=projects,
                raw_text=extracted_text[:1500]
            )
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.unlink(temp_file_path)
            except OSError:
                pass

@app.post("/extract/job-description", response_model=JDExtractedData)
async def extract_job_description(request: Request):
    ctx = extract_trace_context(request)
    content_type = request.headers.get("content-type", "")
    text_content = ""
    source_url = None
    file_path = None
    temp_path = None

    try:
        if "application/json" in content_type:
            try:
                body = await request.json()
                text_content = body.get("text", "")
                source_url = body.get("url")
                file_path = body.get("file_path")
            except Exception:
                pass
        elif "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
            form = await request.form()
            text_content = form.get("text", "")
            source_url = form.get("url")
            file_path = form.get("file_path")
            file_item = form.get("document")
            if file_item and hasattr(file_item, "filename") and file_item.filename:
                os.makedirs("temp", exist_ok=True)
                temp_path = os.path.join("temp", f"{uuid.uuid4().hex}_{os.path.basename(file_item.filename)}")
                with open(temp_path, "wb") as buffer:
                    shutil.copyfileobj(file_item.file, buffer)
                text_content = extract_text_from_any_file(temp_path)

        file_text = ""
        if file_path:
            file_text = extract_text_from_any_file(file_path)

        query_file_path = request.query_params.get("file_path")
        if not file_text and query_file_path:
            file_text = extract_text_from_any_file(query_file_path)

        combined_text = ""
        if text_content and file_text:
            combined_text = f"{text_content.strip()}\n\n=== ATTACHED JD DOCUMENT ===\n\n{file_text.strip()}"
        elif text_content:
            combined_text = text_content.strip()
        elif file_text:
            combined_text = file_text.strip()

        query_url = request.query_params.get("url")
        if not source_url and query_url:
            source_url = query_url

        with trace_ai_call(
            name="ml.extract.job_description",
            feature="jd-extract",
            model="careerlens-jd-extractor-v1",
            user_id=ctx["user_id"],
            session_id=ctx["session_id"],
            input_data={"textLength": len(combined_text), "hasUrl": bool(source_url)},
        ) as span:
            result = extract_jd_entities(combined_text, source_url)
            span.set_output({
                "isValidJd": result.is_valid_jd,
                "skillsCount": len(result.skills),
                "requirementsCount": len(result.requirements),
            })
            return result
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
            except OSError:
                pass


class NextQuestionRequest(BaseModel):
    target_skills: List[str] = []
    answered_history: List[dict] = []
    current_difficulty: str = "MEDIUM"


class EvaluateAnswerRequest(BaseModel):
    question: dict
    selected_option_index: Optional[int] = None
    answer_text: Optional[str] = ""


@app.post("/assessments/next-question")
def assessment_next_question(req: NextQuestionRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.assessments.next_question",
        feature="assessment",
        model="careerlens-adaptive-assessor-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={
            "targetSkills": req.target_skills[:6],
            "historyLength": len(req.answered_history),
            "currentDifficulty": req.current_difficulty,
        },
    ) as span:
        result = select_next_question(
            target_skills=req.target_skills,
            answered_history=req.answered_history,
            current_difficulty=req.current_difficulty
        )
        span.set_output({
            "questionId": result.get("questionId"),
            "skill": result.get("skill"),
            "adaptedDifficulty": result.get("adaptedDifficulty"),
            "taskType": result.get("taskType"),
        })
        return result


@app.post("/assessments/evaluate-answer")
def assessment_evaluate_answer(req: EvaluateAnswerRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.assessments.evaluate_answer",
        feature="assessment",
        model="careerlens-adaptive-assessor-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={
            "questionId": req.question.get("questionId"),
            "skill": req.question.get("skill"),
            "taskType": req.question.get("taskType"),
        },
    ) as span:
        result = evaluate_response(
            question=req.question,
            selected_option_index=req.selected_option_index,
            answer_text=req.answer_text
        )
        span.set_output({
            "scoreRatio": result.get("scoreRatio"),
            "isCorrect": result.get("isCorrect"),
        })
        return result


class InterviewNextTurnRequest(BaseModel):
    target_role: str = "Full-Stack Developer"
    job_title: str = ""
    company: str = ""
    gaps: List[str] = []
    student_projects: List[dict] = []
    student_skills: List[str] = []
    turn_history: List[dict] = []
    language_mode: str = "MULTILINGUAL"


class InterviewEvaluateRequest(BaseModel):
    turn: dict
    answer_text: str = ""
    project_context: Optional[dict] = None
    language_mode: str = "MULTILINGUAL"


@app.post("/interviews/next-turn")
def interview_next_turn(req: InterviewNextTurnRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.interviews.next_turn",
        feature="interview",
        model="careerlens-interview-engine-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={
            "targetRole": req.target_role,
            "turnHistoryCount": len(req.turn_history),
            "gapsCount": len(req.gaps),
        },
    ) as span:
        result = generate_next_interview_turn(
            target_role=req.target_role,
            job_title=req.job_title,
            company=req.company,
            gaps=req.gaps,
            student_projects=req.student_projects,
            student_skills=req.student_skills,
            turn_history=req.turn_history,
            language_mode=req.language_mode
        )
        span.set_output({
            "turnIndex": result.get("turnIndex"),
            "turnType": result.get("turnType"),
            "focusSkill": result.get("focusSkill"),
        })
        return result


@app.post("/interviews/evaluate-answer")
def interview_evaluate_answer(req: InterviewEvaluateRequest, raw_request: Request):
    ctx = extract_trace_context(raw_request)
    with trace_ai_call(
        name="ml.interviews.evaluate_answer",
        feature="interview",
        model="careerlens-interview-engine-v1",
        user_id=ctx["user_id"],
        session_id=ctx["session_id"],
        input_data={
            "turnIndex": req.turn.get("turnIndex"),
            "focusSkill": req.turn.get("focusSkill"),
            "answerLength": len(req.answer_text or ""),
        },
    ) as span:
        result = evaluate_interview_answer(
            turn=req.turn,
            answer_text=req.answer_text,
            project_context=req.project_context,
            language_mode=req.language_mode
        )
        span.set_output({
            "evaluationScore": result.get("evaluationScore"),
            "criteriaScores": result.get("criteriaScores"),
        })
        return result
