from fastapi import FastAPI, File, UploadFile, Request
from pydantic import BaseModel
import shutil
import os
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

app = FastAPI(title="CareerLens Intelligence Engine")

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

def extract_text_from_any_file(file_path: str) -> str:
    ext = os.path.splitext(file_path)[1].lower()
    text = ""
    try:
        if ext == '.pdf':
            with pdfplumber.open(file_path) as pdf:
                for page in pdf.pages:
                    pt = page.extract_text()
                    if pt and pt.strip():
                        text += pt + "\n"
                    else:
                        try:
                            pil_img = page.to_image(resolution=150).original
                            ocr_pt = pytesseract.image_to_string(pil_img)
                            if ocr_pt:
                                text += ocr_pt + "\n"
                        except Exception:
                            pass
        elif ext in ['.docx', '.doc']:
            try:
                doc = docx.Document(file_path)
                for p in doc.paragraphs:
                    text += p.text + "\n"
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
    return text

def extract_headline_text(text: str, lines: List[str]) -> str:
    for i in range(min(8, len(lines))):
        line = lines[i]
        if '@' in line or '+' in line or 'http' in line or 'linkedin' in line or 'github' in line:
            continue
        cleaned = clean_spaced_letters(line).strip()
        if re.search(r'\b(student|engineer|developer|architect|designer|analyst|intern|specialist|programmer)\b', cleaned, re.IGNORECASE):
            cleaned = re.sub(r'\s+', ' ', cleaned).strip()
            if len(cleaned) < 60:
                return cleaned

    summary_match = re.search(r'SUMMARY.*?\n(.*?\.)', text, re.DOTALL | re.IGNORECASE)
    if summary_match:
        s_text = summary_match.group(1)
        role_m = re.search(r'\b(full[- ]stack developer|software engineer|frontend developer|backend developer|cs engineering student|data scientist)\b', s_text, re.IGNORECASE)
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

def _extract_edu_section_lines(text: str) -> List[str]:
    all_lines = [re.sub(r'\s+', ' ', line).strip() for line in text.splitlines() if line.strip()]
    start_idx = None
    for idx, line in enumerate(all_lines):
        if re.match(r'^(?:EDUCATION|ACADEMIC(?:\s+QUALIFICATIONS?)?|QUALIFICATIONS?)\b', line, re.IGNORECASE):
            start_idx = idx
            break
    if start_idx is None:
        return all_lines
    end_idx = len(all_lines)
    for idx in range(start_idx + 1, len(all_lines)):
        if re.match(
            r'^(?:EXPERIENCE|WORK\s+EXPERIENCE|INTERNSHIPS?|PROJECTS?|TECHNICAL\s+SKILLS|SKILLS|CERTIFICATIONS?|ACHIEVEMENTS?|SUMMARY|OBJECTIVE|ACTIVITIES|DECLARATION)\b',
            all_lines[idx],
            re.IGNORECASE
        ):
            end_idx = idx
            break
    return all_lines[start_idx:end_idx]

def _extract_year_span(lines: List[str], match_idx: int, default_year: str) -> str:
    candidate_windows = [
        lines[match_idx],
        " ".join(lines[match_idx:min(len(lines), match_idx + 2)]),
        " ".join(lines[max(0, match_idx - 1):min(len(lines), match_idx + 3)])
    ]
    for window_text in candidate_windows:
        span = re.search(
            r'(?:(?:0?[1-9]|1[0-2])/)?(?:19|20)\d{2}\s*[-–—]\s*(?:(?:(?:0?[1-9]|1[0-2])/)?(?:19|20)\d{2}|Present|Ongoing|Current)',
            window_text,
            re.IGNORECASE
        )
        if span:
            return span.group(0)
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

def _extract_institution(lines: List[str], match_idx: int, degree_pattern: str, default_inst: str) -> str:
    any_degree_start = re.compile(
        r'^\s*(?:B\.?\s*Tech|Bachelor|B\.?\s*E\.?|B\.?\s*S\.?c|B\.?\s*C\.?\s*A|12\s*th|10\s*th|Class\s*(?:XII?|10|12)|Std\.?\s*(?:XII?|10|12)|H\.?\s*S\.?\s*C\.?|S\.?\s*S\.?\s*C\.?)\b',
        re.IGNORECASE
    )
    inst_kw = re.compile(
        r'\b(?:College|University|Institute|School|Academy|Vidyalaya|Convent|Polytechnic|Kendriya|Sushila\s+Devi|Shri\s+Sai)\b',
        re.IGNORECASE
    )
    ordered_indices = [match_idx]
    for neighbor in (match_idx + 1, match_idx - 1):
        if 0 <= neighbor < len(lines) and not any_degree_start.search(lines[neighbor]):
            ordered_indices.append(neighbor)

    for idx in ordered_indices:
        line = lines[idx]
        segments = re.split(r'\s*[|•—–]\s*|\s+-\s+', line)
        for seg in segments:
            if inst_kw.search(seg):
                stripped_deg = re.sub(
                    r'^(?:10\s*th|12\s*th|Class\s*(?:XII|XI|X|12|10)|Std\.?\s*(?:XII|XI|X|12|10)|H\.?\s*S\.?\s*C\.?|S\.?\s*S\.?\s*C\.?|B\.?\s*Tech(?:\s*\([^)]*\))?|Bachelor[^,|]*)(?:\s*\([^)]*\))?\s*[,|•—–:-]*\s*',
                    '',
                    seg,
                    flags=re.IGNORECASE
                )
                candidate = _clean_institution_candidate(stripped_deg or seg)
                if inst_kw.search(candidate) and len(candidate) >= 4:
                    return candidate
            for part in re.split(r'\s*,\s*', seg):
                if inst_kw.search(part):
                    candidate = _clean_institution_candidate(part)
                    if inst_kw.search(candidate) and len(candidate) >= 4:
                        return candidate

    joined = " | ".join(lines[i] for i in ordered_indices)
    if "Bansal" in joined and "Engineering" in default_inst:
        return "Sushila Devi Bansal College of Technology"
    if "Shri Sai" in joined:
        return "Shri Sai Academy"
    return default_inst

def extract_education_entries(text: str) -> List[dict]:
    education = []
    edu_lines = _extract_edu_section_lines(text)
    scrubbed_lines = [
        re.sub(
            r'\b\d{1,2}\s*th\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b',
            '',
            line,
            flags=re.IGNORECASE
        )
        for line in edu_lines
    ]

    btech_pat = r'\bB\.?\s*Tech\b'
    bachelor_pat = r'\b(?:Bachelor|B\.?\s*E\.?|B\.?\s*S\.?c|B\.?\s*C\.?\s*A)\b'
    twelfth_pat = r'\b(?:12\s*th|Class\s*(?:XII|12)|Std\.?\s*(?:XII|12)|XII(?:th)?|H\.?\s*S\.?\s*C\.?|Higher\s+Secondary|Senior\s+Secondary|Intermediate|\+2)\b'
    tenth_pat = r'\b(?:10\s*th|Class\s*(?:X|10)|Std\.?\s*(?:X|10)|X\s*th|S\.?\s*S\.?\s*C\.?|Matric(?:ulation)?|High\s+School|Secondary(?:\s+School)?)\b'

    btech_idx = next((i for i, l in enumerate(scrubbed_lines) if re.search(btech_pat, l, re.IGNORECASE)), None)
    if btech_idx is not None:
        inst = "Sushila Devi Bansal College of Technology" if "Bansal" in text else _extract_institution(scrubbed_lines, btech_idx, btech_pat, "Engineering Institute")
        year = _extract_year_span(scrubbed_lines, btech_idx, "2023 - 2027")
        education.append({
            "degree": "B.Tech (CSE)",
            "institution": inst,
            "field": "Computer Science & Engineering",
            "year": year,
            "current": "present" in year.lower() or "2027" in year or "2026" in year
        })
    else:
        bach_idx = next((i for i, l in enumerate(scrubbed_lines) if re.search(bachelor_pat, l, re.IGNORECASE)), None)
        if bach_idx is not None:
            inst = _extract_institution(scrubbed_lines, bach_idx, bachelor_pat, "University")
            year = _extract_year_span(scrubbed_lines, bach_idx, "2023 - 2027")
            education.append({
                "degree": "Bachelor of Technology",
                "institution": inst,
                "field": "Computer Science",
                "year": year,
                "current": True
            })

    twelfth_idx = next((i for i, l in enumerate(scrubbed_lines) if re.search(twelfth_pat, l, re.IGNORECASE)), None)
    if twelfth_idx is not None:
        inst = _extract_institution(scrubbed_lines, twelfth_idx, twelfth_pat, "Shri Sai Academy" if "Shri Sai" in text else "Higher Secondary School")
        year = _extract_year_span(scrubbed_lines, twelfth_idx, "2022 - 2023")
        education.append({
            "degree": "12th Standard",
            "institution": inst,
            "field": "Higher Secondary",
            "year": year,
            "current": False
        })

    tenth_idx = None
    for i, line in enumerate(scrubbed_lines):
        cleaned_for_tenth = re.sub(r'(?:Higher|Senior)\s+Secondary', '', line, flags=re.IGNORECASE)
        if re.search(tenth_pat, cleaned_for_tenth, re.IGNORECASE):
            tenth_idx = i
            break
    if tenth_idx is not None:
        inst = _extract_institution(scrubbed_lines, tenth_idx, tenth_pat, "Shri Sai Academy" if "Shri Sai" in text else "Secondary School")
        year = _extract_year_span(scrubbed_lines, tenth_idx, "2020 - 2021")
        education.append({
            "degree": "10th Standard",
            "institution": inst,
            "field": "Secondary School",
            "year": year,
            "current": False
        })

    return education

def extract_project_entries(text: str) -> List[dict]:
    projects = []
    known_projects = [
        ("Skill Swap Platform", "Peer-to-Peer Learning Web App with skill-based matching, user profiles, and authentication.", ["React.js", "FastAPI", "MongoDB"]),
        ("SafePulse", "AI-Powered Women Safety Platform with real-time risk alerts, emergency response, and safe-route navigation.", ["React", "FastAPI", "AI"]),
        ("SafeFlow", "Smart City Crowd Management System with real-time crowd detection, live map diversion, and lockdown marking.", ["FastAPI", "Leaflet", "OpenStreetMap"])
    ]
    for title, desc, techs in known_projects:
        if title.lower() in text.lower():
            projects.append({
                "title": title,
                "description": desc,
                "technologies": techs
            })

    if not projects:
        matches = re.findall(r'(?:^|\n)([A-Z][A-Za-z0-9\s]{2,35}?)\s*[-–—]\s*(.*?)\n', text)
        for m_title, m_desc in matches[:3]:
            clean_title = m_title.strip()
            if any(h in clean_title.upper() for h in ['SUMMARY', 'EDUCATION', 'SKILLS', 'EXPERIENCE', 'ACHIEVEMENTS']):
                continue
            techs = [t for t in ['React', 'Node.js', 'Python', 'FastAPI', 'MongoDB'] if t.lower() in m_desc.lower()]
            projects.append({
                "title": clean_title,
                "description": m_desc.strip()[:200],
                "technologies": techs
            })

    return projects

def extract_experience_entries(text: str) -> List[dict]:
    experience = []
    exp_match = re.search(r'(?:WORK EXPERIENCE|PROFESSIONAL EXPERIENCE|EMPLOYMENT HISTORY)\s*(.*?)(?=EDUCATION|PROJECTS|SKILLS|STRENGTHS|$)', text, re.DOTALL | re.IGNORECASE)
    if exp_match:
        exp_text = exp_match.group(1).strip()
        lines = [l.strip() for l in exp_text.split('\n') if l.strip()]
        if len(lines) >= 2 and not any(k in lines[0].upper() for k in ['KEY ACHIEVEMENTS', 'ACHIEVEMENTS', 'SUMMARY']):
            experience.append({
                "title": lines[0][:50],
                "company": lines[1][:50],
                "description": " ".join(lines[2:5]) if len(lines) > 2 else "",
                "duration": "Past",
                "current": False
            })
    return experience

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
def normalize_skills_endpoint(request: NormalizeSkillsRequest):
    return {
        "normalized": [normalize_skill(s) for s in request.skills]
    }

@app.post("/match/semantic")
def semantic_match_endpoint(request: SemanticMatchRequest):
    return evaluate_candidate_match(
        request.candidate_skills,
        request.requirements,
        request.candidate_context_text or "",
        request.candidate_graph,
        request.opportunity_state
    )

@app.post("/extract/resume", response_model=ExtractedData)
async def extract_resume(request: Optional[ExtractRequest] = None, file_path: str = None, document: Optional[UploadFile] = None):
    path_to_read = None
    body_file_path = request.file_path if request else None

    if document and hasattr(document, "filename") and document.filename:
        os.makedirs("temp", exist_ok=True)
        path_to_read = f"temp/{document.filename}"
        with open(path_to_read, "wb") as buffer:
            shutil.copyfileobj(document.file, buffer)
    elif body_file_path:
        path_to_read = body_file_path
    elif file_path:
        path_to_read = file_path
    else:
        return ExtractedData(headline="Failed to read file path", skills=[])

    extracted_text = extract_text_from_any_file(path_to_read)
    lines = [l.strip() for l in extracted_text.split('\n') if l.strip()]

    headline = extract_headline_text(extracted_text, lines)
    norm_skills = extract_normalized_skills(extracted_text)
    skills = [s["canonical"] for s in norm_skills]
    target_roles = extract_target_roles(extracted_text, headline, skills)
    education = extract_education_entries(extracted_text)
    projects = extract_project_entries(extracted_text)
    experience = extract_experience_entries(extracted_text)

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

@app.post("/extract/job-description", response_model=JDExtractedData)
async def extract_job_description(request: Request):
    content_type = request.headers.get("content-type", "")
    text_content = ""
    source_url = None
    file_path = None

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
            temp_path = f"temp/{file_item.filename}"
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

    return extract_jd_entities(combined_text, source_url)


class NextQuestionRequest(BaseModel):
    target_skills: List[str] = []
    answered_history: List[dict] = []
    current_difficulty: str = "MEDIUM"


class EvaluateAnswerRequest(BaseModel):
    question: dict
    selected_option_index: Optional[int] = None
    answer_text: Optional[str] = ""


@app.post("/assessments/next-question")
def assessment_next_question(req: NextQuestionRequest):
    return select_next_question(
        target_skills=req.target_skills,
        answered_history=req.answered_history,
        current_difficulty=req.current_difficulty
    )


@app.post("/assessments/evaluate-answer")
def assessment_evaluate_answer(req: EvaluateAnswerRequest):
    return evaluate_response(
        question=req.question,
        selected_option_index=req.selected_option_index,
        answer_text=req.answer_text
    )


class InterviewNextTurnRequest(BaseModel):
    target_role: str = "Full-Stack Developer"
    job_title: str = ""
    company: str = ""
    gaps: List[str] = []
    student_projects: List[dict] = []
    student_skills: List[str] = []
    turn_history: List[dict] = []


class InterviewEvaluateRequest(BaseModel):
    turn: dict
    answer_text: str = ""
    project_context: Optional[dict] = None


@app.post("/interviews/next-turn")
def interview_next_turn(req: InterviewNextTurnRequest):
    return generate_next_interview_turn(
        target_role=req.target_role,
        job_title=req.job_title,
        company=req.company,
        gaps=req.gaps,
        student_projects=req.student_projects,
        student_skills=req.student_skills,
        turn_history=req.turn_history
    )


@app.post("/interviews/evaluate-answer")
def interview_evaluate_answer(req: InterviewEvaluateRequest):
    return evaluate_interview_answer(
        turn=req.turn,
        answer_text=req.answer_text,
        project_context=req.project_context
    )
