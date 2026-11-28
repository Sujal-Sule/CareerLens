import re
from typing import Any, Dict, List, Optional


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _extract_snippet(text: str, max_words: int = 12) -> str:
    words = _clean(text).split(" ")
    if len(words) <= max_words:
        return " ".join(words)
    return " ".join(words[:max_words]) + "…"


def evaluate_interview_answer(
    turn: Dict[str, Any],
    answer_text: str = "",
    project_context: Optional[Dict[str, Any]] = None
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

    # Criterion 2: Concrete Evidence & Project Grounding
    grounding_markers = ["built", "implemented", "used", "created", "designed", "in my", "project", "we", "i ", "handled", "debugged", "measured", "deployed"]
    grounding_hits = sum(1 for kw in grounding_markers if kw in low)
    if project_title and any(tok in low for tok in project_title.lower().split() if len(tok) > 3):
        grounding_hits += 2
    elif project_context and any(t.lower() in low for t in (project_context.get("technologies") or [])):
        grounding_hits += 1
    grounding_score = min(100, int((min(grounding_hits, 5) / 5) * 80 + min(word_count, 40) * 0.5))

    # Criterion 3: Trade-offs, Failure Modes & Edge Cases
    tradeoff_markers = [
        "trade-off", "tradeoff", "instead", "because", "alternative", "pros", "cons",
        "edge case", "fail", "error", "retry", "timeout", "fallback", "bottleneck",
        "scale", "security", "sanitize", "race condition", "limit"
    ]
    tradeoff_hits = sum(1 for kw in tradeoff_markers if kw in low)
    tradeoff_score = min(100, int((min(tradeoff_hits, 4) / 4) * 85 + (15 if word_count >= 35 else 0)))

    # Criterion 4: Clarity & Structure (STAR / Causal Flow)
    structure_markers = ["first", "then", "because", "therefore", "result", "outcome", "so that", "finally", "impact", "reduced", "improved"]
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
    turn_history: Optional[List[Dict[str, Any]]] = None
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

    # Turn 1: Always personalize to the student's strongest/most relevant real project
    if turn_index == 1 and projects:
        proj = projects[0]
        techs = ", ".join((proj.get("technologies") or [])[:4]) or role_label
        primary_skill = (proj.get("technologies") or [skills[0] if skills else role_label])[0]
        return {
            "turnIndex": turn_index,
            "turnType": "PROJECT_DEEP_DIVE",
            "focusSkill": primary_skill,
            "projectTitle": proj["title"],
            "prompt": (
                f"For your target role ({role_label}{company_ctx}), walk me through your project \"{proj['title']}\" ({techs}). "
                f"What was the hardest architectural or data-flow problem you solved, and why did you choose that approach?"
            ),
            "criteriaFocus": ["Technical Depth", "Project Evidence Grounding", "Trade-offs & Edge Cases"]
        }

    # Dynamic Follow-Up: Inspect previous answer and drill into what the student said OR missed
    if history:
        prev = history[-1]
        prev_type = prev.get("turnType")
        prev_answer = _clean(prev.get("userAnswer") or "")
        prev_eval = prev.get("evaluation") or {}
        criteria = prev_eval.get("criteriaScores") or {}
        prev_skill = prev.get("focusSkill") or role_label
        prev_project = prev.get("projectTitle") or ""

        # Ask a targeted follow-up if the previous turn wasn't already a follow-up and had thin trade-offs/depth or rich answer to probe
        if prev_type != "FOLLOW_UP" and prev_answer:
            snippet = _extract_snippet(prev_answer, 10)
            if criteria.get("tradeoffsAndEdgeCases", 100) < 65:
                return {
                    "turnIndex": turn_index,
                    "turnType": "FOLLOW_UP",
                    "focusSkill": prev_skill,
                    "projectTitle": prev_project,
                    "prompt": (
                        f"Follow-up on your response (\"{snippet}\"): "
                        f"Suppose traffic increases 10x or a downstream call fails midway—what breaks first in that {prev_skill} design, and how would you mitigate it?"
                    ),
                    "criteriaFocus": ["Failure Modes", "Scalability & Edge Cases", "Technical Depth"]
                }
            if criteria.get("evidenceGrounding", 100) < 65:
                return {
                    "turnIndex": turn_index,
                    "turnType": "FOLLOW_UP",
                    "focusSkill": prev_skill,
                    "projectTitle": prev_project,
                    "prompt": (
                        f"Following up on \"{snippet}\": Can you give a concrete example—an exact API contract, schema, or bug you debugged in {prev_skill}—to prove how it behaved in practice?"
                    ),
                    "criteriaFocus": ["Concrete Implementation Evidence", "Verification"]
                }

    # Probe an unasked Gap skill prioritized for the target role/job
    unasked_gaps = [g for g in gaps if g not in asked_skills]
    if unasked_gaps:
        gap_skill = unasked_gaps[0]
        return {
            "turnIndex": turn_index,
            "turnType": "GAP_PROBE",
            "focusSkill": gap_skill,
            "projectTitle": "",
            "prompt": (
                f"This {role_label}{company_ctx} track highlights {gap_skill}, where your profile currently has limited verified evidence. "
                f"How would you design or debug a production feature using {gap_skill}, or how does your closest existing skill transfer?"
            ),
            "criteriaFocus": ["Concept Transfer", "Technical Depth", "Honest Gap Awareness"]
        }

    # Probe a second distinct project if available
    unasked_projects = [p for p in projects if p.get("title") not in asked_projects]
    if unasked_projects:
        proj = unasked_projects[0]
        techs = ", ".join((proj.get("technologies") or [])[:4]) or role_label
        sk = (proj.get("technologies") or [role_label])[0]
        return {
            "turnIndex": turn_index,
            "turnType": "PROJECT_DEEP_DIVE",
            "focusSkill": sk,
            "projectTitle": proj["title"],
            "prompt": (
                f"Looking at another project on your profile, \"{proj['title']}\" ({techs}): "
                f"How did you test correctness and handle unexpected user or system inputs?"
            ),
            "criteriaFocus": ["Testing & Verification", "Error Handling", "Project Ownership"]
        }

    # Role Scenario or Behavioral STAR turn
    scenario_skill = skills[turn_index % len(skills)] if skills else role_label
    if turn_index % 2 == 0:
        return {
            "turnIndex": turn_index,
            "turnType": "BEHAVIORAL_STAR",
            "focusSkill": scenario_skill,
            "projectTitle": "",
            "prompt": (
                f"Tell me about a time you disagreed on a technical approach or hit an unexpected deadline pressure while working with {scenario_skill}. "
                f"Describe the Situation, Task, Action, and measurable Result."
            ),
            "criteriaFocus": ["STAR Clarity", "Collaboration & Ownership", "Measurable Outcome"]
        }

    return {
        "turnIndex": turn_index,
        "turnType": "ROLE_SCENARIO",
        "focusSkill": scenario_skill,
        "projectTitle": "",
        "prompt": (
            f"Scenario for {role_label}{company_ctx}: A core {scenario_skill} workflow starts timing out intermittently for 15% of users. "
            f"Walk me through your step-by-step investigation from metrics/logs to root-cause fix."
        ),
        "criteriaFocus": ["Debugging Methodology", "Root-Cause Analysis", "Communication"]
    }
