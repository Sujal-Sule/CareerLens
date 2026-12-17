import re
from typing import Any, Dict, List, Optional


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _extract_snippet(text: str, max_words: int = 12) -> str:
    words = _clean(text).split(" ")
    if len(words) <= max_words:
        return " ".join(words)
    return " ".join(words[:max_words]) + "…"


_HINGLISH_CUES = {
    "banaya", "kiya", "kar", "raha", "rahe", "rhi", "hai", "hain", "tha", "the",
    "kyunki", "kyuki", "isliye", "islie", "lekin", "pehle", "phir", "baad", "matlab",
    "maine", "humne", "mera", "hamara", "isme", "usme", "iske", "fayda", "dikkat",
    "kya", "kaise", "kyu", "nahi", "nhi", "wala", "wali", "wale", "samjhao"
}


def _has_hinglish_cues(text: str) -> bool:
    clean_text = str(text or "")
    if re.search(r"[\u0900-\u097F]", clean_text):
        return True
    tokens = set(re.findall(r"[a-zA-Z]+", clean_text.lower()))
    return len(tokens.intersection(_HINGLISH_CUES)) >= 1


def evaluate_interview_answer(
    turn: Dict[str, Any],
    answer_text: str = "",
    project_context: Optional[Dict[str, Any]] = None,
    language_mode: str = "MULTILINGUAL"
) -> Dict[str, Any]:
    text = str(answer_text or "").strip()
    low = text.lower()
    words = [w for w in re.split(r"\s+", text) if w]
    word_count = len(words)

    focus_skill = _clean(turn.get("focusSkill") or "System Design")
    project_title = _clean(turn.get("projectTitle") or "")

    # Criterion 1: Technical Accuracy & Depth
    tech_markers = [
        "api", "database", "query", "index", "cache", "redis", "async", "promise",
        "state", "hook", "middleware", "auth", "jwt", "schema", "http", "latency",
        "complexity", "memory", "queue", "worker", "transaction", "validation", "test"
    ]
    tech_hits = sum(1 for kw in tech_markers if kw in low)
    if focus_skill and focus_skill.lower() in low:
        tech_hits += 2
    tech_score = min(100, int((min(tech_hits, 6) / 6) * 75 + min(word_count, 50) * 0.5))

    grounding_markers = [
        "built", "implemented", "used", "created", "designed", "in my", "project", "we", "i ",
        "handled", "debugged", "measured", "deployed", "banaya", "kiya", "use kiya",
        "handle kiya", "likha", "lagaya", "maine", "humne", "mera", "hamara", "iske andar",
        "project me"
    ]
    grounding_hits = sum(1 for kw in grounding_markers if kw in low)
    if project_title and any(tok in low for tok in project_title.lower().split() if len(tok) > 3):
        grounding_hits += 2
    elif project_context and any(t.lower() in low for t in (project_context.get("technologies") or [])):
        grounding_hits += 1
    grounding_score = min(100, int((min(grounding_hits, 5) / 5) * 80 + min(word_count, 40) * 0.5))

    tradeoff_markers = [
        "trade-off", "tradeoff", "instead", "because", "alternative", "pros", "cons",
        "edge case", "fail", "error", "retry", "timeout", "fallback", "bottleneck",
        "scale", "security", "sanitize", "race condition", "limit", "kyunki", "kyuki",
        "lekin", "par", "magar", "fayda", "nuksan", "dikkat", "issue", "problem",
        "solution", "optimize", "behtar", "slow", "fast", "crash"
    ]
    tradeoff_hits = sum(1 for kw in tradeoff_markers if kw in low)
    tradeoff_score = min(100, int((min(tradeoff_hits, 4) / 4) * 85 + (15 if word_count >= 35 else 0)))

    structure_markers = [
        "first", "then", "because", "therefore", "result", "outcome", "so that",
        "finally", "impact", "reduced", "improved", "pehle", "phir", "uske baad",
        "isliye", "islie", "matlab", "jaise", "ant me", "result me"
    ]
    structure_hits = sum(1 for kw in structure_markers if kw in low)
    sentence_count = max(1, len([s for s in re.split(r"[.!?]+", text) if s.strip()]))
    clarity_score = min(100, int((min(word_count, 55) / 55) * 55 + min(structure_hits, 3) * 10 + min(sentence_count, 3) * 5))

    if word_count < 8:
        tech_score = min(tech_score, 15)
        grounding_score = min(grounding_score, 15)
        tradeoff_score = min(tradeoff_score, 10)
        clarity_score = min(clarity_score, 20)

    overall_ratio = round(((tech_score * 0.35) + (grounding_score * 0.25) + (tradeoff_score * 0.20) + (clarity_score * 0.20)) / 100.0, 2)

    strengths = []
    improvements = []
    if tech_score >= 65:
        strengths.append(f"Demonstrated solid technical vocabulary around {focus_skill}.")
    else:
        improvements.append(f"Include deeper technical mechanics specific to {focus_skill}.")

    if grounding_score >= 65:
        strengths.append("Grounded explanation in concrete implementation details.")
    else:
        improvements.append("Reference specific components, endpoints, or data structures from your own project.")

    if tradeoff_score >= 60:
        strengths.append("Addressed design trade-offs or failure/edge cases.")
    else:
        improvements.append("Explicitly discuss one alternative you rejected and how you handle errors or edge cases.")

    if clarity_score < 60:
        improvements.append("Structure your answer cleanly: context → technical action → verification/outcome.")

    if overall_ratio >= 0.75:
        summary_feedback = "Strong, well-grounded answer with clear engineering reasoning."
    elif overall_ratio >= 0.50:
        summary_feedback = "Reasonable start, but strengthening concrete trade-offs and failure handling will make this interview-ready."
    else:
        summary_feedback = "Too brief or high-level. Walk through exact architecture, edge cases, and measurable results."

    detected_topics = [kw for kw in (tech_markers + tradeoff_markers) if kw in low][:6]

    return {
        "evaluationScore": overall_ratio,
        "criteriaScores": {
            "technicalDepth": tech_score,
            "evidenceGrounding": grounding_score,
            "tradeoffsAndEdgeCases": tradeoff_score,
            "clarityAndStructure": clarity_score
        },
        "strengths": strengths,
        "improvementAreas": improvements,
        "actionableFeedback": summary_feedback,
        "detectedTopics": detected_topics,
        "practiceCaveat": "AI practice rubric score reflects communication & reasoning signals; it does not replace live technical verification."
    }


def generate_next_interview_turn(
    target_role: str = "Full-Stack Developer",
    job_title: str = "",
    company: str = "",
    gaps: Optional[List[str]] = None,
    student_projects: Optional[List[Dict[str, Any]]] = None,
    student_skills: Optional[List[str]] = None,
    turn_history: Optional[List[Dict[str, Any]]] = None,
    language_mode: str = "MULTILINGUAL"
) -> Dict[str, Any]:
    gaps = [g for g in (gaps or []) if _clean(g)]
    projects = [p for p in (student_projects or []) if _clean(p.get("title"))]
    skills = [s for s in (student_skills or []) if _clean(s)]
    history = turn_history or []

    turn_index = len(history) + 1
    role_label = _clean(job_title or target_role or "Software Engineer")
    company_ctx = f" at {company}" if _clean(company) else ""

    asked_projects = {h.get("projectTitle") for h in history if h.get("projectTitle")}
    asked_skills = {h.get("focusSkill") for h in history if h.get("focusSkill")}
    last_answer = _clean(history[-1].get("userAnswer") or "") if history else ""
    use_hinglish = language_mode == "HINDI" or (
        language_mode == "MULTILINGUAL" and _has_hinglish_cues(last_answer)
    )

    if turn_index == 1 and projects:
        proj = projects[0]
        techs = ", ".join((proj.get("technologies") or [])[:4]) or role_label
        primary_skill = (proj.get("technologies") or [skills[0] if skills else role_label])[0]
        prompt = (
            f"{role_label}{company_ctx} role ke liye apne project \"{proj['title']}\" ({techs}) ke baare me aaram se bataiye. "
            f"Isme sabse tricky architecture ya data-flow problem kaunsi aayi aur aapne woh approach kyun choose ki?"
            if use_hinglish else
            f"For your target role ({role_label}{company_ctx}), walk me through your project \"{proj['title']}\" ({techs}). "
            f"What was the hardest architectural or data-flow problem you solved, and why did you choose that approach?"
        )
        return {
            "turnIndex": turn_index,
            "turnType": "PROJECT_DEEP_DIVE",
            "focusSkill": primary_skill,
            "projectTitle": proj["title"],
            "prompt": prompt,
            "criteriaFocus": ["Technical Depth", "Project Evidence Grounding", "Trade-offs & Edge Cases"]
        }

    if history:
        prev = history[-1]
        prev_type = prev.get("turnType")
        prev_answer = _clean(prev.get("userAnswer") or "")
        prev_eval = prev.get("evaluation") or {}
        criteria = prev_eval.get("criteriaScores") or {}
        prev_skill = prev.get("focusSkill") or role_label
        prev_project = prev.get("projectTitle") or ""

        if prev_type != "FOLLOW_UP" and prev_answer:
            snippet = _extract_snippet(prev_answer, 10)
            if criteria.get("tradeoffsAndEdgeCases", 100) < 65:
                prompt = (
                    f"Aapke answer (\"{snippet}\") par ek follow-up: "
                    f"Agar traffic 10x badh jaye ya koi API call beech me fail ho jaye, toh is {prev_skill} design me sabse pehle kya break hoga aur aap ise kaise handle karenge?"
                    if use_hinglish else
                    f"Follow-up on your response (\"{snippet}\"): "
                    f"Suppose traffic increases 10x or a downstream call fails midway—what breaks first in that {prev_skill} design, and how would you mitigate it?"
                )
                return {
                    "turnIndex": turn_index,
                    "turnType": "FOLLOW_UP",
                    "focusSkill": prev_skill,
                    "projectTitle": prev_project,
                    "prompt": prompt,
                    "criteriaFocus": ["Failure Modes", "Scalability & Edge Cases", "Technical Depth"]
                }
            if criteria.get("evidenceGrounding", 100) < 65:
                prompt = (
                    f"\"{snippet}\" ke aage bataiye: Kya aap {prev_skill} se ek concrete example de sakte hain — jaise koi exact API contract, schema, ya bug jo aapne khud debug kiya ho?"
                    if use_hinglish else
                    f"Following up on \"{snippet}\": Can you give a concrete example—an exact API contract, schema, or bug you debugged in {prev_skill}—to prove how it behaved in practice?"
                )
                return {
                    "turnIndex": turn_index,
                    "turnType": "FOLLOW_UP",
                    "focusSkill": prev_skill,
                    "projectTitle": prev_project,
                    "prompt": prompt,
                    "criteriaFocus": ["Concrete Implementation Evidence", "Verification"]
                }

    unasked_gaps = [g for g in gaps if g not in asked_skills]
    if unasked_gaps:
        gap_skill = unasked_gaps[0]
        prompt = (
            f"Is {role_label}{company_ctx} track me {gap_skill} important hai, jisme aapki profile par abhi kam verified evidence hai. "
            f"Aap {gap_skill} use karke ek production feature kaise design ya debug karenge, ya aapki kaunsi existing skill yahan transfer hoti hai?"
            if use_hinglish else
            f"This {role_label}{company_ctx} track highlights {gap_skill}, where your profile currently has limited verified evidence. "
            f"How would you design or debug a production feature using {gap_skill}, or how does your closest existing skill transfer?"
        )
        return {
            "turnIndex": turn_index,
            "turnType": "GAP_PROBE",
            "focusSkill": gap_skill,
            "projectTitle": "",
            "prompt": prompt,
            "criteriaFocus": ["Concept Transfer", "Technical Depth", "Honest Gap Awareness"]
        }

    unasked_projects = [p for p in projects if p.get("title") not in asked_projects]
    if unasked_projects:
        proj = unasked_projects[0]
        techs = ", ".join((proj.get("technologies") or [])[:4]) or role_label
        sk = (proj.get("technologies") or [role_label])[0]
        prompt = (
            f"Aapki profile ke doosre project \"{proj['title']}\" ({techs}) me aapne correctness kaise test ki aur unexpected user ya system inputs ko kaise handle kiya?"
            if use_hinglish else
            f"Looking at another project on your profile, \"{proj['title']}\" ({techs}): "
            f"How did you test correctness and handle unexpected user or system inputs?"
        )
        return {
            "turnIndex": turn_index,
            "turnType": "PROJECT_DEEP_DIVE",
            "focusSkill": sk,
            "projectTitle": proj["title"],
            "prompt": prompt,
            "criteriaFocus": ["Testing & Verification", "Error Handling", "Project Ownership"]
        }

    scenario_skill = skills[turn_index % len(skills)] if skills else role_label
    if turn_index % 2 == 0:
        prompt = (
            f"Ek real experience share kijiye jab {scenario_skill} par kaam karte waqt team me technical approach par disagreement hua ho ya tight deadline aayi ho. "
            f"Situation, aapka action, aur final result kya raha?"
            if use_hinglish else
            f"Tell me about a time you disagreed on a technical approach or hit an unexpected deadline pressure while working with {scenario_skill}. "
            f"Describe the Situation, Task, Action, and measurable Result."
        )
        return {
            "turnIndex": turn_index,
            "turnType": "BEHAVIORAL_STAR",
            "focusSkill": scenario_skill,
            "projectTitle": "",
            "prompt": prompt,
            "criteriaFocus": ["STAR Clarity", "Collaboration & Ownership", "Measurable Outcome"]
        }

    prompt = (
        f"{role_label}{company_ctx} ke liye ek scenario: {scenario_skill} ka ek core flow 15% users ke liye intermittently timeout ho raha hai. "
        f"Logs aur metrics se root-cause fix tak aap step-by-step kaise investigate karenge?"
        if use_hinglish else
        f"Scenario for {role_label}{company_ctx}: A core {scenario_skill} workflow starts timing out intermittently for 15% of users. "
        f"Walk me through your step-by-step investigation from metrics/logs to root-cause fix."
    )
    return {
        "turnIndex": turn_index,
        "turnType": "ROLE_SCENARIO",
        "focusSkill": scenario_skill,
        "projectTitle": "",
        "prompt": prompt,
        "criteriaFocus": ["Debugging Methodology", "Root-Cause Analysis", "Communication"]
    }
