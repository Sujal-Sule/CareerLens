import sys
from typing import Dict, List, Set

from main import (
    clean_spaced_letters,
    extract_jd_entities,
    extract_education_entries,
)
from skill_catalog import (
    evaluate_candidate_match,
    extract_normalized_skills,
    normalize_skill,
)


EXTRACTION_CASES = [
    {
        "name": "Full-stack developer aliases",
        "text": "Built web apps with ReactJS, Node.js, Express, MongoDB, TypeScript, and Docker.",
        "expected": {"React", "Node.js", "Express", "MongoDB", "TypeScript", "Docker"},
    },
    {
        "name": "ML & FastAPI backend",
        "text": "Developed NLP microservices in Python and FastAPI using PyTorch, scikit-learn, Pandas, and PostgreSQL.",
        "expected": {"Python", "FastAPI", "PyTorch", "Scikit-Learn", "Pandas", "PostgreSQL"},
    },
    {
        "name": "Cloud & DevOps infrastructure",
        "text": "Managed AWS deployments with Kubernetes (k8s), Terraform, Redis, GitHub Actions, and Linux.",
        "expected": {"AWS", "Kubernetes", "Terraform", "Redis", "Linux"},
    },
    {
        "name": "Spaced OCR cleanup sample",
        "text": clean_spaced_letters("Skills: P y t h o n, R e a c t, D o c k e r. B.Tech in Computer Science 2022 - 2026."),
        "expected": {"Python", "React", "Docker"},
    },
]

JD_VALIDATION_CASES = [
    {
        "name": "Valid Backend Engineer JD",
        "text": (
            "Acme Cloud is hiring a Backend Engineer (Remote).\n"
            "Requirements:\n"
            "- 2+ years experience building REST APIs with Node.js, TypeScript, PostgreSQL, and Redis.\n"
            "- Familiarity with Docker and Kubernetes.\n"
            "- Strong communication and system design skills."
        ),
        "expected_valid": True,
        "expected_skills": {"Node.js", "TypeScript", "PostgreSQL", "Redis", "Docker", "Kubernetes"},
    },
    {
        "name": "Valid ML Engineer JD",
        "text": (
            "Seeking Machine Learning Intern in Bengaluru.\n"
            "Responsibilities: Build document parsing pipelines in Python, FastAPI, PyTorch, and SQL.\n"
            "Required skills: Python, FastAPI, PyTorch, SQL, Git."
        ),
        "expected_valid": True,
        "expected_skills": {"Python", "FastAPI", "PyTorch", "SQL", "Git"},
    },
    {
        "name": "Invalid non-JD short greeting",
        "text": "Hello team, please check the lunch menu today.",
        "expected_valid": False,
        "expected_skills": set(),
    },
]


def compute_prf1(predicted: Set[str], expected: Set[str]) -> Dict[str, float]:
    tp = len(predicted & expected)
    precision = tp / len(predicted) if predicted else 1.0
    recall = tp / len(expected) if expected else 1.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    return {"tp": tp, "precision": precision, "recall": recall, "f1": f1}


def run_benchmark() -> int:
    print("=== CareerLens Part 6 & Part 8 ML Evaluation Benchmark ===\n")

    total_tp = 0
    total_pred = 0
    total_exp = 0

    print("[1] Skill Extraction & Canonical Normalization")
    for case in EXTRACTION_CASES:
        extracted = {s["canonical"] for s in extract_normalized_skills(case["text"])}
        expected = case["expected"]
        metrics = compute_prf1(extracted, expected)
        total_tp += metrics["tp"]
        total_pred += len(extracted)
        total_exp += len(expected)
        missing = sorted(expected - extracted)
        print(
            f"  - {case['name']}: P={metrics['precision']:.2f} R={metrics['recall']:.2f} F1={metrics['f1']:.2f}"
            + (f" missing={missing}" if missing else "")
        )

    macro_p = total_tp / total_pred if total_pred else 0.0
    macro_r = total_tp / total_exp if total_exp else 0.0
    macro_f1 = (2 * macro_p * macro_r / (macro_p + macro_r)) if (macro_p + macro_r) > 0 else 0.0
    print(f"  Aggregate Extraction -> Precision={macro_p:.3f}, Recall={macro_r:.3f}, F1={macro_f1:.3f}\n")

    k8s_norm = normalize_skill("k8s")
    assert k8s_norm["canonical"] == "Kubernetes", f"Expected Kubernetes, got {k8s_norm}"

    ocr_edu = extract_education_entries("B.Tech in Computer Science at IIT Delhi 2022 - 2026")
    assert len(ocr_edu) >= 1, "Expected at least 1 parsed education entry"

    print("[2] Job Description Detection & Validation")
    jd_correct = 0
    for case in JD_VALIDATION_CASES:
        parsed = extract_jd_entities(case["text"])
        valid_ok = parsed.is_valid_jd == case["expected_valid"]
        extracted = {s["canonical"] for s in (parsed.normalizedSkills or [])}
        skill_recall = (
            len(extracted & case["expected_skills"]) / len(case["expected_skills"])
            if case["expected_skills"]
            else 1.0
        )
        if valid_ok and skill_recall >= 0.8:
            jd_correct += 1
        print(
            f"  - {case['name']}: valid={parsed.is_valid_jd} (expected {case['expected_valid']}), "
            f"skill_recall={skill_recall:.2f}"
        )

    print("\n[3] Semantic & Evidence-Weighted Candidate Matching (Part 8)")
    req_list = [
        {"skill": "React", "canonicalSkill": "React", "category": "TECHNICAL_SKILL", "importance": "REQUIRED"},
        {"skill": "Node.js", "canonicalSkill": "Node.js", "category": "TECHNICAL_SKILL", "importance": "REQUIRED"},
        {"skill": "PostgreSQL", "canonicalSkill": "PostgreSQL", "category": "TECHNICAL_SKILL", "importance": "REQUIRED"},
        {"skill": "Docker", "canonicalSkill": "Docker", "category": "TECHNICAL_SKILL", "importance": "PREFERRED"},
    ]

    strong_verified = evaluate_candidate_match(
        candidate_skills=["React", "Node.js", "PostgreSQL", "Docker"],
        jd_requirements=req_list,
        candidate_graph=[
            {"name": "React", "canonical": "React", "evidenceLevel": "DEMONSTRATED", "confidenceScore": 92},
            {"name": "Node.js", "canonical": "Node.js", "evidenceLevel": "DEMONSTRATED", "confidenceScore": 90},
            {"name": "PostgreSQL", "canonical": "PostgreSQL", "evidenceLevel": "OBSERVED", "confidenceScore": 85},
            {"name": "Docker", "canonical": "Docker", "evidenceLevel": "OBSERVED", "confidenceScore": 80},
        ],
    )

    claimed_only = evaluate_candidate_match(
        candidate_skills=["React", "Node.js", "PostgreSQL", "Docker"],
        jd_requirements=req_list,
        candidate_graph=[
            {"name": "React", "canonical": "React", "evidenceLevel": "CLAIMED", "confidenceScore": 40},
            {"name": "Node.js", "canonical": "Node.js", "evidenceLevel": "CLAIMED", "confidenceScore": 40},
            {"name": "PostgreSQL", "canonical": "PostgreSQL", "evidenceLevel": "CLAIMED", "confidenceScore": 40},
            {"name": "Docker", "canonical": "Docker", "evidenceLevel": "CLAIMED", "confidenceScore": 40},
        ],
    )

    semantic_neighbor = evaluate_candidate_match(
        candidate_skills=["Next.js", "Express", "MySQL", "Kubernetes"],
        jd_requirements=req_list,
        candidate_graph=[
            {"name": "Next.js", "canonical": "Next.js", "evidenceLevel": "OBSERVED", "confidenceScore": 82},
            {"name": "Express", "canonical": "Express", "evidenceLevel": "OBSERVED", "confidenceScore": 80},
            {"name": "MySQL", "canonical": "MySQL", "evidenceLevel": "OBSERVED", "confidenceScore": 78},
            {"name": "Kubernetes", "canonical": "Kubernetes", "evidenceLevel": "OBSERVED", "confidenceScore": 75},
        ],
    )

    mismatch = evaluate_candidate_match(
        candidate_skills=["Figma", "UI/UX Design"],
        jd_requirements=req_list,
    )

    print(f"  - Verified Evidence Match Score: {strong_verified['overallScore']}")
    print(f"  - Claimed-Only Evidence Score:   {claimed_only['overallScore']}")
    print(f"  - Semantic-Neighbor Match Score: {semantic_neighbor['overallScore']}")
    print(f"  - Unrelated Mismatch Score:      {mismatch['overallScore']}")

    assert strong_verified["overallScore"] > claimed_only["overallScore"], "Verified skills must outrank claimed-only skills"
    assert strong_verified["overallScore"] > semantic_neighbor["overallScore"], "Direct verified skills must outrank semantic transfers"
    assert claimed_only["overallScore"] > mismatch["overallScore"], "Matching claimed skills must outrank unrelated profiles"
    assert semantic_neighbor["overallScore"] > mismatch["overallScore"], "Semantic neighbor skills must outrank unrelated profiles"
    assert len(semantic_neighbor["semanticMatches"]) > 0, "Expected semantic matches for Next.js/Express/MySQL"
    assert macro_f1 >= 0.80, f"Extraction F1 {macro_f1:.3f} below threshold 0.80"
    assert jd_correct == len(JD_VALIDATION_CASES), "All JD validation cases must pass"

    print("\nALL BENCHMARK CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(run_benchmark())
