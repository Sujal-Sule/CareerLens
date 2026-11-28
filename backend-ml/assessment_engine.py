import re
from typing import Any, Dict, List, Optional


QUESTION_BANK: List[Dict[str, Any]] = [
    {
        "questionId": "react-easy-1",
        "skill": "React",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "Why should you pass a stable, unique `key` prop when rendering a list of components in React?",
        "options": [
            "It enables React's reconciliation algorithm to track item identity across re-renders without recreating DOM nodes unnecessarily",
            "It automatically memorizes every child component with React.memo",
            "It binds the array index directly to Redux store state",
            "It prevents JSX syntax errors during Babel transpilation"
        ],
        "correctIndex": 0,
        "rubricSummary": "Identifies reconciliation item identity tracking across re-renders.",
        "explanation": "React uses keys to match elements between the previous and next virtual DOM trees so reordering, inserting, or deleting items preserves component state and minimizes DOM mutations."
    },
    {
        "questionId": "react-med-1",
        "skill": "React",
        "difficulty": "MEDIUM",
        "taskType": "CODE_TRACE",
        "prompt": "What happens when the user clicks the button once in the component below, and why?",
        "codeSnippet": "function Counter() {\n  const [count, setCount] = useState(0);\n  const handleClick = () => {\n    setCount(count + 1);\n    setCount(count + 1);\n  };\n  return <button onClick={handleClick}>{count}</button>;\n}",
        "options": [
            "Count updates to 1 because both calls read the same stale closure `count` (0)",
            "Count updates to 2 because React batches and sums multiple setCount calls",
            "Throws a TooManyReRenders runtime error",
            "Count stays 0 until a second click occurs"
        ],
        "correctIndex": 0,
        "rubricSummary": "Understands state snapshot closures and functional updater pattern.",
        "explanation": "Within a single render closure, `count` stays `0`, so both calls schedule `setCount(1)`. Using `setCount(c => c + 1)` fixes this to increment twice."
    },
    {
        "questionId": "react-hard-1",
        "skill": "React",
        "difficulty": "HARD",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "In a React data-fetching effect (`useEffect`) triggered by a search query, explain what a race condition is and how you prevent stale responses from overwriting newer state.",
        "expectedKeywords": [
            ["abortcontroller", "abort", "cancel", "cleanup", "ignore", "boolean flag", "stale"],
            ["out of order", "slower", "older request", "previous request", "race"],
            ["return", "unmount", "dependency", "useeffect"]
        ],
        "minWords": 15,
        "rubricSummary": "Must explain out-of-order async resolution and demonstrate cleanup via AbortController or ignore flag.",
        "explanation": "Earlier requests can resolve after newer ones. Returning an AbortController cleanup (or a `let cancelled = false` flag) inside `useEffect` cancels or ignores outdated responses."
    },
    {
        "questionId": "js-easy-1",
        "skill": "JavaScript",
        "difficulty": "EASY",
        "taskType": "CODE_TRACE",
        "prompt": "What will be logged to the console by this JavaScript snippet?",
        "codeSnippet": "console.log('A');\nsetTimeout(() => console.log('B'), 0);\nPromise.resolve().then(() => console.log('C'));\nconsole.log('D');",
        "options": [
            "A, D, C, B",
            "A, B, C, D",
            "A, D, B, C",
            "A, C, D, B"
        ],
        "correctIndex": 0,
        "rubricSummary": "Event loop ordering: synchronous call stack -> microtask queue -> macrotask queue.",
        "explanation": "Synchronous `A` and `D` execute first, then Promise `.then()` runs in the microtask queue (`C`), and finally `setTimeout` runs in the macrotask queue (`B`)."
    },
    {
        "questionId": "js-med-1",
        "skill": "JavaScript",
        "difficulty": "MEDIUM",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "Explain what a closure is in JavaScript and give one practical use case (such as debouncing, private state, or factory functions).",
        "expectedKeywords": [
            ["lexical", "outer", "enclosing", "scope", "remember", "access"],
            ["inner function", "returned", "function", "persist"],
            ["debounce", "throttle", "private", "memoize", "factory", "counter", "encapsulat"]
        ],
        "minWords": 14,
        "rubricSummary": "Explains inner function retaining lexical scope after outer function returns, with a real use case.",
        "explanation": "A closure lets an inner function retain access to variables from its enclosing lexical scope even after the outer function finishes executing."
    },
    {
        "questionId": "js-hard-1",
        "skill": "JavaScript",
        "difficulty": "HARD",
        "taskType": "MCQ",
        "prompt": "When choosing between `Promise.all` and `Promise.allSettled` for querying 5 independent microservices, when is `Promise.allSettled` strictly safer?",
        "options": [
            "When partial results are useful and one failing service must not reject or discard results from the other 4 services",
            "When services must execute strictly one after another in sequence",
            "When you want to cancel remaining in-flight fetch requests immediately on first success",
            "When the promises do not return JSON payloads"
        ],
        "correctIndex": 0,
        "rubricSummary": "Distinguishes fail-fast (`Promise.all`) vs resilient partial fulfillment (`Promise.allSettled`).",
        "explanation": "`Promise.all` rejects immediately on the first failure; `Promise.allSettled` waits for every promise and returns `{status, value|reason}` for each."
    },
    {
        "questionId": "node-easy-1",
        "skill": "Node.js",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "Why should CPU-heavy synchronous loops or blocking `fs.readFileSync` calls be avoided inside Express request handlers?",
        "options": [
            "Node.js runs JavaScript on a single event loop thread, so blocking operations stall all other concurrent requests",
            "Express automatically kills any synchronous function after 50ms",
            "Blocking calls corrupt MongoDB connection pools immediately",
            "V8 refuses to compile synchronous file operations in production"
        ],
        "correctIndex": 0,
        "rubricSummary": "Single-threaded event loop concurrency model in Node.js.",
        "explanation": "Because JavaScript execution in Node.js shares a single event loop, blocking it prevents incoming requests, timers, and I/O callbacks from progressing."
    },
    {
        "questionId": "node-med-1",
        "skill": "Node.js",
        "difficulty": "MEDIUM",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "In an Express API, how do error-handling middleware functions differ from regular middleware, and how do you avoid unhandled promise rejections in async routes?",
        "expectedKeywords": [
            ["4 arguments", "four arguments", "err, req, res, next", "(err,"],
            ["next(", "try", "catch", "async", "express 5"],
            ["status", "json", "centralized", "error"]
        ],
        "minWords": 14,
        "rubricSummary": "Identifies 4-parameter `(err, req, res, next)` signature and forwarding async errors via `try/catch` + `next(err)` or Express 5.",
        "explanation": "Error middleware takes 4 parameters `(err, req, res, next)`. Async routes should forward rejected promises via `try/catch` + `next(err)` (or Express 5 automatic rejection handling)."
    },
    {
        "questionId": "node-hard-1",
        "skill": "Node.js",
        "difficulty": "HARD",
        "taskType": "MCQ",
        "prompt": "A Node.js API receives heavy PDF parsing jobs. Why is offloading them to a Redis/BullMQ background worker preferred over running them directly inside the HTTP request?",
        "options": [
            "Prevents HTTP request timeouts, smooths traffic spikes with queue backpressure, and enables durable retries on worker failure",
            "Redis automatically converts PDF files to JSON natively",
            "BullMQ bypasses JWT authentication for faster uploads",
            "HTTP POST endpoints cannot accept multipart payloads longer than 1 second"
        ],
        "correctIndex": 0,
        "rubricSummary": "Asynchronous job queues, backpressure, timeouts, and retry durability.",
        "explanation": "Decoupling heavy work into a worker prevents blocking web threads/timeouts while providing retries, progress tracking, and concurrency limits."
    },
    {
        "questionId": "py-easy-1",
        "skill": "Python",
        "difficulty": "EASY",
        "taskType": "CODE_TRACE",
        "prompt": "What is the output of calling `add_item(1)` followed by `add_item(2)` in this Python function?",
        "codeSnippet": "def add_item(val, items=[]):\n    items.append(val)\n    return items\n\nprint(add_item(1))\nprint(add_item(2))",
        "options": [
            "[1] then [1, 2] because default mutable arguments are evaluated once at function definition time",
            "[1] then [2] because each call creates a fresh empty list",
            "TypeError: list is not hashable",
            "[1] then [2, 1]"
        ],
        "correctIndex": 0,
        "rubricSummary": "Python mutable default argument pitfall.",
        "explanation": "Python evaluates default argument values once when `def` runs. Using `items=None` and initializing `items = []` inside the body avoids shared mutation."
    },
    {
        "questionId": "py-med-1",
        "skill": "Python",
        "difficulty": "MEDIUM",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "In FastAPI, explain the difference between declaring a route with `async def` vs plain `def` when calling synchronous blocking libraries (like `pdfplumber` or `pytesseract`).",
        "expectedKeywords": [
            ["event loop", "block", "threadpool", "thread pool", "worker thread"],
            ["async def", "def", "sync", "blocking"],
            ["concurren", "await", "non-blocking"]
        ],
        "minWords": 14,
        "rubricSummary": "Understands FastAPI runs `def` in AnyIO threadpool while blocking calls inside `async def` block the main event loop.",
        "explanation": "FastAPI runs regular `def` endpoints in an external threadpool so blocking I/O doesn't stall the event loop, whereas blocking calls inside `async def` freeze concurrent requests."
    },
    {
        "questionId": "mongo-easy-1",
        "skill": "MongoDB",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "In MongoDB, what is the primary benefit of creating a compound index `{ user: 1, createdAt: -1 }` on an Opportunities collection?",
        "options": [
            "Speeds up queries filtering by `user` and sorting newest-first without full collection scans",
            "Automatically enforces foreign-key cascading deletes across collections",
            "Compresses document field names to save 80% disk space",
            "Converts MongoDB from schema-less storage to SQL tables"
        ],
        "correctIndex": 0,
        "rubricSummary": "Compound B-tree index prefix matching and sort optimization.",
        "explanation": "The ESR (Equality, Sort, Range) rule lets MongoDB locate a user's documents already ordered by `createdAt` descending."
    },
    {
        "questionId": "mongo-med-1",
        "skill": "MongoDB",
        "difficulty": "MEDIUM",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "When designing MongoDB schemas, when should you embed subdocuments (e.g. `statusHistory` inside an `Opportunity`) versus referencing another collection (e.g. `Evidence` referencing `Skill`)?",
        "expectedKeywords": [
            ["embed", "bounded", "read together", "one-to-few", "atomic", "single query"],
            ["referenc", "unbounded", "grow", "16mb", "many-to-many", "shared", "independent"],
            ["update", "query", "lookup"]
        ],
        "minWords": 15,
        "rubricSummary": "Covers data access patterns, bounded vs unbounded growth, 16MB document limit, and shared references.",
        "explanation": "Embed small, bounded arrays always read with the parent; reference when collections grow unboundedly, are shared across entities, or are queried independently."
    },
    {
        "questionId": "sql-easy-1",
        "skill": "PostgreSQL",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "What is the key difference between `INNER JOIN` and `LEFT JOIN` between `users` and `applications`?",
        "options": [
            "`LEFT JOIN` keeps all rows from `users` even if they have zero matching rows in `applications` (with NULLs), while `INNER JOIN` drops unmatched users",
            "`INNER JOIN` returns duplicate rows while `LEFT JOIN` deduplicates automatically",
            "`LEFT JOIN` can only join tables with identical primary key names",
            "`INNER JOIN` modifies rows in place without creating a result set"
        ],
        "correctIndex": 0,
        "rubricSummary": "Relational join semantics for unmatched rows.",
        "explanation": "`LEFT JOIN` preserves every left-table row and fills unmatched right columns with `NULL`, which is essential for finding users with 0 applications."
    },
    {
        "questionId": "sql-med-1",
        "skill": "PostgreSQL",
        "difficulty": "MEDIUM",
        "taskType": "SHORT_EXPLANATION",
        "prompt": "Explain why database transactions (`BEGIN` / `COMMIT` / `ROLLBACK`) matter when updating two related tables (for example, debiting credits and creating an assessment record).",
        "expectedKeywords": [
            ["atomic", "all or nothing", "acid", "consistency"],
            ["rollback", "fail", "partial", "crash", "error"],
            ["isolation", "concurrent", "race"]
        ],
        "minWords": 14,
        "rubricSummary": "Explains atomicity (all-or-nothing) and rollback on failure to prevent partial corrupt state.",
        "explanation": "Transactions ensure atomicity: if the second write fails, `ROLLBACK` undoes the first write so the database never ends up in an inconsistent half-updated state."
    },
    {
        "questionId": "ts-easy-1",
        "skill": "TypeScript",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "Why is TypeScript's `unknown` type safer than `any` when handling untrusted API JSON responses?",
        "options": [
            "`unknown` forces you to narrow or validate the value's type before accessing properties or calling methods",
            "`unknown` strips all type information at compile time and skips checks",
            "`unknown` automatically generates runtime Zod schemas",
            "`any` cannot hold primitive values like strings or numbers"
        ],
        "correctIndex": 0,
        "rubricSummary": "Type narrowing discipline of `unknown` vs opt-out `any`.",
        "explanation": "`any` disables type checking completely, whereas `unknown` requires explicit type guards (`typeof`, `in`, schema validation) before use."
    },
    {
        "questionId": "rest-med-1",
        "skill": "REST API Development",
        "difficulty": "MEDIUM",
        "taskType": "MCQ",
        "prompt": "Which HTTP status code is most appropriate when an authenticated user requests `/api/jobs/123` belonging to another user, or when a job ingestion request is accepted for async background processing?",
        "options": [
            "403/404 for unauthorized cross-user resource access, and 202 Accepted for queued async processing",
            "200 OK for both cases with an error string inside HTML",
            "500 Internal Server Error for cross-user access, and 301 Moved Permanently for async queues",
            "401 Unauthorized for async queues, and 204 No Content for unauthorized access"
        ],
        "correctIndex": 0,
        "rubricSummary": "Proper REST semantics for authorization isolation (403/404) and async queueing (202 Accepted).",
        "explanation": "403/404 protects resource boundaries cleanly without leaking existence, while 202 Accepted signals the request was validated and queued asynchronously."
    },
    {
        "questionId": "git-easy-1",
        "skill": "Git",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "What is the key difference between `git fetch` and `git pull`?",
        "options": [
            "`git fetch` downloads remote commits/refs without altering your current working branch, whereas `git pull` fetches and immediately merges/rebases into your branch",
            "`git fetch` pushes local branches while `git pull` deletes untracked files",
            "`git pull` only checks commit messages without downloading file diffs",
            "There is no difference; both commands are exact aliases"
        ],
        "correctIndex": 0,
        "rubricSummary": "Safe remote inspection (`fetch`) vs fetch+merge (`pull`).",
        "explanation": "`git fetch` updates remote-tracking branches (`origin/main`) safely so you can inspect diffs before merging."
    },
    {
        "questionId": "docker-easy-1",
        "skill": "Docker",
        "difficulty": "EASY",
        "taskType": "MCQ",
        "prompt": "In a Dockerfile for a Node.js API, why should `COPY package*.json ./` and `RUN npm install` appear BEFORE `COPY . .`?",
        "options": [
            "To leverage Docker layer caching so dependencies aren't reinstalled every time application source files change",
            "Because Docker refuses to copy source files if `node_modules` does not exist yet",
            "To reduce the image's network bandwidth by compressing JavaScript files",
            "Because `npm install` deletes all `.js` files in the current directory"
        ],
        "correctIndex": 0,
        "rubricSummary": "Docker build layer caching optimization.",
        "explanation": "Docker caches each instruction layer; putting `package.json` and `npm install` early preserves cached dependency layers whenever only app code changes."
    },
    {
        "questionId": "dsa-med-1",
        "skill": "Data Structures",
        "difficulty": "MEDIUM",
        "taskType": "MCQ",
        "prompt": "What is the average time complexity of looking up whether an item exists in a Hash Set (`Set` in JS/Python) vs scanning an unsorted array of N items?",
        "options": [
            "O(1) average for Hash Set vs O(n) for unsorted array",
            "O(log n) for Hash Set vs O(1) for unsorted array",
            "O(n) for both Hash Set and unsorted array",
            "O(n log n) for Hash Set vs O(n^2) for unsorted array"
        ],
        "correctIndex": 0,
        "rubricSummary": "Hash table lookup complexity vs linear scan.",
        "explanation": "Hash sets compute an index directly from the key hash in O(1) average time, avoiding O(n) linear scanning."
    }
]


SKILL_ALIAS_MAP = {
    "react.js": "React",
    "reactjs": "React",
    "javascript": "JavaScript",
    "js": "JavaScript",
    "es6": "JavaScript",
    "typescript": "TypeScript",
    "ts": "TypeScript",
    "node": "Node.js",
    "node.js": "Node.js",
    "nodejs": "Node.js",
    "express": "Node.js",
    "express.js": "Node.js",
    "python": "Python",
    "fastapi": "Python",
    "django": "Python",
    "flask": "Python",
    "mongodb": "MongoDB",
    "mongoose": "MongoDB",
    "sql": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "postgres": "PostgreSQL",
    "mysql": "PostgreSQL",
    "rest api": "REST API Development",
    "rest apis": "REST API Development",
    "rest api development": "REST API Development",
    "api": "REST API Development",
    "git": "Git",
    "github": "Git",
    "docker": "Docker",
    "dsa": "Data Structures",
    "data structures": "Data Structures",
    "algorithms": "Data Structures"
}


def canonical_question_skill(skill_name: str) -> str:
    low = str(skill_name or "").strip().lower()
    return SKILL_ALIAS_MAP.get(low, str(skill_name or "").strip())


def build_dynamic_question(skill: str, difficulty: str, seq: int) -> Dict[str, Any]:
    diff_label = difficulty.upper()
    slug = re.sub(r"[^a-z0-9]+", "-", skill.lower()).strip("-") or "skill"

    if seq % 2 == 1:
        return {
            "questionId": f"dyn-{slug}-{diff_label.lower()}-{seq}",
            "skill": skill,
            "difficulty": diff_label,
            "taskType": "SHORT_EXPLANATION",
            "prompt": (
                f"[{diff_label}] Describe a concrete scenario where you applied {skill}. "
                f"Explain the problem solved, one key architectural decision or trade-off, and how you verified it worked."
            ),
            "expectedKeywords": [
                [skill.lower(), "project", "system", "feature", "build", "implement"],
                ["trade-off", "decision", "because", "instead", "latency", "scale", "performance", "security", "error"],
                ["test", "verify", "check", "debug", "result", "log", "metric"]
            ],
            "minWords": 15,
            "rubricSummary": f"Evaluates applied knowledge of {skill}: real use case, engineering trade-off, and verification.",
            "explanation": f"Strong answers connect {skill} to a concrete constraint, explain why an alternative was avoided, and state how correctness was verified."
        }

    return {
        "questionId": f"dyn-{slug}-{diff_label.lower()}-{seq}",
        "skill": skill,
        "difficulty": diff_label,
        "taskType": "MCQ",
        "prompt": f"[{diff_label}] When verifying proficiency in {skill} for a production project, which signal provides the strongest engineering evidence?",
        "options": [
            f"Code or architecture where {skill} solves a concrete requirement with error handling, edge-case coverage, and tests",
            f"Listing {skill} in a resume header without linking any usage context",
            f"Cloning a public starter template that happens to contain {skill} in its dependencies",
            f"Watching an introductory video tutorial on {skill}"
        ],
        "correctIndex": 0,
        "rubricSummary": f"Distinguishes verified implementation evidence in {skill} from passive claims.",
        "explanation": f"Demonstrated engineering impact with {skill} requires active implementation, error handling, and verification rather than passive mentions."
    }


def step_difficulty(current: str, last_score: Optional[float]) -> str:
    order = ["EASY", "MEDIUM", "HARD"]
    idx = order.index(current) if current in order else 1
    if last_score is None:
        return order[idx]
    if last_score >= 0.75 and idx < len(order) - 1:
        return order[idx + 1]
    if last_score < 0.5 and idx > 0:
        return order[idx - 1]
    return order[idx]


def select_next_question(
    target_skills: List[str],
    answered_history: List[Dict[str, Any]],
    current_difficulty: str = "MEDIUM"
) -> Dict[str, Any]:
    asked_ids = {str(item.get("questionId", "")) for item in answered_history}
    clean_targets = [s.strip() for s in target_skills if str(s or "").strip()] or ["JavaScript", "React", "Node.js"]

    last_entry = answered_history[-1] if answered_history else None
    last_score = last_entry.get("scoreRatio") if last_entry else None
    next_diff = step_difficulty(current_difficulty, last_score)

    # Track per-skill attempts and lowest scores to prioritize weak areas adaptively
    skill_stats: Dict[str, Dict[str, Any]] = {}
    for s in clean_targets:
        skill_stats[s] = {"attempts": 0, "avgScore": 0.5}

    for entry in answered_history:
        sk = entry.get("skill")
        if sk not in skill_stats:
            skill_stats[sk] = {"attempts": 0, "avgScore": 0.5}
        prev_cnt = skill_stats[sk]["attempts"]
        prev_avg = skill_stats[sk]["avgScore"]
        sc = float(entry.get("scoreRatio", 0.5))
        skill_stats[sk]["attempts"] = prev_cnt + 1
        skill_stats[sk]["avgScore"] = ((prev_avg * prev_cnt) + sc) / (prev_cnt + 1)

    # If the previous answer on a skill was weak (< 0.5) and we've asked it <= 2 times, probe that skill at easier difficulty
    focus_skill = None
    if last_entry and float(last_entry.get("scoreRatio", 1.0)) < 0.5:
        last_sk = last_entry.get("skill")
        if last_sk and skill_stats.get(last_sk, {}).get("attempts", 0) < 2:
            focus_skill = last_sk
            next_diff = "EASY"

    ordered_skills = list(clean_targets)
    ordered_skills.sort(key=lambda s: (skill_stats.get(s, {}).get("attempts", 0), skill_stats.get(s, {}).get("avgScore", 0.5)))
    if focus_skill and focus_skill in ordered_skills:
        ordered_skills.remove(focus_skill)
        ordered_skills.insert(0, focus_skill)

    for skill in ordered_skills:
        canon = canonical_question_skill(skill)
        candidates = [
            q for q in QUESTION_BANK
            if q["skill"].lower() == canon.lower() and q["questionId"] not in asked_ids
        ]
        exact_diff = [q for q in candidates if q["difficulty"] == next_diff]
        chosen = exact_diff[0] if exact_diff else (candidates[0] if candidates else None)
        if chosen:
            return {
                **chosen,
                "skill": skill,
                "adaptedDifficulty": next_diff
            }

    primary_skill = ordered_skills[0]
    return {
        **build_dynamic_question(primary_skill, next_diff, len(answered_history) + 1),
        "adaptedDifficulty": next_diff
    }


def evaluate_response(
    question: Dict[str, Any],
    selected_option_index: Optional[int] = None,
    answer_text: Optional[str] = ""
) -> Dict[str, Any]:
    task_type = question.get("taskType", "MCQ")

    if task_type in ("MCQ", "CODE_TRACE"):
        correct_idx = int(question.get("correctIndex", 0))
        chosen = int(selected_option_index) if selected_option_index is not None else -1
        is_correct = chosen == correct_idx
        score_ratio = 1.0 if is_correct else 0.0
        options = question.get("options") or []
        correct_label = options[correct_idx] if 0 <= correct_idx < len(options) else "Expected option"

        return {
            "scoreRatio": score_ratio,
            "isCorrect": is_correct,
            "earnedPoints": 10 if is_correct else 0,
            "maxPoints": 10,
            "feedback": (
                f"Correct! {question.get('explanation', '')}"
                if is_correct
                else f"Incorrect. Correct answer: \"{correct_label}\". {question.get('explanation', '')}"
            ).strip(),
            "strengthsMatched": [question.get("rubricSummary", "Concept verified")] if is_correct else [],
            "missingConcepts": [] if is_correct else [question.get("rubricSummary", "Core concept")],
            "evaluationUncertainty": 0.05,
            "uncertaintyNote": "Objective choice rubric (low evaluation uncertainty)."
        }

    # SHORT_EXPLANATION rubric grading (strictly text analysis, never executes code)
    text = str(answer_text or "").strip()
    words = [w for w in re.split(r"\s+", text) if w]
    low = text.lower()
    expected_groups: List[List[str]] = question.get("expectedKeywords") or []
    min_words = int(question.get("minWords", 12))

    matched_groups = []
    missing_groups = []
    for idx, group in enumerate(expected_groups):
        if any(kw.lower() in low for kw in group):
            matched_groups.append(", ".join(group[:2]))
        else:
            missing_groups.append(f"Concept group {idx + 1}: {' / '.join(group[:3])}")

    group_ratio = (len(matched_groups) / len(expected_groups)) if expected_groups else (1.0 if len(words) >= min_words else 0.3)
    length_ratio = min(1.0, len(words) / max(1, min_words))
    score_ratio = round(min(1.0, (0.75 * group_ratio) + (0.25 * length_ratio)), 2)

    if len(words) < 5:
        score_ratio = 0.0

    is_correct = score_ratio >= 0.6
    uncertainty = 0.32 if 0.35 <= score_ratio <= 0.75 else 0.18
    uncertainty_note = (
        "Moderate rubric uncertainty: automated keyword/depth scoring on free-text explanation."
        if uncertainty >= 0.25
        else "Low-to-moderate rubric uncertainty on free-text response."
    )

    feedback_parts = []
    if score_ratio >= 0.75:
        feedback_parts.append("Strong explanation covering core trade-offs and technical reasoning.")
    elif score_ratio >= 0.45:
        feedback_parts.append("Partial explanation; add missing technical specifics to raise confidence.")
    else:
        feedback_parts.append("Insufficient detail or missing key concepts in explanation.")

    if question.get("explanation"):
        feedback_parts.append(f"Reference point: {question['explanation']}")

    return {
        "scoreRatio": score_ratio,
        "isCorrect": is_correct,
        "earnedPoints": round(score_ratio * 10, 1),
        "maxPoints": 10,
        "feedback": " ".join(feedback_parts),
        "strengthsMatched": matched_groups,
        "missingConcepts": missing_groups,
        "evaluationUncertainty": uncertainty,
        "uncertaintyNote": uncertainty_note
    }
