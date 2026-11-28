import re
from typing import List, Dict, Optional, Tuple

SKILL_CATALOG = {
    "Python": {
        "category": "Programming Language",
        "aliases": ["python3", "py"],
        "capabilities": ["Scripting", "Backend Development", "Data Processing"],
        "related": {"Django": 0.55, "Flask": 0.55, "FastAPI": 0.55, "Pandas": 0.50}
    },
    "JavaScript": {
        "category": "Programming Language",
        "aliases": ["js", "es6", "es6+", "ecmascript", "vanilla js"],
        "capabilities": ["Web Development", "Frontend Development", "Scripting"],
        "related": {"TypeScript": 0.65, "Node.js": 0.60, "React": 0.55}
    },
    "TypeScript": {
        "category": "Programming Language",
        "aliases": ["ts"],
        "capabilities": ["Type-Safe Web Development", "Frontend Development", "Backend Development"],
        "related": {"JavaScript": 0.90, "React": 0.55, "Angular": 0.55, "Node.js": 0.50}
    },
    "Java": {
        "category": "Programming Language",
        "aliases": ["core java", "jdk", "j2ee"],
        "capabilities": ["Object-Oriented Programming", "Backend Development", "Enterprise Systems"],
        "related": {"Spring Boot": 0.60, "Kotlin": 0.65, "C#": 0.55}
    },
    "C++": {
        "category": "Programming Language",
        "aliases": ["cpp", "c plus plus"],
        "capabilities": ["Systems Programming", "Performance Optimization", "Algorithms"],
        "related": {"C": 0.75, "Rust": 0.50}
    },
    "C": {
        "category": "Programming Language",
        "aliases": ["c language", "ansi c"],
        "capabilities": ["Systems Programming", "Embedded Systems", "Memory Management"],
        "related": {"C++": 0.65}
    },
    "C#": {
        "category": "Programming Language",
        "aliases": ["csharp", "c sharp", ".net", "dotnet", ".net core"],
        "capabilities": ["Backend Development", "Object-Oriented Programming", "Enterprise Systems"],
        "related": {"Java": 0.55, "REST API Development": 0.60}
    },
    "Go": {
        "category": "Programming Language",
        "aliases": ["golang"],
        "capabilities": ["Systems Programming", "Backend Development", "Microservices"],
        "related": {"Microservices": 0.60, "REST API Development": 0.65}
    },
    "Rust": {
        "category": "Programming Language",
        "aliases": ["rustlang"],
        "capabilities": ["Systems Programming", "Memory Safety", "Concurrency"],
        "related": {"C++": 0.50}
    },
    "SQL": {
        "category": "Database",
        "aliases": ["structured query language", "t-sql", "pl/sql"],
        "capabilities": ["Relational Databases", "Data Querying", "Database Design"],
        "related": {"PostgreSQL": 0.75, "MySQL": 0.75, "SQLite": 0.70}
    },
    "HTML": {
        "category": "Frontend Core",
        "aliases": ["html5", "semantic html"],
        "capabilities": ["Web Markup", "Frontend Development", "Accessibility"],
        "related": {"CSS": 0.60}
    },
    "CSS": {
        "category": "Frontend Core",
        "aliases": ["css3", "stylesheets", "flexbox", "css grid"],
        "capabilities": ["Web Styling", "Responsive Design", "Frontend Development"],
        "related": {"Tailwind CSS": 0.70, "SCSS": 0.80, "Bootstrap": 0.65}
    },
    "SCSS": {
        "category": "Frontend Core",
        "aliases": ["sass"],
        "capabilities": ["CSS Preprocessing", "Frontend Development"],
        "related": {"CSS": 0.90}
    },
    "React": {
        "category": "Frontend Framework",
        "aliases": ["react.js", "reactjs", "react js", "react hooks"],
        "capabilities": ["Frontend Development", "UI Engineering", "Single Page Applications", "Component Architecture"],
        "related": {"Next.js": 0.75, "Redux": 0.65, "Vue": 0.55, "Angular": 0.50, "JavaScript": 0.70, "React Native": 0.65}
    },
    "Next.js": {
        "category": "Frontend Framework",
        "aliases": ["nextjs", "next js"],
        "capabilities": ["Full-Stack Web Development", "Server-Side Rendering", "Frontend Development"],
        "related": {"React": 0.85, "TypeScript": 0.55}
    },
    "Vue": {
        "category": "Frontend Framework",
        "aliases": ["vue.js", "vuejs", "vue js", "nuxt", "nuxt.js"],
        "capabilities": ["Frontend Development", "Single Page Applications", "UI Engineering"],
        "related": {"React": 0.55, "Angular": 0.50}
    },
    "Angular": {
        "category": "Frontend Framework",
        "aliases": ["angularjs", "angular.js", "angular 2+"],
        "capabilities": ["Frontend Development", "Single Page Applications", "Enterprise UI"],
        "related": {"TypeScript": 0.70, "React": 0.50, "Vue": 0.50}
    },
    "Tailwind CSS": {
        "category": "Frontend Framework",
        "aliases": ["tailwind", "tailwindcss"],
        "capabilities": ["Utility-First CSS", "Responsive Design", "UI Engineering"],
        "related": {"CSS": 0.75, "Bootstrap": 0.55}
    },
    "Bootstrap": {
        "category": "Frontend Framework",
        "aliases": ["bootstrap 5", "bootstrap css"],
        "capabilities": ["Responsive Design", "UI Components"],
        "related": {"CSS": 0.70, "Tailwind CSS": 0.55}
    },
    "Redux": {
        "category": "State Management",
        "aliases": ["redux toolkit", "rtk", "react-redux"],
        "capabilities": ["State Management", "Frontend Architecture"],
        "related": {"React": 0.75}
    },
    "React Native": {
        "category": "Mobile Framework",
        "aliases": ["react-native"],
        "capabilities": ["Cross-Platform Mobile Development", "Mobile UI"],
        "related": {"React": 0.75}
    },
    "Node.js": {
        "category": "Backend Runtime",
        "aliases": ["node", "nodejs", "node js"],
        "capabilities": ["Backend Development", "Server-Side JavaScript", "Asynchronous I/O"],
        "related": {"Express": 0.75, "NestJS": 0.70, "JavaScript": 0.75, "REST API Development": 0.70}
    },
    "Express": {
        "category": "Backend Framework",
        "aliases": ["express.js", "expressjs", "express js"],
        "capabilities": ["Backend Development", "REST API Development", "Web Middleware"],
        "related": {"REST API Development": 0.80, "Node.js": 0.85, "NestJS": 0.65, "FastAPI": 0.55}
    },
    "NestJS": {
        "category": "Backend Framework",
        "aliases": ["nest.js", "nest js"],
        "capabilities": ["Backend Development", "REST API Development", "TypeScript Backend"],
        "related": {"Node.js": 0.80, "Express": 0.75, "REST API Development": 0.80, "TypeScript": 0.75}
    },
    "FastAPI": {
        "category": "Backend Framework",
        "aliases": ["fast api"],
        "capabilities": ["Backend Development", "REST API Development", "Python Web Services"],
        "related": {"Python": 0.80, "REST API Development": 0.82, "Flask": 0.70, "Django": 0.60}
    },
    "Flask": {
        "category": "Backend Framework",
        "aliases": ["flask api"],
        "capabilities": ["Backend Development", "REST API Development", "Python Web Services"],
        "related": {"Python": 0.75, "REST API Development": 0.75, "FastAPI": 0.70, "Django": 0.60}
    },
    "Django": {
        "category": "Backend Framework",
        "aliases": ["django rest framework", "drf"],
        "capabilities": ["Backend Development", "REST API Development", "ORM & MVC"],
        "related": {"Python": 0.80, "REST API Development": 0.78, "Flask": 0.60, "FastAPI": 0.55}
    },
    "Spring Boot": {
        "category": "Backend Framework",
        "aliases": ["spring", "spring framework", "spring mvc"],
        "capabilities": ["Backend Development", "REST API Development", "Microservices"],
        "related": {"Java": 0.85, "REST API Development": 0.78, "Microservices": 0.70}
    },
    "REST API Development": {
        "category": "API & Architecture",
        "aliases": ["rest", "rest api", "rest apis", "restful", "restful api", "restful apis", "restful web services", "api development", "http apis"],
        "capabilities": ["API Design", "Backend Integration", "HTTP Protocol"],
        "related": {"GraphQL": 0.60, "Express": 0.72, "FastAPI": 0.72, "Microservices": 0.60}
    },
    "GraphQL": {
        "category": "API & Architecture",
        "aliases": ["gql", "apollo graphql"],
        "capabilities": ["API Design", "Schema Modeling"],
        "related": {"REST API Development": 0.60}
    },
    "Microservices": {
        "category": "API & Architecture",
        "aliases": ["microservice", "microservice architecture", "distributed systems"],
        "capabilities": ["System Architecture", "Service Decomposition", "Scalability"],
        "related": {"Docker": 0.60, "Kubernetes": 0.65, "REST API Development": 0.60, "gRPC": 0.65}
    },
    "gRPC": {
        "category": "API & Architecture",
        "aliases": ["protobuf", "protocol buffers"],
        "capabilities": ["RPC Communication", "Microservices"],
        "related": {"Microservices": 0.65, "REST API Development": 0.50}
    },
    "System Design": {
        "category": "Core CS & Architecture",
        "aliases": ["software architecture", "high level design", "hld", "lld", "scalable systems"],
        "capabilities": ["Architecture", "Scalability", "Distributed Systems"],
        "related": {"Microservices": 0.70, "Caching": 0.60}
    },
    "Data Structures & Algorithms": {
        "category": "Core CS & Architecture",
        "aliases": ["dsa", "data structures", "algorithms", "problem solving", "competitive programming"],
        "capabilities": ["Algorithmic Thinking", "Complexity Analysis"],
        "related": {}
    },
    "MongoDB": {
        "category": "Database",
        "aliases": ["mongo", "mongoose", "atlas"],
        "capabilities": ["NoSQL Databases", "Document Storage", "Database Design"],
        "related": {"DynamoDB": 0.60, "Redis": 0.45, "PostgreSQL": 0.40}
    },
    "PostgreSQL": {
        "category": "Database",
        "aliases": ["postgres", "psql", "postgre sql"],
        "capabilities": ["Relational Databases", "SQL", "Database Design", "ACID Transactions"],
        "related": {"SQL": 0.85, "MySQL": 0.70, "SQLite": 0.60}
    },
    "MySQL": {
        "category": "Database",
        "aliases": ["mariadb"],
        "capabilities": ["Relational Databases", "SQL", "Database Design"],
        "related": {"SQL": 0.85, "PostgreSQL": 0.70, "SQLite": 0.60}
    },
    "SQLite": {
        "category": "Database",
        "aliases": ["sqlite3"],
        "capabilities": ["Relational Databases", "Embedded SQL"],
        "related": {"SQL": 0.75, "PostgreSQL": 0.55, "MySQL": 0.55}
    },
    "Redis": {
        "category": "Database",
        "aliases": ["redis cache", "bullmq", "in-memory store"],
        "capabilities": ["Caching", "Message Queues", "Session Management"],
        "related": {"Kafka": 0.50, "RabbitMQ": 0.55}
    },
    "Firebase": {
        "category": "Cloud & BaaS",
        "aliases": ["google firebase", "firestore", "firebase auth"],
        "capabilities": ["Serverless Storage", "Real-Time Sync", "Authentication"],
        "related": {"Supabase": 0.65, "GCP": 0.50}
    },
    "Supabase": {
        "category": "Cloud & BaaS",
        "aliases": ["supabase auth"],
        "capabilities": ["PostgreSQL Hosting", "BaaS"],
        "related": {"PostgreSQL": 0.75, "Firebase": 0.65}
    },
    "DynamoDB": {
        "category": "Database",
        "aliases": ["aws dynamodb"],
        "capabilities": ["NoSQL Databases", "Key-Value Storage"],
        "related": {"AWS": 0.60, "MongoDB": 0.55}
    },
    "Docker": {
        "category": "DevOps & Cloud",
        "aliases": ["docker compose", "dockerfile", "containerization", "containers"],
        "capabilities": ["Containerization", "Environment Isolation", "DevOps"],
        "related": {"Kubernetes": 0.65, "CI/CD": 0.55, "Linux": 0.50}
    },
    "Kubernetes": {
        "category": "DevOps & Cloud",
        "aliases": ["k8s", "helm", "container orchestration"],
        "capabilities": ["Container Orchestration", "Cloud Infrastructure", "DevOps"],
        "related": {"Docker": 0.75, "AWS": 0.50, "GCP": 0.50, "Microservices": 0.60}
    },
    "AWS": {
        "category": "DevOps & Cloud",
        "aliases": ["amazon web services", "ec2", "s3", "aws lambda", "iam"],
        "capabilities": ["Cloud Computing", "Cloud Infrastructure"],
        "related": {"GCP": 0.55, "Azure": 0.55, "Docker": 0.45, "Terraform": 0.50}
    },
    "GCP": {
        "category": "DevOps & Cloud",
        "aliases": ["google cloud", "google cloud platform", "cloud run", "gke"],
        "capabilities": ["Cloud Computing", "Cloud Infrastructure"],
        "related": {"AWS": 0.55, "Azure": 0.55, "Firebase": 0.50}
    },
    "Azure": {
        "category": "DevOps & Cloud",
        "aliases": ["microsoft azure", "azure devops"],
        "capabilities": ["Cloud Computing", "Cloud Infrastructure"],
        "related": {"AWS": 0.55, "GCP": 0.55}
    },
    "Terraform": {
        "category": "DevOps & Cloud",
        "aliases": ["iac", "infrastructure as code"],
        "capabilities": ["Infrastructure Automation", "DevOps"],
        "related": {"AWS": 0.55, "GCP": 0.55, "Kubernetes": 0.50}
    },
    "Linux": {
        "category": "DevOps & Cloud",
        "aliases": ["ubuntu", "unix", "debian", "linux cli"],
        "capabilities": ["Operating Systems", "Server Administration", "Shell Environments"],
        "related": {"Bash": 0.75, "Docker": 0.50}
    },
    "Bash": {
        "category": "DevOps & Cloud",
        "aliases": ["shell", "shell scripting", "zsh"],
        "capabilities": ["Automation Scripting", "CLI Proficiency"],
        "related": {"Linux": 0.75}
    },
    "Git": {
        "category": "Tools & Workflow",
        "aliases": ["git cli", "version control"],
        "capabilities": ["Version Control", "Code Collaboration"],
        "related": {"GitHub": 0.85, "GitLab": 0.85}
    },
    "GitHub": {
        "category": "Tools & Workflow",
        "aliases": ["github actions", "pull requests"],
        "capabilities": ["Version Control Hosting", "Code Review", "Collaboration"],
        "related": {"Git": 0.85, "CI/CD": 0.55, "GitLab": 0.75}
    },
    "GitLab": {
        "category": "Tools & Workflow",
        "aliases": ["gitlab ci"],
        "capabilities": ["Version Control Hosting", "CI/CD Pipelines"],
        "related": {"Git": 0.85, "GitHub": 0.75, "CI/CD": 0.60}
    },
    "CI/CD": {
        "category": "DevOps & Cloud",
        "aliases": ["cicd", "ci cd", "continuous integration", "continuous deployment", "jenkins"],
        "capabilities": ["Automated Testing & Delivery", "DevOps"],
        "related": {"Docker": 0.55, "GitHub": 0.55, "GitLab": 0.55}
    },
    "Vercel": {
        "category": "Deployment",
        "aliases": ["vercel hosting"],
        "capabilities": ["Frontend Deployment", "Edge Hosting"],
        "related": {"Next.js": 0.65, "Netlify": 0.80}
    },
    "Netlify": {
        "category": "Deployment",
        "aliases": ["netlify functions"],
        "capabilities": ["Frontend Deployment", "Static Hosting"],
        "related": {"Vercel": 0.80}
    },
    "Nginx": {
        "category": "DevOps & Cloud",
        "aliases": ["reverse proxy"],
        "capabilities": ["Web Servers", "Load Balancing"],
        "related": {"Linux": 0.50, "Docker": 0.45}
    },
    "Postman": {
        "category": "Testing & Tools",
        "aliases": ["api testing", "swagger", "openapi"],
        "capabilities": ["API Testing", "Documentation"],
        "related": {"REST API Development": 0.65}
    },
    "Jest": {
        "category": "Testing & Tools",
        "aliases": ["unit testing", "vitest", "pytest", "mocha", "cypress", "playwright"],
        "capabilities": ["Automated Testing", "Quality Assurance"],
        "related": {"CI/CD": 0.50}
    },
    "Pandas": {
        "category": "Data & AI",
        "aliases": ["dataframes", "data manipulation"],
        "capabilities": ["Data Analysis", "Tabular Processing"],
        "related": {"NumPy": 0.80, "Python": 0.75}
    },
    "NumPy": {
        "category": "Data & AI",
        "aliases": ["numerical python"],
        "capabilities": ["Numerical Computing", "Array Operations"],
        "related": {"Pandas": 0.75, "Python": 0.75}
    },
    "Scikit-Learn": {
        "category": "Data & AI",
        "aliases": ["sklearn", "scikit learn", "machine learning"],
        "capabilities": ["Classical Machine Learning", "Predictive Modeling"],
        "related": {"Python": 0.70, "Pandas": 0.65, "PyTorch": 0.45, "TensorFlow": 0.45}
    },
    "PyTorch": {
        "category": "Data & AI",
        "aliases": ["torch", "deep learning"],
        "capabilities": ["Deep Learning", "Neural Networks"],
        "related": {"TensorFlow": 0.65, "Python": 0.70}
    },
    "TensorFlow": {
        "category": "Data & AI",
        "aliases": ["keras", "tf"],
        "capabilities": ["Deep Learning", "Neural Networks"],
        "related": {"PyTorch": 0.65, "Python": 0.70}
    },
    "Figma": {
        "category": "Design & Product",
        "aliases": ["ui/ux", "wireframing", "prototyping"],
        "capabilities": ["UI Design", "Design Handoff"],
        "related": {"CSS": 0.40}
    },
    "Communication": {
        "category": "Soft Skill",
        "aliases": ["communication skills", "written communication", "verbal communication", "interpersonal skills", "articulate"],
        "capabilities": ["Stakeholder Alignment", "Documentation"],
        "related": {"Teamwork": 0.60, "Leadership": 0.50}
    },
    "Teamwork": {
        "category": "Soft Skill",
        "aliases": ["collaboration", "cross-functional", "team player", "pair programming"],
        "capabilities": ["Team Collaboration", "Cross-Functional Delivery"],
        "related": {"Communication": 0.60, "Agile": 0.55}
    },
    "Agile": {
        "category": "Methodology",
        "aliases": ["scrum", "kanban", "agile methodologies", "sprint planning", "jira"],
        "capabilities": ["Iterative Delivery", "Project Management"],
        "related": {"Teamwork": 0.55}
    },
    "Leadership": {
        "category": "Soft Skill",
        "aliases": ["mentorship", "mentoring", "ownership", "leading teams", "tech lead"],
        "capabilities": ["Technical Leadership", "Ownership"],
        "related": {"Communication": 0.50}
    },
    "Analytical Thinking": {
        "category": "Soft Skill",
        "aliases": ["analytical skills", "critical thinking", "debugging", "root cause analysis", "troubleshooting"],
        "capabilities": ["Root Cause Analysis", "Complex Reasoning"],
        "related": {"Data Structures & Algorithms": 0.45}
    }
}

_ALIAS_INDEX: Dict[str, str] = {}
_PATTERN_LIST: List[Tuple[str, str, re.Pattern]] = []

def _build_index():
    global _ALIAS_INDEX, _PATTERN_LIST
    _ALIAS_INDEX = {}
    raw_terms = []
    for canonical, meta in SKILL_CATALOG.items():
        _ALIAS_INDEX[canonical.lower()] = canonical
        raw_terms.append((canonical, canonical))
        for alias in meta.get("aliases", []):
            _ALIAS_INDEX[alias.lower()] = canonical
            raw_terms.append((alias, canonical))
    raw_terms.sort(key=lambda x: len(x[0]), reverse=True)
    _PATTERN_LIST = []
    for term, canonical in raw_terms:
        esc = re.escape(term)
        if term.lower() in ["c", "r", "go"]:
            pattern = re.compile(rf'(?<![A-Za-z0-9_+#\.]){re.escape(term.upper() if len(term) == 1 else "Go")}(?![A-Za-z0-9_+#])(?!(?:\.[A-Za-z0-9_]))')
        elif term.lower() in ["ts", "js", "tf", "py"]:
            pattern = re.compile(rf'(?<![A-Za-z0-9_+#\.]){esc}(?![A-Za-z0-9_+#])(?!(?:\.[A-Za-z0-9_]))', re.IGNORECASE)
        elif any(ch in term for ch in ['+', '#', '.']):
            pattern = re.compile(rf'(?<![A-Za-z0-9]){esc}(?![A-Za-z0-9])', re.IGNORECASE)
        else:
            pattern = re.compile(rf'\b{esc}\b', re.IGNORECASE)
        _PATTERN_LIST.append((term, canonical, pattern))

_build_index()

def normalize_skill(raw_skill: str) -> dict:
    if not raw_skill or not raw_skill.strip():
        return {"raw": raw_skill, "canonical": "", "category": "Uncategorized", "confidence": 0.0, "isUncertain": True}
    cleaned = raw_skill.strip()
    low = cleaned.lower()
    if low in _ALIAS_INDEX:
        canon = _ALIAS_INDEX[low]
        meta = SKILL_CATALOG[canon]
        return {
            "raw": cleaned,
            "canonical": canon,
            "category": meta["category"],
            "confidence": 0.96 if low == canon.lower() else 0.92,
            "isUncertain": False
        }
    return {
        "raw": cleaned,
        "canonical": cleaned,
        "category": "Uncategorized",
        "confidence": 0.60,
        "isUncertain": True
    }

def extract_normalized_skills(text: str) -> List[dict]:
    if not text:
        return []
    found: Dict[str, dict] = {}
    for term, canonical, pattern in _PATTERN_LIST:
        m = pattern.search(text)
        if m:
            if canonical not in found:
                meta = SKILL_CATALOG[canonical]
                matched_text = m.group(0)
                is_exact_canon = matched_text.lower() == canonical.lower()
                found[canonical] = {
                    "raw": matched_text,
                    "canonical": canonical,
                    "category": meta["category"],
                    "confidence": 0.95 if is_exact_canon else 0.88
                }
    return sorted(found.values(), key=lambda x: x["canonical"])

def get_catalog_summary() -> dict:
    categories: Dict[str, List[str]] = {}
    entries = []
    for canon, meta in SKILL_CATALOG.items():
        cat = meta["category"]
        categories.setdefault(cat, []).append(canon)
        entries.append({
            "canonical": canon,
            "category": cat,
            "aliases": meta.get("aliases", []),
            "capabilities": meta.get("capabilities", []),
            "related": meta.get("related", {})
        })
    return {
        "totalSkills": len(SKILL_CATALOG),
        "categories": categories,
        "skills": entries
    }

def compare_skill_to_candidate(required_canonical: str, candidate_canonicals: List[str], candidate_context_text: str = "") -> dict:
    norm_req = normalize_skill(required_canonical)
    req_canon = norm_req["canonical"]

    cand_norms = [normalize_skill(c) for c in candidate_canonicals]
    cand_set = {c["canonical"]: c for c in cand_norms if c["canonical"]}

    if req_canon in cand_set:
        return {
            "requiredSkill": req_canon,
            "matchType": "EXACT",
            "score": 1.0,
            "confidence": 0.95,
            "matchedSkill": cand_set[req_canon]["raw"],
            "matchedCanonical": req_canon,
            "relationType": "EXACT_MATCH",
            "isUncertain": False,
            "explanation": f"Direct match found for {req_canon}."
        }

    best_semantic = None
    best_score = 0.0

    req_meta = SKILL_CATALOG.get(req_canon, {})
    req_caps = set(req_meta.get("capabilities", []))

    for cand_canon, cand_info in cand_set.items():
        cand_meta = SKILL_CATALOG.get(cand_canon, {})
        rel_weight = cand_meta.get("related", {}).get(req_canon, 0.0)

        cand_caps = set(cand_meta.get("capabilities", []))
        shared_caps = req_caps.intersection(cand_caps)

        if rel_weight > 0 and rel_weight > best_score:
            best_score = rel_weight
            rel_label = "RELATED_CAPABILITY"
            if req_canon == "REST API Development" and cand_canon in ["Express", "FastAPI", "Django", "Flask", "Spring Boot", "NestJS"]:
                rel_label = "IMPLEMENTS_CAPABILITY"
                explanation = f"{cand_canon} backend work demonstrates transferable experience toward {req_canon}, though explicit API patterns remain unverified."
            elif cand_meta.get("category") == req_meta.get("category") and cand_meta.get("category") in ["Database", "Frontend Framework", "DevOps & Cloud"]:
                rel_label = "SIBLING_TECHNOLOGY"
                explanation = f"Related {req_meta.get('category')} experience ({cand_canon} -> {req_canon}); transferable fundamentals apply, syntax/tooling differs."
            else:
                explanation = f"{cand_canon} provides supporting foundation toward {req_canon}."

            best_semantic = {
                "requiredSkill": req_canon,
                "matchType": "SEMANTIC",
                "score": round(rel_weight, 2),
                "confidence": round(max(0.55, rel_weight - 0.05), 2),
                "matchedSkill": cand_info["raw"],
                "matchedCanonical": cand_canon,
                "relationType": rel_label,
                "isUncertain": True,
                "explanation": explanation
            }
        elif shared_caps and 0.45 > best_score and req_meta.get("category") == cand_meta.get("category") and req_meta.get("category") not in ["Programming Language", "Backend Framework", "Frontend Framework", "Data & AI"]:
            best_score = 0.45
            cap_str = ", ".join(list(shared_caps)[:2])
            best_semantic = {
                "requiredSkill": req_canon,
                "matchType": "SEMANTIC",
                "score": 0.45,
                "confidence": 0.55,
                "matchedSkill": cand_info["raw"],
                "matchedCanonical": cand_canon,
                "relationType": "SHARED_CAPABILITY",
                "isUncertain": True,
                "explanation": f"{cand_canon} shares capability ({cap_str}) with {req_canon}."
            }

    if not best_semantic and candidate_context_text:
        context_skills = extract_normalized_skills(candidate_context_text)
        for cs in context_skills:
            if cs["canonical"] == req_canon:
                return {
                    "requiredSkill": req_canon,
                    "matchType": "SEMANTIC",
                    "score": 0.70,
                    "confidence": 0.65,
                    "matchedSkill": cs["raw"],
                    "matchedCanonical": cs["canonical"],
                    "relationType": "CONTEXT_EVIDENCE",
                    "isUncertain": True,
                    "explanation": f"Mentioned in project/work context for {req_canon}."
                }
            c_meta = SKILL_CATALOG.get(cs["canonical"], {})
            rel_w = c_meta.get("related", {}).get(req_canon, 0.0)
            if rel_w > 0 and rel_w > best_score:
                best_score = rel_w
                best_semantic = {
                    "requiredSkill": req_canon,
                    "matchType": "SEMANTIC",
                    "score": round(rel_w * 0.9, 2),
                    "confidence": 0.62,
                    "matchedSkill": cs["raw"],
                    "matchedCanonical": cs["canonical"],
                    "relationType": "CONTEXT_SEMANTIC",
                    "isUncertain": True,
                    "explanation": f"Project work with {cs['canonical']} provides semantic evidence for {req_canon}."
                }

    if best_semantic:
        return best_semantic

    return {
        "requiredSkill": req_canon,
        "matchType": "MISSING",
        "score": 0.0,
        "confidence": 0.90,
        "matchedSkill": None,
        "matchedCanonical": None,
        "relationType": "NO_MATCH",
        "isUncertain": False,
        "explanation": f"No direct or semantic evidence found for {req_canon}."
    }

def _evidence_multiplier(graph_node: Optional[dict]) -> dict:
    if graph_node is None:
        return {
            "multiplier": 1.0,
            "evidenceLevel": "LEGACY",
            "confidenceScore": None,
            "isWeak": False,
            "weakCode": None,
            "reason": ""
        }
    level = graph_node.get("evidenceLevel", "CLAIMED")
    conf = float(graph_node.get("confidenceScore") or 0)
    conf_ratio = max(0.0, min(1.0, conf / 100.0))
    has_contradiction = bool(graph_node.get("hasContradiction"))

    if level == "NONE" or conf <= 0:
        return {
            "multiplier": 0.0,
            "evidenceLevel": "NONE",
            "confidenceScore": 0,
            "isWeak": True,
            "weakCode": "NO_ACTIVE_EVIDENCE",
            "reason": "Previously tracked skill currently has no active evidence."
        }
    if has_contradiction:
        return {
            "multiplier": 0.42,
            "evidenceLevel": level,
            "confidenceScore": round(conf),
            "isWeak": True,
            "weakCode": "CONFLICTED_EVIDENCE",
            "reason": graph_node.get("contradictionNote") or "Conflicting evidence lowers reliability for this skill."
        }
    if level == "DEMONSTRATED":
        return {
            "multiplier": round(max(0.88, conf_ratio), 2),
            "evidenceLevel": "DEMONSTRATED",
            "confidenceScore": round(conf),
            "isWeak": False,
            "weakCode": None,
            "reason": ""
        }
    if level == "OBSERVED":
        mult = round(min(0.95, 0.78 + conf_ratio * 0.17), 2)
        return {
            "multiplier": mult,
            "evidenceLevel": "OBSERVED",
            "confidenceScore": round(conf),
            "isWeak": False,
            "weakCode": None,
            "reason": ""
        }
    mult = round(min(0.76, 0.56 + conf_ratio * 0.22), 2)
    return {
        "multiplier": mult,
        "evidenceLevel": "CLAIMED",
        "confidenceScore": round(conf),
        "isWeak": True,
        "weakCode": "CLAIMED_ONLY",
        "reason": f"Backed only by claimed resume or manual self-report ({round(conf)}%) without project or assessment proof."
    }

def evaluate_candidate_match(
    candidate_skills: List[str],
    jd_requirements: List[dict],
    candidate_context_text: str = "",
    candidate_graph: Optional[List[dict]] = None,
    opportunity_state: Optional[dict] = None
) -> dict:
    disclaimer = "Evidence-backed compatibility index based on available records; not a hiring probability."
    opp_status = (opportunity_state or {}).get("processingStatus", "COMPLETED")

    if opp_status == "FAILED":
        return {
            "overallScore": 0,
            "canScore": False,
            "analysisState": "FAILED_JD",
            "sparseEvidenceWarning": True,
            "scoreDisclaimer": disclaimer,
            "exactMatches": [],
            "semanticMatches": [],
            "missingGaps": [],
            "strengths": [],
            "weakAreas": [],
            "requirementResults": [],
            "prioritizedGaps": [],
            "summary": {"exactCount": 0, "semanticCount": 0, "missingCount": 0, "requiredMissingCount": 0, "weakCount": 0}
        }

    if not jd_requirements:
        return {
            "overallScore": 0,
            "canScore": False,
            "analysisState": "INCOMPLETE_JD",
            "sparseEvidenceWarning": True,
            "scoreDisclaimer": disclaimer,
            "exactMatches": [],
            "semanticMatches": [],
            "missingGaps": [],
            "strengths": [],
            "weakAreas": [],
            "requirementResults": [],
            "prioritizedGaps": [],
            "summary": {"exactCount": 0, "semanticCount": 0, "missingCount": 0, "requiredMissingCount": 0, "weakCount": 0}
        }

    graph_by_canon: Dict[str, dict] = {}
    if candidate_graph is not None:
        for node in candidate_graph:
            raw_name = node.get("canonical") or node.get("name") or ""
            norm = normalize_skill(raw_name)
            canon = norm["canonical"] or raw_name
            if canon and node.get("evidenceLevel") != "NONE" and (node.get("confidenceScore") or 0) > 0:
                graph_by_canon[canon] = {**node, "canonical": canon}
        active_skill_names = list(graph_by_canon.keys())
    else:
        active_skill_names = candidate_skills or []

    is_empty_profile = len(active_skill_names) == 0 and not (candidate_context_text or "").strip()

    exact_matches = []
    semantic_matches = []
    missing_gaps = []
    strengths = []
    weak_areas = []
    requirement_results = []
    prioritized_gaps = []

    weighted_sum = 0.0
    total_weight = 0.0
    seen_req_skills = set()

    for req in jd_requirements:
        canon = req.get("canonicalSkill") or req.get("skill")
        importance = req.get("importance", "REQUIRED")
        if not canon:
            continue
        req_key = f"{canon}:{importance}"
        if req_key in seen_req_skills:
            continue
        seen_req_skills.add(req_key)

        weight = 1.0 if importance == "REQUIRED" else 0.45
        total_weight += weight

        res = compare_skill_to_candidate(canon, active_skill_names, candidate_context_text)
        res["importance"] = importance
        res["supportingText"] = req.get("supportingText") or req.get("text") or ""
        res["category"] = req.get("category", "TECHNICAL_SKILL")

        matched_canon = res.get("matchedCanonical")
        ev_info = _evidence_multiplier(graph_by_canon.get(matched_canon)) if (candidate_graph is not None and matched_canon) else _evidence_multiplier(None)
        res["matchedEvidenceLevel"] = ev_info["evidenceLevel"]
        res["matchedConfidenceScore"] = ev_info["confidenceScore"]

        if res["matchType"] == "EXACT":
            effective = round(1.0 * ev_info["multiplier"], 2)
            res["rawScore"] = 1.0
            res["score"] = effective
            weighted_sum += weight * effective
            exact_matches.append(res)

            if ev_info["isWeak"]:
                suggested = f"Add project or assessment evidence for {canon} to verify your claimed skill."
                weak_areas.append({
                    "requiredSkill": canon,
                    "matchedCanonical": matched_canon,
                    "importance": importance,
                    "matchType": "EXACT",
                    "matchedEvidenceLevel": ev_info["evidenceLevel"],
                    "matchedConfidenceScore": ev_info["confidenceScore"],
                    "gapType": ev_info["weakCode"],
                    "score": effective,
                    "explanation": ev_info["reason"],
                    "suggestedAction": suggested,
                    "supportingText": res["supportingText"]
                })
                requirement_results.append({
                    "requiredSkill": canon,
                    "category": res["category"],
                    "importance": importance,
                    "outcome": "WEAK_MATCH",
                    "matchType": "EXACT",
                    "matchedCanonical": matched_canon,
                    "matchedEvidenceLevel": ev_info["evidenceLevel"],
                    "matchedConfidenceScore": ev_info["confidenceScore"],
                    "rawScore": 1.0,
                    "effectiveScore": effective,
                    "gapType": ev_info["weakCode"],
                    "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                    "isUncertain": True,
                    "supportingText": res["supportingText"],
                    "explanation": ev_info["reason"],
                    "suggestedAction": suggested
                })
                prioritized_gaps.append({
                    "requiredSkill": canon,
                    "importance": importance,
                    "category": res["category"],
                    "outcome": "WEAK_MATCH",
                    "gapType": ev_info["weakCode"],
                    "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                    "severity": (100 if importance == "REQUIRED" else 45) * (0.65 if ev_info["weakCode"] == "CONFLICTED_EVIDENCE" else 0.35),
                    "explanation": ev_info["reason"],
                    "suggestedAction": suggested
                })
            else:
                strengths.append({
                    "requiredSkill": canon,
                    "matchedCanonical": matched_canon,
                    "importance": importance,
                    "matchedEvidenceLevel": ev_info["evidenceLevel"],
                    "matchedConfidenceScore": ev_info["confidenceScore"],
                    "explanation": res["explanation"],
                    "supportingText": res["supportingText"]
                })
                requirement_results.append({
                    "requiredSkill": canon,
                    "category": res["category"],
                    "importance": importance,
                    "outcome": "STRONG_MATCH",
                    "matchType": "EXACT",
                    "matchedCanonical": matched_canon,
                    "matchedEvidenceLevel": ev_info["evidenceLevel"],
                    "matchedConfidenceScore": ev_info["confidenceScore"],
                    "rawScore": 1.0,
                    "effectiveScore": effective,
                    "gapType": None,
                    "unknownVsConfirmed": None,
                    "isUncertain": False,
                    "supportingText": res["supportingText"],
                    "explanation": res["explanation"],
                    "suggestedAction": ""
                })
        elif res["matchType"] == "SEMANTIC":
            raw_sem = float(res.get("score") or 0.5)
            effective = round(raw_sem * ev_info["multiplier"], 2)
            res["rawScore"] = raw_sem
            res["score"] = effective
            weighted_sum += weight * effective
            semantic_matches.append(res)

            weak_reason = res["explanation"]
            if ev_info["isWeak"] and ev_info["reason"]:
                weak_reason = f"{weak_reason} ({ev_info['reason']})"
            suggested = f"Demonstrate direct {canon} usage via a project or targeted practice (currently inferred from {matched_canon})."
            weak_areas.append({
                "requiredSkill": canon,
                "matchedCanonical": matched_canon,
                "importance": importance,
                "matchType": "SEMANTIC",
                "matchedEvidenceLevel": ev_info["evidenceLevel"],
                "matchedConfidenceScore": ev_info["confidenceScore"],
                "gapType": ev_info["weakCode"] or "SEMANTIC_TRANSFER",
                "score": effective,
                "explanation": weak_reason,
                "suggestedAction": suggested,
                "supportingText": res["supportingText"]
            })
            requirement_results.append({
                "requiredSkill": canon,
                "category": res["category"],
                "importance": importance,
                "outcome": "WEAK_MATCH",
                "matchType": "SEMANTIC",
                "matchedCanonical": matched_canon,
                "matchedEvidenceLevel": ev_info["evidenceLevel"],
                "matchedConfidenceScore": ev_info["confidenceScore"],
                "rawScore": raw_sem,
                "effectiveScore": effective,
                "gapType": "SEMANTIC_TRANSFER",
                "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                "isUncertain": True,
                "supportingText": res["supportingText"],
                "explanation": weak_reason,
                "suggestedAction": suggested
            })
            prioritized_gaps.append({
                "requiredSkill": canon,
                "importance": importance,
                "category": res["category"],
                "outcome": "WEAK_MATCH",
                "gapType": "SEMANTIC_TRANSFER",
                "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                "severity": (100 if importance == "REQUIRED" else 45) * (1.0 - effective) * 0.85,
                "explanation": weak_reason,
                "suggestedAction": suggested
            })
        else:
            gap_type = "INSUFFICIENT_PROFILE_DATA" if is_empty_profile else "NO_EVIDENCE"
            gap_expl = (
                f"Profile currently has no skills or evidence to evaluate {canon}."
                if is_empty_profile
                else f"No supporting evidence recorded for {canon}; may reflect missing documentation rather than confirmed lack of ability."
            )
            suggested = f"Build or log evidence for {canon} in a project or assessment."
            res["gapType"] = gap_type
            res["unknownVsConfirmed"] = "UNKNOWN_OR_INSUFFICIENT"
            res["explanation"] = gap_expl
            missing_gaps.append(res)
            requirement_results.append({
                "requiredSkill": canon,
                "category": res["category"],
                "importance": importance,
                "outcome": "GAP",
                "matchType": "MISSING",
                "matchedCanonical": None,
                "matchedEvidenceLevel": "NONE",
                "matchedConfidenceScore": 0,
                "rawScore": 0.0,
                "effectiveScore": 0.0,
                "gapType": gap_type,
                "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                "isUncertain": False,
                "supportingText": res["supportingText"],
                "explanation": gap_expl,
                "suggestedAction": suggested
            })
            prioritized_gaps.append({
                "requiredSkill": canon,
                "importance": importance,
                "category": res["category"],
                "outcome": "GAP",
                "gapType": gap_type,
                "unknownVsConfirmed": "UNKNOWN_OR_INSUFFICIENT",
                "severity": 100.0 if importance == "REQUIRED" else 45.0,
                "explanation": gap_expl,
                "suggestedAction": suggested
            })

    prioritized_gaps.sort(key=lambda g: g["severity"], reverse=True)
    for idx, g in enumerate(prioritized_gaps):
        g["rank"] = idx + 1

    overall_score = round((weighted_sum / total_weight) * 100) if total_weight > 0 else 0
    overall_score = max(0, min(100, overall_score))

    observed_or_demo_count = sum(
        1 for n in graph_by_canon.values() if n.get("evidenceLevel") in ("OBSERVED", "DEMONSTRATED")
    )
    if is_empty_profile:
        analysis_state = "EMPTY_PROFILE"
        sparse_warning = True
        can_score = False
        overall_score = 0
    elif candidate_graph is not None and (len(graph_by_canon) < 3 or observed_or_demo_count == 0):
        analysis_state = "SPARSE_EVIDENCE"
        sparse_warning = True
        can_score = True
    else:
        analysis_state = "READY"
        sparse_warning = False
        can_score = True

    return {
        "overallScore": overall_score,
        "canScore": can_score,
        "analysisState": analysis_state,
        "sparseEvidenceWarning": sparse_warning,
        "scoreDisclaimer": disclaimer,
        "exactMatches": exact_matches,
        "semanticMatches": semantic_matches,
        "missingGaps": missing_gaps,
        "strengths": strengths,
        "weakAreas": weak_areas,
        "requirementResults": requirement_results,
        "prioritizedGaps": prioritized_gaps[:12],
        "summary": {
            "exactCount": len(exact_matches),
            "semanticCount": len(semantic_matches),
            "missingCount": len(missing_gaps),
            "weakCount": len(weak_areas),
            "requiredMissingCount": sum(1 for g in missing_gaps if g.get("importance") == "REQUIRED")
        }
    }
