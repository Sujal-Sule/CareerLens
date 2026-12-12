import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { transitionNavigate } from "../utils/viewTransitionNavigate";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./landing.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowDown,
  ArrowUpRight,
  ArrowRight,
  Braces,
  Check,
  ChevronDown,
  Code2,
  Database,
  FileText,
  Fingerprint,
  GitBranch,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  LogIn,
  Menu,
  Pause,
  Play,
  ScanLine,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import CareerOrbit from "./components/CareerOrbit";
import ForceEvidenceGraph from "./components/ForceEvidenceGraph";
import { BrandMark, GithubMark, ReactMark } from "./components/Brand";
import Preloader from "./components/Preloader";
import Roll from "./components/Roll";
import NavOverlay, { type MenuItem } from "./components/NavOverlay";
import { useLandingMotion } from "./hooks/useLandingMotion";
import LensCursor from "./components/LensCursor";

gsap.registerPlugin(ScrollTrigger);

const chapters: MenuItem[] = [
  { id: "problem", label: "The problem" },
  { id: "sources", label: "Sources" },
  { id: "evidence", label: "Evidence" },
  { id: "score", label: "The score" },
  { id: "build", label: "What to build" },
  { id: "stack", label: "How it's built" },
  { id: "questions", label: "Questions" },
];

const headerLinks: MenuItem[] = [
  { id: "problem", label: "Problem" },
  { id: "evidence", label: "Evidence" },
  { id: "score", label: "Score" },
  { id: "stack", label: "Build" },
];

const sources = [
  {
    name: "GitHub",
    icon: GithubMark,
    file: "your-project / main",
    title: "142 commits, read in order.",
    description:
      "Authorize a repository and CareerLens walks its history: languages, structure, what you touched and when. Nothing outside the scopes you grant is ever read.",
    signals: [
      "Repository structure",
      "Commit history",
      "Languages & dependencies",
    ],
    command: "sync repositories --authorized",
    result: "142 commits linked to 2 sample repositories",
  },
  {
    name: "Resume",
    icon: FileText,
    file: "your-story.pdf",
    title: "Two pages, parsed into fields.",
    description:
      "PDF or DOCX. Education, projects, and every skill you claimed come out as structured records you can correct before any of them count.",
    signals: [
      "Education & experience",
      "Project descriptions",
      "Self-reported skills",
    ],
    command: "parse resume --format pdf",
    result: "Profile claims extracted with source references",
  },
  {
    name: "Job description",
    icon: ScanLine,
    file: "your-next-role.png",
    title: "Forty lines. Five that matter.",
    description:
      "Paste the text or drop a screenshot and OCR handles the rest. Must-haves are stored separately from the wishlist, because the posting rarely separates them for you.",
    signals: [
      "Text & screenshot OCR",
      "Required capabilities",
      "Preferred qualifications",
    ],
    command: "extract requirements --ocr",
    result: "3 required skills and 2 preferred skills identified",
  },
  {
    name: "Extension",
    icon: Layers3,
    file: "job-inbox / new-opportunity",
    title: "The tab you were going to lose.",
    description:
      "A planned Chrome extension that drops a posting into the same inbox as everything else, with its source URL intact, before the tab closes and takes the role with it.",
    signals: ["Job page capture", "Source URL retained", "One shared inbox"],
    command: "capture job --source browser",
    result: "Sample opportunity added to the unified inbox",
  },
];

const taxonomy = [
  {
    name: "React",
    icon: ReactMark,
    aliases: ["ReactJS", "react.js", "React 18"],
    id: "frontend.react",
    description: "Three spellings, one framework, and the version still matters.",
  },
  {
    name: "Node.js",
    icon: Code2,
    aliases: ["Node", "NodeJS", "Node runtime"],
    id: "backend.node",
    description: "The runtime, however you choose to abbreviate it.",
  },
  {
    name: "TypeScript",
    icon: Braces,
    aliases: ["TS", "Typescript", "TypeScript 5"],
    id: "language.typescript",
    description: "Typed code, whichever way the second T is capitalised.",
  },
  {
    name: "PostgreSQL",
    icon: Database,
    aliases: ["Postgres", "PostgreSQL", "psql client"],
    id: "database.postgresql",
    description: "The database and its client tooling, filed together.",
  },
];

const requirements = [
  {
    name: "React",
    kind: "required",
    detail: "Component architecture & state",
    icon: ReactMark,
  },
  {
    name: "TypeScript",
    kind: "required",
    detail: "Typed contracts & interfaces",
    icon: Braces,
  },
  {
    name: "Responsive CSS",
    kind: "required",
    detail: "Layouts across screen sizes",
    icon: Code2,
  },
  {
    name: "Node.js",
    kind: "preferred",
    detail: "Backend API development",
    icon: GitBranch,
  },
  {
    name: "SQL",
    kind: "preferred",
    detail: "Relational queries & schemas",
    icon: Database,
  },
];

/** Posting order, so scrolling the chapter reads the sentence left to right. */
const requirementNames = requirements.map((item) => item.name);

const profiles = [
  {
    name: "Frontend engineer",
    coverage: 100,
    preferred: 40,
    depth: 75,
    description: "Three of three required skills have a source.",
    gap: "No evidence of SQL migrations anywhere in the profile.",
    evidence: "React, TypeScript, and CSS are linked to project sources.",
  },
  {
    name: "Full stack developer",
    coverage: 67,
    preferred: 85,
    depth: 75,
    description: "Strong at the interface. Thin underneath it.",
    gap: "Database and backend test evidence is the shortest column here.",
    evidence: "Frontend requirements are covered; backend evidence has gaps.",
  },
];

const jobs = [
  {
    name: "Frontend engineer",
    company: "TechCorp Labs",
    source: "Extension",
    score: 88,
    meta: "Three of three required skills have sources",
    short: "T",
    color: "sage",
  },
  {
    name: "React platform engineer",
    company: "CloudScale",
    source: "PDF upload",
    score: 84,
    meta: "React and TypeScript evidence is the strongest in the profile",
    short: "C",
    color: "lilac",
  },
  {
    name: "Full stack developer",
    company: "Apex Data",
    source: "Screenshot",
    score: 74,
    meta: "No migration evidence found",
    short: "A",
    color: "peach",
  },
  {
    name: "UI systems engineer",
    company: "Veritas",
    source: "Extension",
    score: 92,
    meta: "Every core requirement traces back to a source",
    short: "V",
    color: "blue",
  },
];

const pipeline = [
  {
    name: "Capture",
    detail: "PDF, DOCX, screenshot OCR, authorized GitHub reads",
    icon: FileText,
  },
  {
    name: "Process",
    detail: "Redis queues, idempotent retries, failures you can see",
    icon: Layers3,
  },
  {
    name: "Connect",
    detail: "Canonical skills, with the alias and the source attached",
    icon: GitBranch,
  },
  {
    name: "Understand",
    detail: "Weighted comparison, stated formula, scoped next steps",
    icon: Sparkles,
  },
];

const faqs = [
  {
    question: "What is CareerLens?",
    answer:
      "An event-driven platform that assembles a skill profile from a student’s resume, projects, and authorized GitHub activity, then compares it against real job descriptions. This page is an interactive preview of that product, not the product itself.",
  },
  {
    question: "Is the match score a hiring prediction?",
    answer:
      "No. It is arithmetic on two lists. Sixty-five percent of the score is required-skill coverage, twenty percent is preferred coverage, fifteen percent is evidence depth. It cannot tell you whether you will be interviewed, hired, or any good at the job.",
  },
  {
    question: "Does a repository prove I know something?",
    answer:
      "It proves you used something, which is a weaker claim and a more useful one. Observed activity is stored separately from self-reported claims, both keep their source, and where there is no evidence the profile says so rather than guessing.",
  },
  {
    question: "Can I connect a real account here?",
    answer:
      "Not on this page. Sign-in, OAuth, document processing, and job capture are planned platform features. Nothing here uploads a file or asks for a credential, and every number on screen is illustrative.",
  },
];

function SectionLabel({
  number,
  children,
  light = false,
}: {
  number: string;
  children: React.ReactNode;
  light?: boolean;
}) {
  return (
    <div className={`section-label ${light ? "on-light" : ""}`}>
      <span>{number} /</span>
      {children}
    </div>
  );
}

/** Headlines are authored one line at a time so each line can be masked in. */
function Heading({ lines }: { lines: React.ReactNode[] }) {
  return (
    <h2 className="split-heading">
      {lines.map((line, index) => (
        <span className="line" key={index}>
          <span className="line-inner">{line}</span>
        </span>
      ))}
    </h2>
  );
}

function ActionLink({
  href,
  children,
  secondary = false,
}: {
  href: string;
  children: string;
  secondary?: boolean;
}) {
  return (
    <a className={secondary ? "text-link" : "button-primary"} href={href}>
      <Roll>{children}</Roll>
      {secondary ? <ArrowDown size={16} /> : <ArrowUpRight size={19} />}
    </a>
  );
}

export default function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const scorePanelRef = useRef<HTMLDivElement>(null);
  const scoreValueRef = useRef<HTMLSpanElement>(null);
  const scoreArcRef = useRef<SVGCircleElement>(null);
  const scoreTweenRef = useRef<gsap.core.Tween | null>(null);
  // The number on screen is the product of two independent inputs: how much of
  // the panel the reader has scrolled past, and which role they picked. Keeping
  // them apart is what lets the count run backwards when they scroll back up.
  const scoreRevealRef = useRef(0);
  const scoreShownRef = useRef({ value: 0 });
  const scoreMounted = useRef(false);
  const requirementsRef = useRef<HTMLDivElement>(null);
  const manualHover = useRef(false);
  const reduced = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const alreadyBooted =
    typeof window !== "undefined" &&
    sessionStorage.getItem("careerlens_booted") === "1";
  const [booting, setBooting] = useState(!reduced.current && !alreadyBooted);
  const [motionEnabled, setMotionEnabled] = useState(!reduced.current);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const navigate = useNavigate();
  const authPath = isLoggedIn ? "/dashboard" : "/login";

  const handleAuthNav = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      try {
        sessionStorage.setItem("careerlens_booted", "1");
      } catch {}
      transitionNavigate(navigate, authPath, "forward");
    },
    [navigate, authPath],
  );

  useEffect(() => {
    try {
      const token = localStorage.getItem("token");
      setIsLoggedIn(Boolean(token && token !== "undefined" && token !== "null"));
    } catch {
      setIsLoggedIn(false);
    }
    return () => {
      document.documentElement.classList.remove("is-booting", "menu-open");
    };
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("hero");
  const [source, setSource] = useState(0);
  const [requirementFilter, setRequirementFilter] = useState("all");
  const [hoveredSkill, setHoveredSkill] = useState<string | null>(null);
  const [profile, setProfile] = useState(0);
  const [jobFilter, setJobFilter] = useState("All sources");
  const [activePipeline, setActivePipeline] = useState(0);
  const pipelineRef = useRef<HTMLDivElement>(null);
  const pipelineClaimed = useRef(false);
  const current = profiles[profile];
  const score = Math.round(
    current.coverage * 0.65 + current.preferred * 0.2 + current.depth * 0.15,
  );
  const currentSource = sources[source];
  useLandingMotion(rootRef, motionEnabled, !booting, menuOpen);

  const finishBoot = useCallback(() => {
    try {
      sessionStorage.setItem("careerlens_booted", "1");
    } catch {}
    setBooting(false);
  }, []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  /**
   * One writer, two inputs. `scoreRevealRef` is scroll position through the
   * panel; `scoreShownRef` is the arithmetic for the chosen role. Their product
   * is what gets painted, so scrolling up unwinds the count and scrolling back
   * down runs it again without a reload.
   */
  const writeScore = useCallback(() => {
    const value = Math.round(scoreShownRef.current.value * scoreRevealRef.current);
    if (scoreValueRef.current)
      scoreValueRef.current.textContent = String(value);
    if (scoreArcRef.current)
      scoreArcRef.current.setAttribute("stroke-dasharray", `${value} 100`);
  }, []);

  // Changing the target role re-runs the arithmetic in place, at whatever
  // reveal the reader currently has.
  useEffect(() => {
    scoreTweenRef.current?.kill();
    if (!motionEnabled) {
      scoreRevealRef.current = 1;
      scoreShownRef.current.value = score;
      writeScore();
      return;
    }
    if (!scoreMounted.current) {
      scoreMounted.current = true;
      scoreShownRef.current.value = score;
      writeScore();
      return;
    }
    scoreTweenRef.current = gsap.to(scoreShownRef.current, {
      value: score,
      duration: 1.1,
      ease: "power2.out",
      onUpdate: writeScore,
    });
  }, [score, motionEnabled, writeScore]);

  useEffect(() => {
    const panel = scorePanelRef.current;
    if (!panel) return;
    if (!motionEnabled) {
      scoreRevealRef.current = 1;
      writeScore();
      return;
    }
    const trigger = ScrollTrigger.create({
      trigger: panel,
      start: "top 88%",
      end: "top 46%",
      onUpdate: (self) => {
        scoreRevealRef.current = self.progress;
        writeScore();
      },
      onLeave: () => {
        scoreRevealRef.current = 1;
        writeScore();
      },
      onLeaveBack: () => {
        scoreRevealRef.current = 0;
        writeScore();
      },
    });
    scoreRevealRef.current = trigger.progress;
    writeScore();
    return () => trigger.kill();
  }, [motionEnabled, writeScore]);

  /**
   * Scrolling the posting reads it: each requirement lights up in the original
   * sentence as its row passes. Real pointer hover always wins, because the
   * reader asking a direct question beats the page narrating.
   */
  useEffect(() => {
    const layout = requirementsRef.current;
    if (!layout || !motionEnabled) return;
    const clear = () =>
      setHoveredSkill((previous) => (previous === null ? previous : null));
    const trigger = ScrollTrigger.create({
      trigger: layout,
      start: "top 64%",
      end: "bottom 74%",
      onUpdate: (self) => {
        if (manualHover.current) return;
        const index = Math.min(
          requirementNames.length - 1,
          Math.floor(self.progress * requirementNames.length),
        );
        const name = requirementNames[index];
        setHoveredSkill((previous) => (previous === name ? previous : name));
      },
      onLeave: clear,
      onLeaveBack: clear,
    });
    return () => {
      trigger.kill();
      clear();
    };
  }, [motionEnabled]);

  /**
   * The pipeline walks itself as the chapter passes, which is the only honest
   * way to show a sequence. The moment the reader picks a stage by hand the
   * scroll stops overriding them.
   */
  useEffect(() => {
    const track = pipelineRef.current;
    if (!track || !motionEnabled) return;
    const trigger = ScrollTrigger.create({
      trigger: track,
      start: "top 78%",
      end: "bottom 42%",
      onUpdate: (self) => {
        if (pipelineClaimed.current) return;
        const index = Math.min(
          pipeline.length - 1,
          Math.floor(self.progress * pipeline.length),
        );
        setActivePipeline((previous) => (previous === index ? previous : index));
      },
    });
    return () => trigger.kill();
  }, [motionEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle("is-booting", booting);
  }, [booting]);

  useEffect(() => {
    document.documentElement.classList.toggle("menu-open", menuOpen);
  }, [menuOpen]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setMotionEnabled(!media.matches);
    media.addEventListener("change", change);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setActiveNav(entry.target.id);
      },
      { rootMargin: "-15% 0px -60% 0px" },
    );
    // Pinned chapters are wrapped in a pin-spacer, so match at any depth.
    document
      .querySelectorAll("main section[id]")
      .forEach((section) => observer.observe(section));
    return () => {
      media.removeEventListener("change", change);
      observer.disconnect();
    };
  }, []);

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const nextScrolled = window.scrollY > 40;
      setScrolled((prev) => (prev !== nextScrolled ? nextScrolled : prev));
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    setScrolled(window.scrollY > 40);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);

  return (
    <div
      ref={rootRef}
      className={`page landing-root ${motionEnabled ? "motion-enabled" : "motion-paused"}`}
    >
      <LensCursor />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="scroll-progress" aria-hidden="true" />
      {booting && <Preloader onDone={finishBoot} />}

      <header className={`site-header ${scrolled ? "is-scrolled" : ""} ${menuOpen ? "over-menu" : ""}`}>
        <a className="brand" href="#hero" aria-label="CareerLens home">
          <BrandMark />
          <span>
            CareerLens<span className="brand-period">.</span>
          </span>
        </a>
        <nav className="nav-links" aria-label="Main navigation">
          {headerLinks.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={activeNav === item.id ? "location" : undefined}
            >
              <Roll>{item.label}</Roll>
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <button
            className="motion-toggle"
            type="button"
            onClick={() => setMotionEnabled((value) => !value)}
            aria-label={
              motionEnabled ? "Pause animations" : "Enable animations"
            }
            aria-pressed={!motionEnabled}
          >
            {motionEnabled ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <Link className="nav-cta" to={authPath} onClick={handleAuthNav}>
            <Roll>{isLoggedIn ? "Dashboard" : "Log In"}</Roll>
            {isLoggedIn ? <LayoutDashboard size={15} /> : <LogIn size={15} />}
          </Link>
          <button
            ref={menuButtonRef}
            className="menu-toggle"
            type="button"
            aria-label={menuOpen ? "Close chapter index" : "Open chapter index"}
            aria-expanded={menuOpen}
            aria-controls="chapter-index"
            onClick={() => setMenuOpen((value) => !value)}
          >
            <span className="menu-toggle-label">
              <Roll>{menuOpen ? "Close" : "Index"}</Roll>
            </span>
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </header>

      <NavOverlay
        open={menuOpen}
        items={chapters}
        active={activeNav}
        onClose={closeMenu}
        isLoggedIn={isLoggedIn}
      />

      <main id="main">
        <section className="hero" id="hero">
          <div className="hero-inner container">
            <div className="hero-copy">
              <div className="hero-eyebrow eyebrow">
                <span className="status-dot" /> INTERACTIVE PREVIEW ·
                ILLUSTRATIVE DATA THROUGHOUT
              </div>
              <h1 className="hero-title">
                <span className="line">
                  <span className="line-inner">Proof</span>
                </span>
                <span className="line">
                  <span className="line-inner accent">over</span>
                </span>
                <span className="line">
                  <span className="line-inner">keywords.</span>
                </span>
              </h1>
              <p className="hero-description">
                A resume says you know React. CareerLens reads the
                repositories, resumes, and postings behind the claim, then
                shows which of your skills have a source and which are still
                just words.
              </p>
              <div className="hero-actions">
                <ActionLink href="#evidence">See the evidence graph</ActionLink>
                <ActionLink href="#sources" secondary>
                  Start at the sources
                </ActionLink>
                <Link className="text-link" to="/extension">
                  <Roll>Get Browser Extension</Roll>
                  <ArrowUpRight size={16} />
                </Link>
              </div>
              <div className="hero-note">
                <span className="note-line" /> BUILT BY THREE CSE STUDENTS ·
                REACT, EXPRESS, FASTAPI, MONGODB
              </div>
            </div>
          </div>

          <div className="hero-glow" aria-hidden="true" />

          <div className="hero-lens">
            <CareerOrbit motionEnabled={motionEnabled} />
          </div>

          <div className="hero-foot">
            <div className="container">
              <div className="hero-bottom">
                <div className="hero-bottom-intro">
                  <span className="eyebrow">THE SHORT VERSION</span>
                  <p>
                    Four sources in, one profile out, every claim traceable to
                    the commit it came from.
                  </p>
                </div>
                <div className="hero-chapters">
                  <a href="#sources">
                    <span>01</span> The sources
                  </a>
                  <a href="#evidence">
                    <span>02</span> The graph
                  </a>
                  <a href="#score">
                    <span>03</span> The score
                  </a>
                </div>
                <a
                  className="scroll-cue"
                  href="#problem"
                  data-magnetic
                  aria-label="Scroll to the first chapter"
                >
                  <ArrowDown size={20} />
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="idea light-section" id="problem">
          <div className="container">
            <SectionLabel number="01" light>
              WHERE RESUMES RUN OUT
            </SectionLabel>
            <div className="idea-heading">
              <h2 className="idea-statement">
                {"One page, forty keywords, and no way to tell which of them you actually"
                  .split(" ")
                  .map((word, index) => (
                    <span className="statement-word" key={index}>
                      {word}{" "}
                    </span>
                  ))}
                <span className="serif statement-word">earned.</span>
              </h2>
              <p data-reveal>
                You have built things, broken things, and figured them out at
                2am. None of that survives the jump to a bullet point.
              </p>
            </div>
            <div className="problem-list" data-stagger>
              {[
                {
                  number: "01",
                  icon: FileText,
                  title: "A keyword is not a skill.",
                  description:
                    "“React” on a resume could mean one weekend tutorial or three years of production work. On its own the word carries no weight, so nobody gives it any.",
                  tags: ["“React”", "Evidence: none"],
                },
                {
                  number: "02",
                  icon: Target,
                  title: "Postings bury the point.",
                  description:
                    "Forty lines of boilerplate hide maybe five real requirements. Everything after those five is a wishlist, and reading it as a checklist is how good candidates talk themselves out of applying.",
                  tags: ["40 lines", "5 that matter"],
                },
                {
                  number: "03",
                  icon: GitBranch,
                  title: "“Learn SQL” is not a plan.",
                  description:
                    "Knowing you are short on something is useless until it becomes a specific thing you can build this month and link to when it is done.",
                  tags: ["Gap found", "Project scoped ↗"],
                },
              ].map((item) => (
                <article className="problem-row" key={item.number}>
                  <span className="row-index">{item.number}</span>
                  <div className="problem-head">
                    <item.icon size={30} strokeWidth={1.1} />
                    <h3>{item.title}</h3>
                  </div>
                  <p>{item.description}</p>
                  <div className="problem-tags">
                    <span>{item.tags[0]}</span>
                    <ArrowRight size={16} />
                    <span>{item.tags[1]}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <div className="ticker" aria-label="Show your work, then show the receipts.">
          <div className="ticker-track" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <span>SHOW YOUR WORK.</span>
                <span className="ticker-flower">✳</span>
                <span className="serif">Then show the receipts.</span>
                <span className="ticker-flower">✳</span>
              </div>
            ))}
          </div>
        </div>

        <div className="handoff">
          <section className="ingestion section-pad" id="sources">
            <div className="container">
              <SectionLabel number="02">FOUR WAYS IN, ONE PROFILE</SectionLabel>
              <div className="split-layout">
                <div className="section-copy" data-reveal>
                  <Heading
                    lines={[
                      "Everything you've built,",
                      <span className="serif accent" key="one">
                        spelled one way.
                      </span>,
                    ]}
                  />
                  <p>
                    A resume, a repository, a screenshot of a posting, a tab you
                    saved at midnight. They arrive in four different shapes and
                    a dozen different spellings of the same five technologies.
                  </p>
                  <div
                    className="source-options"
                    aria-label="Explore data sources"
                  >
                    {sources.map((item, index) => (
                      <button
                        type="button"
                        key={item.name}
                        className={source === index ? "active" : ""}
                        onClick={() => setSource(index)}
                        aria-pressed={source === index}
                      >
                        <item.icon size={19} />
                        <span>{item.name}</span>
                        <ArrowUpRight size={17} />
                      </button>
                    ))}
                  </div>
                  <span className="demo-label">
                    <span className="status-dot" /> INTERACTIVE PRODUCT PREVIEW
                  </span>
                </div>
                <div className="source-visual">
                  <div className="source-panel">
                    <div className="panel-top">
                      <span className="panel-eyebrow">
                        <span className="status-dot" /> YOUR CONNECTED PROFILE
                      </span>
                      <span className="panel-lock">
                        <LockKeyhole size={12} /> LOCAL PREVIEW
                      </span>
                    </div>
                    <div className="panel-body" key={source}>
                      <div className="panel-lead">
                        <currentSource.icon size={44} strokeWidth={0.9} />
                        <div>
                          <strong>{currentSource.name}</strong>
                          <span>{currentSource.file}</span>
                        </div>
                        <span className="panel-check">
                          <Check size={16} />
                        </span>
                      </div>
                      <div className="panel-scan" aria-hidden="true">
                        <i />
                      </div>
                      <ul className="panel-signals">
                        {currentSource.signals.map((signal, i) => (
                          <li
                            key={signal}
                            style={{ "--i": i } as React.CSSProperties}
                          >
                            <span>0{i + 1}</span>
                            {signal}
                            <Check size={13} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="panel-foot">
                      <BrandMark />
                      <div>
                        CareerLens
                        <span>Source kept. Context kept.</span>
                      </div>
                      <Fingerprint size={22} strokeWidth={1.2} />
                    </div>
                  </div>
                  <div className="source-summary" data-reveal aria-live="polite">
                    <h3>{currentSource.title}</h3>
                    <p>{currentSource.description}</p>
                  </div>
                  <details className="processing-log">
                    <summary>
                      Inspect the example processing log <ChevronDown size={14} />
                    </summary>
                    <code>
                      $ careerlens {currentSource.command}
                      <br />
                      <span>✓ {currentSource.result}</span>
                      <br />✓ Source reference retained
                    </code>
                  </details>
                </div>
              </div>
            </div>
          </section>

          <section className="taxonomy" aria-label="Skill normalization">
            <div className="taxonomy-stage">
              <div className="stack-panel stack-intro">
                <div className="container stack-inner">
                  <SectionLabel number="02">
                    ALIAS → CANONICAL RECORD
                  </SectionLabel>
                  <Heading
                    lines={[
                      "The same skill,",
                      <span className="serif" key="connection">
                        written twelve ways.
                      </span>,
                    ]}
                  />
                  <p className="stack-lede">
                    ReactJS, react.js, React 18. Three strings, one framework.
                    CareerLens files them under a single record and keeps the
                    alias it saw, so the version and the context survive the
                    tidying up.
                  </p>
                  <div className="stack-foot">
                    <span>FOUR RECORDS, DRAWN FROM TWELVE ALIASES.</span>
                    <span>
                      KEEP SCROLLING <ArrowDown size={15} />
                    </span>
                  </div>
                </div>
              </div>
              {taxonomy.map((item, i) => (
                <article className="stack-panel stack-card" key={item.name}>
                  <span className="stack-watermark" aria-hidden="true">
                    <item.icon size={520} strokeWidth={0.7} />
                  </span>
                  <div className="container stack-inner">
                    <div className="stack-top">
                      <span>0{i + 1} / NORMALIZE</span>
                      <item.icon size={42} strokeWidth={0.9} />
                    </div>
                    <div className="alias-list">
                      {item.aliases.map((alias) => (
                        <span key={alias}>{alias}</span>
                      ))}
                    </div>
                    <div className="stack-connector">
                      <span />
                      <ArrowDown size={22} strokeWidth={1.2} />
                      <span />
                    </div>
                    <div className="stack-name">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <span className="taxonomy-id">{item.id}</span>
                    </div>
                    <div className="stack-meta">
                      <span>CANONICAL SKILL RECORD</span>
                      <span>
                        0{i + 1} / {String(taxonomy.length).padStart(2, "0")}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        <section className="evidence section-pad" id="evidence">
          <div className="container">
            <div className="section-heading-row">
              <div>
                <SectionLabel number="03">
                  WHERE EVERY CLAIM COMES FROM
                </SectionLabel>
                <Heading
                  lines={[
                    "Click a skill and see",
                    <span className="serif accent" key="source">
                      exactly what backs it.
                    </span>,
                  ]}
                />
              </div>
              <p data-reveal>
                Every line in this graph is a source: a commit, a repository, a
                resume entry. Drag a node to follow it. Nothing here claims
                mastery — a repository shows that you used a thing, which is a
                smaller and far more honest claim.
              </p>
            </div>
            <div className="evidence-shell" data-curtain>
              <div className="evidence-head">
                <span>
                  <span className="status-dot" /> YOUR EVIDENCE GRAPH
                </span>
                <span>ILLUSTRATIVE PROFILE / 01</span>
              </div>
              <ForceEvidenceGraph motionEnabled={motionEnabled} />
            </div>
          </div>
        </section>

        <section id="score">
          <div className="requirements light-section section-pad">
            <div className="container">
              <div className="section-heading-row">
                <div>
                  <SectionLabel number="04" light>
                    READ THE POSTING FIRST
                  </SectionLabel>
                  <Heading
                    lines={[
                      "Five requirements,",
                      <span className="serif" key="bonus">
                        pulled out of forty lines.
                      </span>,
                    ]}
                  />
                </div>
                <p data-reveal>
                  Hover a requirement to see where it appears in the original
                  text. Must-haves and nice-to-haves are stored apart, because
                  the posting almost never separates them for you.
                </p>
              </div>
              <div className="requirements-layout" ref={requirementsRef}>
                <article className="job-quote">
                  <div className="document-heading">
                    <FileText size={19} strokeWidth={1.3} />
                    <span>THE OPPORTUNITY</span>
                    <span>EXAMPLE</span>
                  </div>
                  <h3>Frontend engineer</h3>
                  <span className="job-type">Product team · Full time</span>
                  <p>
                    “We’re looking for an engineer proficient in{" "}
                    {["React", "TypeScript", "Responsive CSS"].map(
                      (skill, i) => (
                        <span key={skill}>
                          {i > 0 && (i === 2 ? ", and " : ", ")}
                          <mark
                            className={
                              hoveredSkill === skill ? "highlighted" : ""
                            }
                          >
                            {skill}
                          </mark>
                        </span>
                      ),
                    )}
                    . Experience with{" "}
                    <mark
                      className={`preferred ${hoveredSkill === "Node.js" ? "highlighted" : ""}`}
                    >
                      Node.js
                    </mark>{" "}
                    and{" "}
                    <mark
                      className={`preferred ${hoveredSkill === "SQL" ? "highlighted" : ""}`}
                    >
                      SQL
                    </mark>{" "}
                    is a bonus.”
                  </p>
                  <div className="document-footer">
                    <ScanLine size={16} strokeWidth={1.3} /> Structured
                    requirements, with the original sentence kept alongside.
                  </div>
                </article>
                <div className="extracted-requirements">
                  <div className="filter-group" aria-label="Filter requirements">
                    {[
                      ["all", "All skills"],
                      ["required", "Required"],
                      ["preferred", "Preferred"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRequirementFilter(id)}
                        aria-pressed={requirementFilter === id}
                        className={requirementFilter === id ? "active" : ""}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="requirement-results" aria-live="polite">
                    {requirements
                      .filter(
                        (item) =>
                          requirementFilter === "all" ||
                          item.kind === requirementFilter,
                      )
                      .map((item) => (
                        <div
                          key={item.name}
                          className="requirement-row"
                          onMouseEnter={() => {
                            manualHover.current = true;
                            setHoveredSkill(item.name);
                          }}
                          onMouseLeave={() => {
                            manualHover.current = false;
                            setHoveredSkill(null);
                          }}
                        >
                          <div className="requirement-icon">
                            <item.icon size={19} />
                          </div>
                          <div>
                            <strong>{item.name}</strong>
                            <span>{item.detail}</span>
                          </div>
                          <span className={`requirement-badge ${item.kind}`}>
                            {item.kind === "required"
                              ? "Required"
                              : "Preferred"}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="match-section section-pad">
            <div className="container">
              <SectionLabel number="04">THEN DO THE ARITHMETIC</SectionLabel>
              <div className="split-layout">
                <div className="section-copy" data-reveal>
                  <Heading
                    lines={[
                      "A score you can",
                      <span className="serif accent" key="reason">
                        argue with.
                      </span>,
                    ]}
                  />
                  <p>
                    Required coverage at sixty-five percent, preferred at
                    twenty, evidence depth at fifteen. That is the entire
                    formula, printed under the number so you can check it.
                  </p>
                  <div
                    className="role-switch"
                    aria-label="Choose an example target role"
                  >
                    {profiles.map((item, i) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => setProfile(i)}
                        className={profile === i ? "active" : ""}
                        aria-pressed={profile === i}
                      >
                        <span>0{i + 1}</span>
                        {item.name}
                        <ArrowUpRight size={17} />
                      </button>
                    ))}
                  </div>
                  <div className="match-note">
                    <Fingerprint size={18} strokeWidth={1.3} />
                    <p>
                      It measures coverage of a posting.
                      <br />
                      It does not measure you.
                    </p>
                  </div>
                </div>
                <div className="score-panel" ref={scorePanelRef}>
                  <div className="score-topline">
                    <span>YOUR ROLE ALIGNMENT</span>
                    <span className="sample-badge">SAMPLE PROFILE</span>
                  </div>
                  <div aria-live="polite" className="score-live">
                    <div className="score-display">
                      <div
                        className="score-orb"
                        style={{ "--score": score } as React.CSSProperties}
                      >
                        <svg viewBox="0 0 180 180" aria-hidden="true">
                          <circle cx="90" cy="90" r="78" />
                          <circle
                            ref={scoreArcRef}
                            className="score-arc"
                            cx="90"
                            cy="90"
                            r="78"
                            pathLength="100"
                            strokeDasharray="0 100"
                          />
                        </svg>
                        <div>
                          <strong ref={scoreValueRef}>0</strong>
                          <span>OUT OF 100</span>
                        </div>
                      </div>
                      <div className="score-context">
                        <span className="eyebrow">{current.name}</span>
                        <h3>{current.description}</h3>
                        <span>
                          <span className="status-dot" /> Evidence-informed
                          match
                        </span>
                      </div>
                    </div>
                    <div className="score-bars">
                      {[
                        {
                          label: "Required skills",
                          weight: 65,
                          value: current.coverage,
                        },
                        {
                          label: "Preferred skills",
                          weight: 20,
                          value: current.preferred,
                        },
                        {
                          label: "Evidence depth",
                          weight: 15,
                          value: current.depth,
                        },
                      ].map((item) => (
                        <div className="score-factor" key={item.label}>
                          <div>
                            <span>
                              {item.label} <small>{item.weight}% weight</small>
                            </span>
                            <strong>{item.value}%</strong>
                          </div>
                          <div className="score-bar">
                            <div
                              className="score-bar-fill"
                              style={{ width: `${item.value}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="score-insight">
                      <Sparkles size={18} strokeWidth={1.3} />
                      <p>{current.gap}</p>
                      <ArrowUpRight size={17} />
                    </div>
                    <p className="score-formula">
                      {current.coverage} × .65 + {current.preferred} × .20 +{" "}
                      {current.depth} × .15 = {score} (rounded)
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="gaps section-pad" id="build">
          <div className="container gaps-container">
            {/* SCREEN 1 */}
            <div className="gaps-screen-1">
              <div className="gaps-left">
                <SectionLabel number="05">FROM GAP TO SHIPPED THING</SectionLabel>
                <Heading
                  lines={[
                    "A missing skill is just",
                    <span className="serif" key="forward">
                      an unstarted project.
                    </span>,
                  ]}
                />
                <p className="gaps-subtext">
                  Each gap resolves into something specific: small enough to
                  finish, concrete enough to link from your profile once it is
                  done.
                </p>
              </div>
              
              <div className="gaps-right roadmap">
                {[
                  {
                    number: "01",
                    status: "NO EVIDENCE",
                    title: "You have queries. You need migrations.",
                    skill: "SQL · Schema migrations",
                    text: "The target role asks for versioned schema changes. Your profile shows SELECT statements and nothing that alters a table.",
                    action: "Build a PostgreSQL migration suite",
                    steps: [
                      "Design a small relational schema",
                      "Add versioned up and down migrations",
                      "Document and test the rollback path",
                    ],
                  },
                  {
                    number: "02",
                    status: "PARTIAL EVIDENCE",
                    title: "One process is not a concurrency story.",
                    skill: "Node.js · Concurrency",
                    text: "You have shipped HTTP APIs. Nothing in the evidence shows work moving across threads or processes under load.",
                    action: "Benchmark a worker thread",
                    steps: [
                      "Move a CPU-heavy task into a worker",
                      "Compare single-thread and worker latency",
                      "Publish the measurements in your README",
                    ],
                  },
                ].map((item) => (
                  <article className="roadmap-item" key={item.number}>
                    <div className="roadmap-top">
                      <span>{item.number}</span>
                      <span>{item.status}</span>
                      <ArrowUpRight size={26} strokeWidth={1.1} />
                    </div>
                    <span className="eyebrow">{item.skill}</span>
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                  </article>
                ))}
              </div>
            </div>

            {/* SCREEN 2 */}
            <div className="gaps-screen-2">
              <div className="inbox-intro">
                <h3>And the roles you were keeping in open tabs.</h3>
                <p>
                  Saved postings land in one list with their source and their
                  score, so comparing them is reading a column rather than
                  reopening four tabs.
                </p>
              </div>
            <div className="inbox-shell" data-skew>
              <div className="inbox-toolbar">
                <span>
                  <Layers3 size={17} strokeWidth={1.3} /> Your opportunities{" "}
                  <small>
                    {
                      jobs.filter(
                        (job) =>
                          jobFilter === "All sources" ||
                          job.source === jobFilter,
                      ).length
                    }
                  </small>
                </span>
                <div className="filter-group" aria-label="Filter job sources">
                  {["All sources", "Extension", "PDF upload", "Screenshot"].map(
                    (filter) => (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setJobFilter(filter)}
                        aria-pressed={jobFilter === filter}
                        className={jobFilter === filter ? "active" : ""}
                      >
                        {filter}
                      </button>
                    ),
                  )}
                </div>
              </div>
              <div className="inbox-table-head">
                <span>ROLE &amp; COMPANY</span>
                <span>SAVED FROM</span>
                <span>ALIGNMENT</span>
                <span />
              </div>
              <div className="inbox-results" aria-live="polite">
                {jobs
                  .filter(
                    (job) =>
                      jobFilter === "All sources" || job.source === jobFilter,
                  )
                  .map((job) => (
                    <details className="job-row" key={job.name}>
                      <summary>
                        <div className="job-identity">
                          <span className={`company-logo ${job.color}`}>
                            {job.short}
                          </span>
                          <div>
                            <strong>{job.name}</strong>
                            <span>{job.company}</span>
                          </div>
                        </div>
                        <span className="job-source">{job.source}</span>
                        <span className="job-score">
                          <span className="tiny-score-track">
                            <i style={{ width: `${job.score}%` }} />
                          </span>
                          {job.score}
                          <small>%</small>
                        </span>
                        <ChevronDown size={17} strokeWidth={1.3} />
                      </summary>
                      <div className="job-expanded">
                        <Check size={16} strokeWidth={1.3} />
                        <span>{job.meta}. Illustrative opportunity data.</span>
                        <a href="#score">
                          Explore score breakdown <ArrowUpRight size={14} />
                        </a>
                      </div>
                    </details>
                  ))}
              </div>
              <div className="inbox-bottom">
                <span className="status-dot" /> ILLUSTRATIVE JOBS · SAMPLE
                ALIGNMENT VALUES
              </div>
            </div>
            </div>
          </div>
        </section>

        <section id="stack" className="stack-overlap">
          <div className="pipeline-section section-pad">
            <div className="container">
              <div className="section-heading-row">
                <div>
                  <SectionLabel number="06">THE PARTS UNDERNEATH</SectionLabel>
                  <Heading
                    lines={[
                      "Every stage keeps",
                      <span className="serif" key="surface">
                        its paper trail.
                      </span>,
                    ]}
                  />
                </div>
                <p data-reveal>
                  React and Express at the front, a FastAPI service for
                  extraction, MongoDB for records, Redis queues between them.
                  Each hop writes down what it read, when, and which version of
                  the model touched it.
                </p>
              </div>
              <div className="stat-band" data-stagger>
                {[
                  { value: 4, label: "ways into the profile" },
                  { value: 15, label: "record types, all with provenance" },
                  { value: 3, label: "services behind the API" },
                ].map((stat) => (
                  <div className="stat" key={stat.label}>
                    <span
                      className="stat-num"
                      data-count={stat.value}
                      data-pad="2"
                    >
                      {String(stat.value).padStart(2, "0")}
                    </span>
                    <span className="stat-label">{stat.label}</span>
                  </div>
                ))}
              </div>
              <div className="pipeline-track" ref={pipelineRef} data-stagger>
                {pipeline.map((item, i) => (
                  <button
                    key={item.name}
                    type="button"
                    className={`pipeline-step ${activePipeline === i ? "active" : ""}`}
                    onMouseEnter={() => {
                      pipelineClaimed.current = true;
                      setActivePipeline(i);
                    }}
                    aria-pressed={activePipeline === i}
                  >
                    <div>
                      <span>0{i + 1}</span>
                      <item.icon size={28} strokeWidth={1.1} />
                    </div>
                    <h3>{item.name}</h3>
                    <p>{item.detail}</p>
                    <ArrowRight size={20} strokeWidth={1.3} />
                  </button>
                ))}
              </div>
              <div className="pipeline-caption" aria-live="polite" data-reveal>
                <span className="status-dot" /> STAGE 0{activePipeline + 1}
                <span>{pipeline[activePipeline].detail}</span>
                <span>PLATFORM ARCHITECTURE PREVIEW</span>
              </div>
            </div>
          </div>

          <div className="trust-section light-section section-pad" id="trust-section" style={{ background: "transparent", pointerEvents: "none" }}>
            <div className="horizontal-slices" aria-hidden="true">
              {[...Array(5)].map((_, i) => (
                <div className="slice" key={i}></div>
              ))}
            </div>
            <div className="container">
              <div className="split-layout">
                <div className="section-copy trust-copy">
                  <SectionLabel number="06" light>
                    AND THE RULES IT FOLLOWS
                  </SectionLabel>
                  <Heading
                    lines={[
                      "Missing information",
                      <span className="serif" key="trust">
                        never gets invented.
                      </span>,
                    ]}
                  />
                  <p>
                    That is a design rule, not a tagline. If a claim cannot name
                    where it came from, the platform is built to leave the field
                    empty and say so.
                  </p>
                </div>
                <div className="trust-promises trust-list">
                  {[
                    {
                      icon: LockKeyhole,
                      title: "Access is granted, never assumed.",
                      text: "GitHub reads go through OAuth with the scopes listed up front. Revoking is one click on your side, not a support request on ours.",
                    },
                    {
                      icon: Fingerprint,
                      title: "Every observation names its source.",
                      text: "Source type, reference, excerpt location, capture time, and the processing version that produced it. Five fields, stored with the claim.",
                    },
                    {
                      icon: Trash2,
                      title: "Deletion actually deletes.",
                      text: "Removing a source invalidates everything derived from it. The scores recompute and the old evidence does not linger in a cache somewhere.",
                    },
                  ].map((item) => (
                    <article key={item.title}>
                      <item.icon size={24} strokeWidth={1.2} />
                      <div>
                        <h3>{item.title}</h3>
                        <p>{item.text}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="faq-section section-pad" id="questions">
          <div className="container faq-layout">
            <div data-reveal>
              <SectionLabel number="07">
                WHAT THIS IS, AND WHAT IT IS NOT
              </SectionLabel>
              <Heading
                lines={[
                  "Four things worth",
                  <span className="serif" key="answers">
                    getting straight.
                  </span>,
                ]}
              />
            </div>
            <div className="faq-list" data-reveal>
              {faqs.map((faq, i) => (
                <details name="faq" key={faq.question}>
                  <summary>
                    <span className="faq-num">0{i + 1}</span>
                    <h3>{faq.question}</h3>
                    <span className="expand-icon">+</span>
                  </summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="closing" id="next">
          <div className="container">
            <div className="closing-top" data-reveal>
              <span className="eyebrow">
                <span className="status-dot" /> INTERACTIVE PREVIEW ·
                ILLUSTRATIVE DATA
              </span>
              <span className="eyebrow">CAREERLENS 2026</span>
            </div>
            <div className="closing-main" data-reveal>
              <h2 className="split-heading closing-headline">
                <span className="line">
                  <span className="line-inner">You already did the work.</span>
                </span>
                <span className="line">
                  <span className="line-inner serif">
                    Go look at the proof.
                  </span>
                </span>
              </h2>
              <Link
                to={authPath}
                onClick={handleAuthNav}
                className="closing-button"
                data-magnetic
                aria-label={isLoggedIn ? "Open your dashboard" : "Log in to CareerLens"}
              >
                <ArrowUpRight size={54} strokeWidth={1} />
              </Link>
            </div>
            <div className="closing-bottom">
              <p>
                {isLoggedIn
                  ? "Your session is active. Open your dashboard to view matches and verify your evidence."
                  : "Start at your profile to assemble verified skills and link them to real opportunities."}
              </p>
              <Link to={authPath} onClick={handleAuthNav} className="text-link">
                <Roll>{isLoggedIn ? "Open Dashboard" : "Sign In to CareerLens"}</Roll>
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-wordmark" aria-hidden="true">
            CareerLens<span>®</span>
          </div>
          <div className="footer-bottom">
            <span>© 2026 CareerLens </span>
            <span>Evidence-based career intelligence</span>
            <div className="footer-links">
              <Link to="/extension" className="footer-privacy-link">
                <Roll>Browser Extension</Roll>
              </Link>
              <Link to="/privacy" className="footer-privacy-link">
                <Roll>Privacy Policy</Roll>
              </Link>
              <Link to="/terms" className="footer-privacy-link">
                <Roll>Terms of Service</Roll>
              </Link>
            </div>
            <a href="#hero" className="back-top">
              <Roll>Back to top</Roll>
              <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
