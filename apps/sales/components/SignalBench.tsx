"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Code2, ShieldCheck, Zap, Brain, Activity, Menu, X, Play, LockKeyhole, Workflow, CircleCheck, Terminal, FileText, Layers, Globe, Gauge, Copy, Sparkles, Users, Server, Webhook, BookOpen, SlidersHorizontal, LogIn, FlaskConical } from "lucide-react";
import dynamic from "next/dynamic";
import SignalBenchIntro from "./SignalBenchIntro";
import WelhireMascot from "./WelhireMascot";
const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

type ModalKind = "demo" | "sandbox" | "api" | null;
type SupportedLanguage = "C" | "Java" | "Python" | "JavaScript";
type TestRunState = "idle" | "running" | "complete";

const supportedLanguages: SupportedLanguage[] = ["C", "Java", "Python", "JavaScript"];
const languageConfig: Record<SupportedLanguage, { extension: string; monaco: string; starter: string }> = {
  C: { extension: "c", monaco: "c", starter: `#include <stdlib.h>

int* twoSum(int* nums, int numsSize, int target, int* returnSize) {
    int* result = malloc(2 * sizeof(int));
    for (int i = 0; i < numsSize; i++) {
        for (int j = i + 1; j < numsSize; j++) {
            if (nums[i] + nums[j] == target) {
                result[0] = i;
                result[1] = j;
                *returnSize = 2;
                return result;
            }
        }
    }
    *returnSize = 0;
    return result;
}` },
  Java: { extension: "java", monaco: "java", starter: `import java.util.HashMap;
import java.util.Map;

class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int needed = target - nums[i];
            if (seen.containsKey(needed)) {
                return new int[] { seen.get(needed), i };
            }
            seen.put(nums[i], i);
        }
        return new int[] {};
    }
}` },
  Python: { extension: "py", monaco: "python", starter: `def two_sum(nums, target):
    seen = {}
    for index, number in enumerate(nums):
        needed = target - number
        if needed in seen:
            return [seen[needed], index]
        seen[number] = index
    return []` },
  JavaScript: { extension: "js", monaco: "javascript", starter: `function twoSum(nums, target) {
    const seen = new Map();
    for (let index = 0; index < nums.length; index += 1) {
        const needed = target - nums[index];
        if (seen.has(needed)) {
            return [seen.get(needed), index];
        }
        seen.set(nums[index], index);
    }
    return [];
}` },
};

const sampleTests = [
  { input: "nums = [2, 7, 11, 15], target = 9", expected: "[0, 1]", actual: "[0, 1]" },
  { input: "nums = [3, 2, 4], target = 6", expected: "[1, 2]", actual: "[1, 2]" },
];
const sampleJobDescription = "We’re hiring a senior full-stack engineer to develop and deliver scalable web applications. You should have strong experience with TypeScript, Node.js, REST API design, SQL, and system design. You’ll collaborate with product and engineering teams, review code, guide technical decisions, and help turn complex requirements into maintainable solutions.";
const skills = ["TypeScript", "Node.js", "REST APIs", "SQL", "System design"];
const dims = ["DOM", "EXT", "PAT", "FRM", "DEC", "ADP", "LED", "COL"];
const psychometricDimensions = {
  DOM: { name: "Dominance", low: "Consultative", high: "Directive", score: 62, summary: "Balances shared input with the confidence to set direction when decisions need momentum." },
  EXT: { name: "Extraversion", low: "Reflective", high: "Energetic", score: 78, summary: "Gains energy from active discussion and frequent interaction across the team." },
  PAT: { name: "Patience", low: "Urgent", high: "Methodical", score: 44, summary: "Prefers steady progress while remaining comfortable with focused bursts of urgency." },
  FRM: { name: "Formality", low: "Pragmatic", high: "Process-driven", score: 82, summary: "Values clear standards, dependable processes, and well-defined expectations." },
  DEC: { name: "Decision style", low: "Intuitive", high: "Analytical", score: 67, summary: "Uses evidence to validate decisions without losing practical judgment or momentum." },
  ADP: { name: "Adaptability", low: "Predictable scope", high: "Thrives in ambiguity", score: 55, summary: "Works comfortably with change while creating enough structure to stay grounded." },
  LED: { name: "Leadership", low: "Specialist", high: "Vision-setting", score: 73, summary: "Naturally connects day-to-day execution with direction, context, and team purpose." },
  COL: { name: "Collaboration", low: "Autonomous", high: "Co-creative", score: 88, summary: "Strongly prefers alignment, shared ownership, and frequent exchange of perspectives." },
} as const;

function SignalLogo({ light = false }: { light?: boolean }) {
  return <a href="#top" className={`logo brand-logo ${light ? "logo-light" : ""}`} aria-label="Welhire Test Labs home">
    <img className="brand-logo-image" src="/brand/welhire-test-labs-logo.png" alt="Welhire Test Labs" />
  </a>;
}
function SectionEyebrow({ children }: { children: React.ReactNode }) { return <div className="eyebrow"><span className="eyebrow-dot"/>{children}</div>; }
function Button({ children, variant = "primary", onClick, href }: { children: React.ReactNode; variant?: "primary" | "secondary" | "ghost"; onClick?: () => void; href?: string }) {
  const cls = `btn btn-${variant}`;
  return href ? <a className={cls} href={href}>{children}</a> : <button className={cls} onClick={onClick}>{children}</button>;
}

function DecryptedText({ text, active, delay = 0, replay = 0 }: { text: string; active: boolean; delay?: number; replay?: number }) {
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(text);
      return;
    }
    const glyphs = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let frame = 0;
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      interval = setInterval(() => {
        frame += 1;
        const resolvedCharacters = Math.floor(frame / 2);
        setDisplay(text.split("").map((character, index) => {
          if (character === " ") return " ";
          if (index < resolvedCharacters) return character;
          return glyphs[Math.floor(Math.random() * glyphs.length)];
        }).join(""));
        if (resolvedCharacters >= text.length) {
          if (interval) clearInterval(interval);
          setDisplay(text);
        }
      }, 38);
    }, delay);
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, [active, delay, replay, text]);

  return <span className="decrypt-text" aria-label={text}><span aria-hidden="true">{display}</span></span>;
}

function ParticleField() {
  const mount = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let renderer: any, scene: any, camera: any, points: any, frame = 0;
    let cleanup = () => {};
    try {
      const THREE = require("three");
      const el = mount.current;
      if (!el) return;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(55, el.clientWidth / Math.max(el.clientHeight, 1), .1, 100);
      camera.position.z = 9;
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
      renderer.setSize(el.clientWidth, el.clientHeight);
      el.appendChild(renderer.domElement);
      const count = 620;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const x = (Math.random() - .5) * 12, y = (Math.random() - .5) * 6.2, z = (Math.random() - .5) * 3;
        positions.set([x, y, z], i * 3);
        const c = i % 2 ? new THREE.Color("#10B981") : new THREE.Color("#6D5DFC");
        colors.set([c.r, c.g, c.b], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.PointsMaterial({ size: .035, vertexColors: true, transparent: true, opacity: .9 });
      points = new THREE.Points(geo, mat); scene.add(points);
      const animate = () => {
        frame = requestAnimationFrame(animate);
        points.rotation.y += .00055; points.rotation.x = Math.sin(Date.now() * .00015) * .04;
        renderer.render(scene, camera);
      };
      animate();
      const resize = () => { if (!el) return; camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1); camera.updateProjectionMatrix(); renderer.setSize(el.clientWidth, el.clientHeight); };
      window.addEventListener("resize", resize);
      cleanup = () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); geo.dispose(); mat.dispose(); renderer.dispose(); renderer.domElement.remove(); };
    } catch { /* graceful CSS fallback if WebGL is unavailable */ }
    return () => cleanup();
  }, []);
  return <div className="particle-field" ref={mount} aria-hidden="true"/>;
}

export default function SignalBench() {
  const [modal, setModal] = useState<ModalKind>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("Invite");
  const [activeLang, setActiveLang] = useState<SupportedLanguage>("Python");
  const [editorCode, setEditorCode] = useState<Record<SupportedLanguage, string>>(() =>
    supportedLanguages.reduce((codes, language) => {
      codes[language] = languageConfig[language].starter;
      return codes;
    }, {} as Record<SupportedLanguage, string>),
  );
  const [testRunState, setTestRunState] = useState<TestRunState>("idle");
  const [demoActive, setDemoActive] = useState(false);
  const [consoleOutput, setConsoleOutput] = useState<string[]>([]);
  const [runtimeError, setRuntimeError] = useState("");
  const [jd, setJd] = useState("");
  const [jdTyping, setJdTyping] = useState(false);
  const [extracted, setExtracted] = useState(false);
  const [roi, setRoi] = useState(0);
  const [team, setTeam] = useState(0);
  const [copied, setCopied] = useState(false);
  const [tier, setTier] = useState("Growth");
  const [reportMode, setReportMode] = useState<"coding" | "workplace">("coding");
  const [activePsychometricDimension, setActivePsychometricDimension] = useState<keyof typeof psychometricDimensions>("DOM");
  const [introFinished, setIntroFinished] = useState(false);
  const [headlineDecryptRun, setHeadlineDecryptRun] = useState(0);
  const [ctaDecryptActive, setCtaDecryptActive] = useState(false);
  const [activeMascotMessage, setActiveMascotMessage] = useState<string>();
  const roiSectionRef = useRef<HTMLElement>(null);
  const roiAnimationPlayed = useRef(false);
  const demoSectionRef = useRef<HTMLElement>(null);
  const jdTypingPlayed = useRef(false);
  const jdTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const savings = useMemo(() => Math.round(roi * team * 2.4 * 12), [roi, team]);
  const reportValues = reportMode === "coding" ? [88, 79, 84, 72, 90, 76, 82, 80, 86] : [62, 78, 44, 82, 67, 55, 73, 88];

  const moveHolographicCard = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;
    const card = event.currentTarget;
    const bounds = card.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    const rotateX = ((y - 50) / 50) * -6;
    const rotateY = ((x - 50) / 50) * 7;

    card.style.setProperty("--holo-x", `${x}%`);
    card.style.setProperty("--holo-y", `${y}%`);
    card.style.setProperty("--holo-rx", `${rotateX}deg`);
    card.style.setProperty("--holo-ry", `${rotateY}deg`);
  };

  const resetHolographicCard = (event: React.PointerEvent<HTMLElement>) => {
    const card = event.currentTarget;
    card.style.setProperty("--holo-x", "50%");
    card.style.setProperty("--holo-y", "50%");
    card.style.setProperty("--holo-rx", "0deg");
    card.style.setProperty("--holo-ry", "0deg");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const section = roiSectionRef.current;
    if (!section) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || roiAnimationPlayed.current) return;
      roiAnimationPlayed.current = true;
      observer.disconnect();
      if (reduceMotion) {
        setRoi(150);
        setTeam(5);
        return;
      }
      const startedAt = performance.now();
      const duration = 1700;
      const animate = (now: number) => {
        const progress = Math.min((now - startedAt) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setRoi(Math.round(150 * eased));
        setTeam(Math.round(5 * eased));
        if (progress < 1) requestAnimationFrame(animate);
      };
      requestAnimationFrame(animate);
    }, { threshold: .35 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const section = demoSectionRef.current;
    if (!section) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || jdTypingPlayed.current) return;
      jdTypingPlayed.current = true;
      observer.disconnect();
      if (reduceMotion) {
        setJd(sampleJobDescription);
        return;
      }
      setJdTyping(true);
      let characterIndex = 0;
      const typeNextCharacter = () => {
        characterIndex += 1;
        setJd(sampleJobDescription.slice(0, characterIndex));
        if (characterIndex >= sampleJobDescription.length) {
          setJdTyping(false);
          jdTypingTimer.current = null;
          return;
        }
        const character = sampleJobDescription[characterIndex - 1];
        const delay = character === "," || character === "." ? 145 : character === " " ? 24 : 38;
        jdTypingTimer.current = setTimeout(typeNextCharacter, delay);
      };
      jdTypingTimer.current = setTimeout(typeNextCharacter, 280);
    }, { threshold: .35 });
    observer.observe(section);
    return () => {
      observer.disconnect();
      if (jdTypingTimer.current) clearTimeout(jdTypingTimer.current);
    };
  }, []);

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-mascot-message]"));
    const selectActiveSection = () => {
      const viewportTarget = window.innerHeight * .48;
      const candidates = sections
        .map(section => ({ section, bounds: section.getBoundingClientRect() }))
        .filter(({ bounds }) => bounds.bottom > window.innerHeight * .28 && bounds.top < window.innerHeight * .68)
        .sort((a, b) => Math.abs((a.bounds.top + a.bounds.bottom) / 2 - viewportTarget) - Math.abs((b.bounds.top + b.bounds.bottom) / 2 - viewportTarget));
      setActiveMascotMessage(candidates[0]?.section.dataset.mascotMessage);
    };
    const observer = new IntersectionObserver(selectActiveSection, { rootMargin: "-28% 0px -32% 0px", threshold: [0, .1, .5] });
    sections.forEach(section => observer.observe(section));
    selectActiveSection();
    return () => observer.disconnect();
  }, []);

  const openDemo = () => setModal("demo");
  const closeModal = () => setModal(null);
  const runSampleTests = () => {
    if (!demoActive) return;
    if (testRunState === "running") return;
    setTestRunState("running");
    setConsoleOutput([]);
    setRuntimeError("");

    if (activeLang !== "JavaScript") {
      window.setTimeout(() => setTestRunState("complete"), 850);
      return;
    }

    const workerSource = `
      self.fetch = () => Promise.reject(new Error("Network access is disabled in this demo"));
      self.importScripts = () => { throw new Error("External scripts are disabled in this demo"); };
      const format = (value) => {
        if (typeof value === "string") return value;
        try { return JSON.stringify(value); } catch { return String(value); }
      };
      console.log = (...values) => self.postMessage({ type: "log", value: values.map(format).join(" ") });
      console.warn = (...values) => self.postMessage({ type: "log", value: values.map(format).join(" ") });
      console.error = (...values) => self.postMessage({ type: "log", value: values.map(format).join(" ") });
      self.onmessage = (event) => {
        try {
          new Function(event.data)();
          self.postMessage({ type: "done" });
        } catch (error) {
          self.postMessage({ type: "error", value: error instanceof Error ? error.message : String(error) });
        }
      };
    `;
    const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
    const worker = new Worker(workerUrl);
    const timeout = window.setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      setRuntimeError("Execution stopped after 2 seconds.");
      setTestRunState("complete");
    }, 2000);

    worker.onmessage = event => {
      if (event.data.type === "log") {
        setConsoleOutput(output => [...output, event.data.value]);
        return;
      }
      window.clearTimeout(timeout);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      if (event.data.type === "error") setRuntimeError(event.data.value);
      setTestRunState("complete");
    };
    worker.postMessage(editorCode.JavaScript);
  };
  const resetDemo = () => {
    setEditorCode(current => ({ ...current, [activeLang]: languageConfig[activeLang].starter }));
    setTestRunState("idle");
    setConsoleOutput([]);
    setRuntimeError("");
  };
  const exitDemo = () => {
    setEditorCode(supportedLanguages.reduce((codes, language) => {
      codes[language] = languageConfig[language].starter;
      return codes;
    }, {} as Record<SupportedLanguage, string>));
    setTestRunState("idle");
    setConsoleOutput([]);
    setRuntimeError("");
    setDemoActive(false);
  };

  return <><SignalBenchIntro onComplete={()=>setIntroFinished(true)}/><WelhireMascot thinking={demoActive && activeMascotMessage === "Let real skills do the talking."} message={introFinished ? activeMascotMessage : undefined} messageMode={activeMascotMessage?.startsWith("Hi There,") ? "wave" : "pointing"}/><main id="top">
    <nav className="nav-wrap">
      <div className="nav-inner"><SignalLogo/>
        <div className="nav-links">
          <a href="#integrations">ATS integrations</a><a href="#signal">Reports</a><a href="#security">Security</a><a href="#pricing">Plans</a>
        </div>
        <div className="nav-actions"><button className="nav-sandbox" onClick={() => setModal("sandbox")}>Live sandbox <span className="pulse"/></button><a className="nav-login" href="http://localhost:3001/login"><LogIn size={15}/> Log in</a><Button onClick={openDemo}>Book ATS demo <ArrowUpRight size={15}/></Button></div>
        <button className="mobile-toggle" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">{mobileOpen ? <X/> : <Menu/>}</button>
      </div>
      <AnimatePresence>{mobileOpen && <motion.div className="mobile-menu" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}}><a onClick={()=>setMobileOpen(false)} href="#platform">Platform</a><a onClick={()=>setMobileOpen(false)} href="#integrations">ATS integrations</a><a onClick={()=>setMobileOpen(false)} href="#signal">Reports</a><a onClick={()=>setMobileOpen(false)} href="#security">Security</a><a className="mobile-login" href="http://localhost:3001/login"><LogIn size={15}/> Log in</a><Button onClick={openDemo}>Book ATS demo <ArrowRight size={16}/></Button></motion.div>}</AnimatePresence>
    </nav>

    <section className="hero dark-section" data-mascot-message={'Hi There,\ngreat things start here'}>
      <ParticleField/><div className="hero-grid"/>
      <div className="container hero-content">
        <div className="hero-copy"><SectionEyebrow>ASSESSMENT INTELLIGENCE INFRASTRUCTURE</SectionEyebrow>
          <h1 className="hero-brand-title" onMouseEnter={()=>introFinished&&setHeadlineDecryptRun(run=>run+1)}><DecryptedText text="Hire with" active={introFinished} replay={headlineDecryptRun}/>{" "}<span className="hero-text-highlight"><span className="hero-highlight-word"><DecryptedText text="Welhire" active={introFinished} delay={180} replay={headlineDecryptRun}/></span>{" "}<span className="hero-highlight-word"><DecryptedText text="Test Labs." active={introFinished} delay={320} replay={headlineDecryptRun}/></span></span><br/><span><DecryptedText text="Not noise." active={introFinished} delay={520} replay={headlineDecryptRun}/></span></h1>
          <p className="hero-sub">Technical capability and workplace preferences—measured independently, delivered in one developer-first assessment engine.</p>
          <div className="hero-buttons"><Button onClick={()=>setModal("api")}>Explore the ATS API <ArrowRight size={17}/></Button></div>
          <div className="hero-trust"><span><Check size={14}/> API-first by design</span><span><Check size={14}/> Human-reviewed outcomes</span><span><Check size={14}/> No single “fit” score</span></div>
        </div>
        <div className="hero-visual">
          <div className="signal-orbit orbit-a"/><div className="signal-orbit orbit-b"/>
          <div className="signal-center"><div className="center-lab-icon" aria-hidden="true"><FlaskConical /></div><span>WELHIRE TEST LAB</span><small>Two independent evidence streams</small></div>
          <div className="float-panel coding-float"><div className="float-head"><span className="green-dot"/> CODING SIGNAL <span className="mono">01</span></div><div className="mini-bars">{[65,88,56,76,92,67,80,58,72].map((h,i)=><i key={i} style={{height:`${h}%`}}/>)}</div><div className="float-foot"><b>9 dimensions</b><span>Objective evaluation</span></div></div>
          <div className="float-panel behavior-float"><div className="float-head"><span className="violet-dot"/> WORKPLACE SIGNAL <span className="mono">02</span></div><div className="behavior-dots">{[1,2,3,4,5,6,7,8].map((n)=><i key={n} style={{transform:`translateY(${n%3*5}px)`}}/>)}</div><div className="float-foot"><b>WBPI-40</b><span>8 non-clinical dimensions</span></div></div>
          <div className="hero-caption"><span className="caption-line"/> Evidence stays distinct. Insight comes together.</div>
        </div>
      </div>
      <div className="hero-bottom container"><span>BUILT FOR MODERN HIRING TEAMS & ATS / HRIS PLATFORMS</span><div className="hero-bottom-tags"><span><Code2/> Developer-first</span><span><Workflow/> API-native</span><span><ShieldCheck/> Privacy-minded</span></div></div>
    </section>

    {/* <section className="intro-strip"><div className="container intro-inner"><div><span className="intro-number">01 / THE PROBLEM</span><h2>Most assessments create more noise.<br/><em>SignalBench makes evidence usable.</em></h2></div><p>From job description to candidate report, keep the process structured, explainable, and ready to flow into the systems your team already uses.</p></div></section>

    <section className="section" id="platform"><div className="container">
      <div className="section-head"><SectionEyebrow>THE PLATFORM</SectionEyebrow><h2>One assessment engine.<br/><span>Two independent signals.</span></h2><p>Purpose-built technical assessment and workplace preference inventory, orchestrated through a unified candidate journey.</p></div>
      <div className="dual-cards"><article className="product-card coding-card"><div className="product-top"><div className="product-icon green-icon"><Code2/></div><span className="tag tag-green">OBJECTIVE / TECHNICAL</span></div><h3>Coding Signal</h3><p>Measure what candidates can build—not what they can memorize. Run real code in a controlled sandbox with transparent sample tests and protected hidden evaluation.</p><div className="dimension-list">{["Programming fundamentals","Problem-solving & DSA","Language proficiency","Code quality","Complexity & edge cases","Test coverage & reasoning"].map(x=><span key={x}><Check size={14}/>{x}</span>)}</div><div className="card-foot"><span>5 languages supported</span><span className="mono">TS · PY · JAVA · GO · C++</span></div></article>
      <article className="product-card behavior-card"><div className="product-top"><div className="product-icon violet-icon"><Brain/></div><span className="tag tag-violet">WORKPLACE / PREFERENCES</span></div><h3>Behavioural Signal</h3><p>WBPI-40 is an original, non-clinical workplace preferences inventory. A calm experience that describes tendencies without pretending to predict a person.</p><div className="dimension-list">{["Dominance (DOM)","Extroversion (EXT)","Patience (PAT)","Formality (FRM)","Decision style (DEC)","Adaptability (ADP)","Leadership (LED)","Collaboration (COL)"].map(x=><span key={x}><Check size={14}/>{x}</span>)}</div><div className="card-foot"><span>40 workplace items</span><span className="mono">5 ITEMS / DIMENSION</span></div></article></div>
      <div className="ethics-note"><ShieldCheck size={18}/><p><b>Separate evidence, better decisions.</b> Coding and workplace preference results remain separate. Welhire Test Suite does not combine personality and coding into one automated hiring-fit score.</p></div>
    </div></section> */}

    <section className="workflow-section dark-section" id="workflow" data-mascot-message="Four steps. Crystal-clear decisions."><div className="container"><div className="section-head light-head"><SectionEyebrow>FROM JD TO DECISION SUPPORT</SectionEyebrow><h2>Four steps. <span>One clear signal path.</span></h2><p>Build assessments with recruiter oversight, validate them before candidates start, then deliver structured evidence to your hiring workflow.</p></div>
      <div className="workflow-grid">{[
        {n:"01",icon:<FileText/>,title:"Job description intelligence",text:"Upload or paste a JD. AI extracts structured Must-Have and Nice-to-Have skills for a human to review."},
        {n:"02",icon:<Sparkles/>,title:"Assessment generation",text:"Generate coding questions, starter code and test cases. Validate reference solutions in a sandbox before publishing."},
        {n:"03",icon:<Terminal/>,title:"Candidate runtime",text:"A distraction-free Monaco IDE, public sample tests, server-side hidden tests, calm WBPI-40 and reliable autosave."},
        {n:"04",icon:<Activity/>,title:"Dual-lens report & delivery",text:"Independent coding and workplace reports, skill evaluations, proctoring summary and ATS-ready webhook delivery."}
      ].map((s,i)=><motion.div key={s.n} className="workflow-step-shell" initial={{opacity:0,y:24}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.2}} transition={{delay:i*.1}}><article className="workflow-step holo-card" onPointerMove={moveHolographicCard} onPointerLeave={resetHolographicCard}><div className="holo-card-content"><div className="step-top"><span>{s.n}</span>{s.icon}</div><h3>{s.title}</h3><p>{s.text}</p><div className="step-line"><i style={{width:`${(i+1)*25}%`}}/></div></div></article></motion.div>)}</div>
    </div></section>

    <section ref={demoSectionRef} className="section demo-section" data-mascot-message="Turn job briefs into assessments."><div className="container demo-layout"><div className="demo-copy"><SectionEyebrow>TRY THE CONCEPT</SectionEyebrow><h2>From job brief<br/>to <span>assessment-ready.</span></h2><p>Explore an illustrative skill extraction workflow. The preview is local and simulated—no job description is uploaded to a backend.</p><div className="demo-points"><span><Check/> Edit extracted skills</span><span><Check/> Separate must-haves from nice-to-haves</span><span><Check/> See a generated assessment outline</span></div><Button onClick={()=>setModal("sandbox")}>Launch interactive sandbox <ArrowRight size={17}/></Button></div>
      <div className="pipeline-demo"><div className="demo-window-head"><div className="window-dots"><i/><i/><i/></div><span>JD intelligence / Preview</span><span className="demo-label">SIMULATED</span></div><div className="demo-window-body"><label>JOB DESCRIPTION</label><textarea className={jdTyping?"is-typing":""} value={jd} onChange={e=>{if(jdTypingTimer.current)clearTimeout(jdTypingTimer.current);setJdTyping(false);setJd(e.target.value);setExtracted(false)}} aria-label="Job description text"/><button className="extract-btn" onClick={()=>setExtracted(true)}><Sparkles size={15}/> Extract skills <ArrowRight size={15}/></button>{extracted && <motion.div className="extracted" initial={{opacity:0,height:0}} animate={{opacity:1,height:"auto"}}><div className="extract-head"><span><CircleCheck size={15}/> Skills extracted</span><span className="mono">5 signals</span></div><div className="skill-tags">{skills.map(s=><span key={s}>{s}<button aria-label={`Remove ${s}`} onClick={()=>{}}>×</button></span>)}</div><div className="generated-card"><div><b>Assessment blueprint</b><small>2 coding problems · 45 min · TS</small></div><span className="ready-pill">READY TO REVIEW</span></div></motion.div>}</div></div>
    </div></section>

    <section className="code-section dark-section" data-mascot-message="Let real skills do the talking."><div className="container code-layout"><div className="code-copy"><SectionEyebrow>REAL CODE. REAL EVIDENCE.</SectionEyebrow><h2>Assess the work.<br/><span>Not the guesswork.</span></h2><p>Candidates work in a familiar editor. Public sample tests help them understand the problem; hidden stress and edge cases are evaluated server-side and never exposed.</p><div className="code-benefits"><div><Check/> <span><b>Sample tests</b><small>Input / expected / actual diffs</small></span></div><div><LockKeyhole/> <span><b>Hidden evaluation</b><small>Private test inputs and stderr</small></span></div><div><Server/> <span><b>Isolated sandbox</b><small>Ephemeral, network-disabled execution</small></span></div></div></div>
      <div className={`ide-window ${demoActive?"demo-active":"demo-locked"}`}><div className="ide-top"><div className="ide-tabs language-tabs" role="tablist" aria-label="Programming language">{supportedLanguages.map(language=><button type="button" role="tab" aria-selected={activeLang===language} className={`ide-tab ${activeLang===language?"active":""}`} onClick={()=>{setActiveLang(language);setTestRunState("idle")}} key={language}>{activeLang===language&&<Code2 size={13}/>} {language}</button>)}</div><div className="ide-top-actions"><span className="ide-status"><i/> {demoActive?"Interactive demo":"Preview mode"}</span><button type="button" className={`editor-demo-toggle ${demoActive?"active":""}`} onClick={demoActive?exitDemo:()=>setDemoActive(true)}>{demoActive?<><X size={12}/> Exit</>:<><Play size={12}/> Try demo</>}</button></div></div><div className="ide-problem"><span>PROBLEM 01</span><b>Two Sum</b><small>Return the indices of two values that add up to target.</small></div><MonacoEditor key={activeLang} path={`welhire-${activeLang.toLowerCase()}.${languageConfig[activeLang].extension}`} height="300px" language={languageConfig[activeLang].monaco} value={editorCode[activeLang]} onChange={value=>{setEditorCode(current=>({...current,[activeLang]:value ?? ""}));setTestRunState("idle")}} theme="vs-dark" options={{readOnly:!demoActive,domReadOnly:!demoActive,minimap:{enabled:false},fontSize:13,lineHeight:21,scrollBeyondLastLine:false,automaticLayout:true,padding:{top:14,bottom:14},lineNumbers:"on",tabSize:4,insertSpaces:true,formatOnPaste:true,formatOnType:true,wordWrap:"off"}}/>
        <div className="ide-bottom"><div className="ide-run-actions"><button onClick={runSampleTests} disabled={!demoActive||testRunState==="running"}><Play size={13}/> {testRunState==="running"?"Running code…":"Run code"}</button>{demoActive&&<button onClick={resetDemo}>Reset code</button>}</div><button className="submit-code" onClick={runSampleTests} disabled={!demoActive}>Submit code <ArrowRight size={13}/></button></div><AnimatePresence>{testRunState!=="idle" && <motion.div className={`test-results ${testRunState}`} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:4}}>{testRunState==="running"?<div className="test-running"><span className="run-spinner"/><div><b>Executing code</b><small>{activeLang==="JavaScript"?"Running JavaScript in an isolated worker…":`Compiling ${activeLang} in the sandbox preview…`}</small></div></div>:activeLang==="JavaScript"?<><div className="test-summary"><span className={runtimeError?"runtime-failed":""}>{runtimeError?<X size={15}/>:<CircleCheck size={15}/>} {runtimeError?"Execution failed":"Execution complete"}</span><small>Browser worker · network disabled</small></div><div className={`console-panel ${runtimeError?"has-error":""}`}><div className="console-head"><Terminal size={13}/> Console output</div>{consoleOutput.length?consoleOutput.map((line,index)=><code key={`${line}-${index}`}><span>›</span>{line}</code>):!runtimeError&&<code className="console-empty">No console output</code>}{runtimeError&&<code className="console-error">{runtimeError}</code>}</div><small className="hidden-test-note"><ShieldCheck size={12}/> JavaScript runs locally in an isolated Web Worker with a 2-second limit.</small></>:<><div className="test-summary"><span><CircleCheck size={15}/> 2 / 2 simulated sample tests passed</span><small>Illustrative preview · backend compiler not connected</small></div><div className="sample-test-list">{sampleTests.map((test,index)=><div className="sample-test" key={test.input}><div className="sample-test-head"><span><Check size={12}/> Test {index+1}</span><b>Passed</b></div><code><span>Input</span>{test.input}</code><code><span>Expected</span>{test.expected}</code><code><span>Actual</span>{test.actual}</code></div>)}</div><small className="hidden-test-note"><LockKeyhole size={12}/> C, Java, and Python require a backend execution sandbox for real output.</small></>}</motion.div>}</AnimatePresence>
      </div>
    </div></section>

    <section className="section psychometric-section" id="psychometric" data-mascot-message="Understand how people work."><div className="container"><div className="psychometric-layout"><div className="psychometric-copy"><SectionEyebrow>WORKPLACE PREFERENCES / WBPI-40</SectionEyebrow><h2>Understand how people prefer to work.<br/><span>Without reducing them to a label.</span></h2><p>Forty carefully structured workplace scenarios reveal eight non-clinical preference dimensions. Results support better interviews and team conversations—not automated rejection.</p><div className="psychometric-principles"><span><Brain/> 40 workplace-focused items</span><span><Gauge/> Calm, untimed experience</span><span><ShieldCheck/> Consistency and response-quality signals</span></div><div className="psychometric-disclaimer"><ShieldCheck size={18}/><p><b>Non-diagnostic by design.</b> WBPI-40 describes workplace preferences and tendencies. It does not diagnose personality, mental health, capability, or future job performance.</p></div></div><div className="psychometric-explorer"><div className="psychometric-head"><div><span>SAMPLE WORKPLACE PROFILE</span><b>Eight independent dimensions</b></div><span className="consistency-chip"><Check size={12}/> Consistency 94%</span></div><div className="dimension-tabs" role="tablist" aria-label="Workplace preference dimensions">{dims.map(dimension=><button role="tab" aria-selected={activePsychometricDimension===dimension} className={activePsychometricDimension===dimension?"active":""} onClick={()=>setActivePsychometricDimension(dimension as keyof typeof psychometricDimensions)} key={dimension}>{dimension}</button>)}</div><AnimatePresence mode="wait"><motion.div className="dimension-detail" key={activePsychometricDimension} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-5}} transition={{duration:.2}}><div className="dimension-title"><div><span>{activePsychometricDimension}</span><h3>{psychometricDimensions[activePsychometricDimension].name}</h3></div><strong className="mono">{psychometricDimensions[activePsychometricDimension].score}</strong></div><div className="spectrum-labels"><span>{psychometricDimensions[activePsychometricDimension].low}</span><span>Balanced</span><span>{psychometricDimensions[activePsychometricDimension].high}</span></div><div className="spectrum-track"><i/><motion.em initial={{left:"50%"}} animate={{left:`${psychometricDimensions[activePsychometricDimension].score}%`}} transition={{type:"spring",stiffness:180,damping:22}}/></div><p>{psychometricDimensions[activePsychometricDimension].summary}</p><div className="interview-prompt"><BookOpen size={15}/><div><b>Interview validation area</b><span>Ask for a recent example, then explore how the preference changes across different team contexts.</span></div></div></motion.div></AnimatePresence></div></div></div></section>

    <section className="section report-section" id="signal" data-mascot-message="Evidence made easy to understand."><div className="container"><div className="section-head"><SectionEyebrow>THE REPORT EXPERIENCE</SectionEyebrow><h2>Evidence that stays distinct.<br/><span>Insight that stays useful.</span></h2><p>Explore illustrative report views. No combined personality-and-coding fit score, no clinical labels, and no automatic rejection.</p></div>
      <div className="report-explorer"><div className="report-side"><div className="report-brand"><SignalLogo/><span className="report-demo-label">SAMPLE REPORT</span></div><div className="candidate-row"><div className="candidate-avatar">JD</div><div><b>Jordan Davis</b><small>Senior Full-stack Engineer</small></div><span className="complete-chip"><Check size={12}/> Complete</span></div><div className="report-tabs"><button className={reportMode==="coding"?"active":""} onClick={()=>setReportMode("coding")}><Code2/> Coding evaluation</button><button className={reportMode==="workplace"?"active":""} onClick={()=>setReportMode("workplace")}><Brain/> Workplace profile</button></div><div className="report-disclaimer"><ShieldCheck size={15}/> <span>Independent assessment views<br/>Illustrative data only</span></div></div>
        <div className="report-main"><div className="report-main-head"><div><span className="report-kicker">{reportMode==="coding"?"TECHNICAL CAPABILITY":"WORKPLACE PREFERENCES"}</span><h3>{reportMode==="coding"?"Coding evaluation":"WBPI-40 profile"}</h3></div><span className="report-view-chip">{reportMode==="coding"?"9 dimensions":"8 dimensions"} <ChevronDown size={14}/></span></div>
          <div className="radar-area"><svg viewBox="0 0 340 260" role="img" aria-label="Illustrative radar profile chart"><g transform="translate(170 130)">{[1,.75,.5,.25].map((scale,i)=><polygon key={i} points={reportMode==="coding"?[0,-100,86.6,-50,86.6,50,0,100,-86.6,50,-86.6,-50].reduce((acc,v,j,a)=>j%2===0?acc+`${v*scale},${a[j+1]*scale} `:acc,""): "0,-100 70,-70 100,0 70,70 0,100 -70,70 -100,0 -70,-70"} fill="none" stroke="#E2E8F0" strokeWidth="1"/>)}</g><g transform="translate(170 130)"><polygon points={reportMode==="coding"?"0,-88 68,-39 74,43 0,68 -72,42 -55,-34 0,-88":"0,-62 76,-48 62,0 70,70 0,44 -45,52 -88,0 -44,-38"} fill={reportMode==="coding"?"rgba(16,185,129,.17)":"rgba(109,93,252,.15)"} stroke={reportMode==="coding"?"#10B981":"#6D5DFC"} strokeWidth="2.5"/>{[[-0,-88],[68,-39],[74,43],[0,68],[-72,42],[-55,-34]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill={reportMode==="coding"?"#10B981":"#6D5DFC"}/>)}</g><text x="170" y="18" textAnchor="middle">Problem solving</text><text x="315" y="80" textAnchor="end">Code quality</text><text x="305" y="207" textAnchor="end">Edge cases</text><text x="170" y="255" textAnchor="middle">Complexity</text><text x="22" y="207">Coverage</text><text x="24" y="80">Reasoning</text></svg></div><div className="report-metrics">{(reportMode==="coding"?["Problem solving","Code quality","Edge cases","Complexity"]:["Dominance","Extroversion","Patience","Collaboration"]).map((label,i)=><div key={label}><span>{label}</span><b className="mono">{reportMode==="coding"?reportValues[i]:reportValues[i+1]}</b><i><em style={{width:`${reportMode==="coding"?reportValues[i]:reportValues[i+1]}%`,background:reportMode==="coding"?"#10B981":"#6D5DFC"}}/></i></div>)}</div><div className="report-footnote">{reportMode==="coding"?"Technical scores reflect evaluated coding evidence.":"Workplace scores describe non-clinical preference tendencies, not diagnoses."}</div>
        </div>
      </div>
    </div></section>

    <section className="integration-section" id="integrations" data-mascot-message="Connect everything. Keep hiring."><div className="container integration-layout"><div className="integration-copy"><SectionEyebrow>API-FIRST BY DESIGN</SectionEyebrow><h2>Your ATS stays in control.<br/><span>.</span></h2><p>Embed assessments into your candidate lifecycle with headless invites, scoped API keys, signed webhooks, and delivery designed for resilient integrations.</p><div className="integration-points"><span><Check/> White-label candidate invite flow</span><span><Check/> Candidate lifecycle API</span><span><Check/> HMAC-SHA256 webhook signatures</span><span><Check/> Idempotency, retries and replay protection</span></div><Button onClick={()=>setModal("api")}>Explore API integration <ArrowRight size={16}/></Button></div>
      <div className="api-panel"><div className="api-panel-head"><div><span className="api-live-dot"/> INTEGRATION FLOW</div><span className="mono">REST + WEBHOOKS</span></div><div className="api-steps"><div className="api-node ats"><div className="api-node-icon"><Layers/></div><div><b>Your ATS / HRIS</b><small>Candidate & job context</small></div></div><div className="api-connector"><span>POST /assessments/invites</span><i/></div><div className="api-node signal-node"><div className="api-node-icon"><span className="signal-mark" aria-hidden="true"><i/><i/><i/></span></div><div><b>Welhire Test Suite Engine</b><small>Assessment lifecycle</small></div></div><div className="api-connector return"><span>Signed webhook · report.ready</span><i/></div><div className="api-node ats"><div className="api-node-icon"><Webhook/></div><div><b>Your workflow</b><small>Report URL + status event</small></div></div></div><div className="api-footer"><ShieldCheck size={14}/> HMAC · Replay window · Idempotency key</div></div>
    </div></section>

    <section className="section security-section" id="security"><div className="container"><div className="section-head"><SectionEyebrow>SECURITY & RESPONSIBLE DESIGN</SectionEyebrow><h2>Trust is built into<br/><span>the architecture.</span></h2><p>Security boundaries and ethical principles are part of the product design—not a marketing afterthought.</p></div><div className="security-grid">{[
      {icon:<LockKeyhole/>,title:"Tenant isolation",text:"Verified organisation claims, request-scoped context, and database-layer tenant filtering."},
      {icon:<Server/>,title:"Sandbox boundaries",text:"Ephemeral execution, network disabled, read-only root, resource limits, and hard timeouts."},
      {icon:<ShieldCheck/>,title:"Candidate privacy",text:"Hidden tests stay server-side. Consent is scoped; proctoring telemetry is best-effort and non-blocking."},
      {icon:<Brain/>,title:"Non-diagnostic by design",text:"WBPI-40 describes workplace preferences. It is not clinical, and should not be used for automatic rejection."}
    ].map((s,i)=><article key={s.title} className="security-holo-card" onPointerMove={moveHolographicCard} onPointerLeave={resetHolographicCard}><div className="holo-card-content"><div className="security-icon">{s.icon}</div><span className="security-index">SECURITY PRINCIPLE / 0{i+1}</span><h3>{s.title}</h3><p>{s.text}</p></div></article>)}</div><div className="security-bottom"><span><ShieldCheck/> Zero-trust server truth</span><span><LockKeyhole/> Privacy-aware assessment</span><span><Gauge/> Performance-conscious candidate UX</span></div></div></section>

    <section ref={roiSectionRef} className="roi-section dark-section" data-mascot-message="Save time. Hire with confidence."><div className="container roi-layout"><div><SectionEyebrow>ILLUSTRATIVE ROI ESTIMATOR</SectionEyebrow><h2>Give your team time<br/>back to <span>make better calls.</span></h2><p>Adjust the inputs to explore a sample efficiency model. This is an illustrative estimate, not a guarantee of savings or hiring outcomes.</p><div className="roi-controls"><label>Assessments per month <b className="mono">{roi}</b></label><input type="range" min="25" max="500" step="25" value={roi} onChange={e=>setRoi(Number(e.target.value))}/><label>Recruiters using Welhire Test Suite <b className="mono">{team}</b></label><input type="range" min="1" max="20" value={team} onChange={e=>setTeam(Number(e.target.value))}/></div></div><div className="roi-result"><span className="roi-overline">MODELLED ANNUAL TIME VALUE</span><strong>${savings.toLocaleString("en-US")}</strong><span className="roi-caption">Illustrative equivalent at a notional efficiency value</span><div className="roi-divider"/><div className="roi-breakdown"><span>Assessment volume <b>{(roi*12).toLocaleString()}</b></span><span>Team size <b>{team}</b></span><span>Model basis <b>2.4 hrs / assessment</b></span></div><span className="roi-disclaimer">Change assumptions to model your workflow. Actual value depends on your process.</span></div></div></section>

    <section className="section pricing-section" id="pricing" data-mascot-message="Choose what fits your workflow."><div className="container"><div className="pricing-heading"><div><SectionEyebrow>WAYS TO WORK WITH SIGNALBENCH</SectionEyebrow><h2>Built for your hiring workflow.</h2><p>Choose a starting point. Commercial terms are tailored to usage and integration needs.</p></div><span className="pricing-note">No fabricated public price list</span></div><div className="pricing-grid">{[
      {name:"Growth",desc:"For hiring teams bringing structured assessments into their process.",features:["Coding & WBPI-40 assessments","Recruiter-led JD intelligence","Candidate report explorer","Standard lifecycle workflow"],cta:"Discuss Growth"},
      {name:"Enterprise",desc:"For organisations scaling assessment programs across teams.",features:["Configurable assessment campaigns","Tenant-level controls","Structured reporting & analytics","Enterprise workflow discussion"],cta:"Talk to Enterprise",popular:true},
      {name:"ATS / HRIS Partner",desc:"For platforms embedding assessments as a native workflow.",features:["Headless / white-label invites","Lifecycle API & scoped keys","Signed webhook event delivery","Integration architecture review"],cta:"Explore partnership"}
    ].map(p=><article key={p.name} className={`price-card ${p.popular?"price-popular":""}`}><div className="price-name">{p.name}{p.popular&&<span>RECOMMENDED START</span>}</div><p>{p.desc}</p><div className="price-divider"/><ul>{p.features.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul><button onClick={()=>{setTier(p.name);setModal("demo")}}>{p.cta}<ArrowRight size={15}/></button></article>)}</div></div></section>

    <motion.section className="cta-section" data-mascot-message="Ready to hire smarter?" onViewportEnter={()=>setCtaDecryptActive(true)} viewport={{once:true,amount:.4}}><div className="cta-glow"/><div className="container cta-inner"><SectionEyebrow>MAKE THE NEXT HIRE MORE INFORMED</SectionEyebrow><h2><DecryptedText text="Bring better evidence" active={ctaDecryptActive}/><br/><span><DecryptedText text="into your hiring flow." active={ctaDecryptActive} delay={220}/></span></h2><p>Explore the assessment engine, or talk through an ATS / HRIS integration with our team.</p><div><Button onClick={openDemo}>Book an ATS demo <ArrowRight size={17}/></Button><Button variant="secondary" onClick={()=>setModal("sandbox")}>Launch sandbox <Play size={15}/></Button></div></div></motion.section>

    <footer className="footer"><div className="container"><div className="footer-main"><div><SignalLogo/><p>Developer-first assessment infrastructure.<br/>Smarter hiring, made simple.</p></div><div className="footer-links"><div><b>Platform</b><a href="#platform">Coding Signal</a><a href="#platform">WBPI-40</a><a href="#signal">Reports</a></div><div><b>Integrations</b><a href="#integrations">ATS / HRIS API</a><a href="#integrations">Webhooks</a><a href="#security">Security</a></div><div><b>Explore</b><a href="#workflow">How it works</a><a href="#pricing">Plans</a><button onClick={openDemo}>Contact</button></div></div></div><div className="footer-bottom"><span>© 2026 Welhire Test Suite · Product preview</span><span>Technical evidence and workplace preferences remain separate.</span></div></div></footer>

    <AnimatePresence>{modal && <motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={closeModal}><motion.div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" initial={{opacity:0,y:18,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:12}} onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={closeModal} aria-label="Close"><X/></button><div className="modal-mark"><span className="signal-mark"><i/><i/><i/></span></div><SectionEyebrow>{modal==="sandbox"?"INTERACTIVE PRODUCT PREVIEW":modal==="api"?"ATS / HRIS INTEGRATION":"LET’S TALK SIGNALBENCH"}</SectionEyebrow><h2 id="modal-title">{modal==="sandbox"?"Explore the assessment engine.":modal==="api"?"Bring SignalBench into your workflow.":"See SignalBench in your hiring flow."}</h2><p>{modal==="sandbox"?"Try the JD extraction, coding preview and sample report on this page. These interactions use illustrative local data.":modal==="api"?"Discuss headless invites, lifecycle endpoints, signed webhooks and the integration pattern that fits your ATS or HRIS.":"Request a product walkthrough tailored to your assessment workflow."}</p>{modal==="api"&&<div className="modal-api-list"><span><Check/> Invite lifecycle API</span><span><Check/> HMAC webhook events</span><span><Check/> Tenant isolation & scoped keys</span></div>}{modal==="demo"&&<div className="modal-form"><label>Work email<input type="email" placeholder="you@company.com"/></label><label>What are you exploring?<select value={tier} onChange={e=>setTier(e.target.value)}><option>Growth</option><option>Enterprise</option><option>ATS / HRIS Partner</option></select></label><button onClick={()=>{setModal(null);document.getElementById("integrations")?.scrollIntoView({behavior:"smooth"})}}>Continue to integration overview <ArrowRight size={15}/></button><small>Demo form is a frontend preview; no data is sent or stored.</small></div>}{modal==="sandbox"&&<div className="modal-actions"><Button onClick={()=>{setModal(null);document.querySelector(".pipeline-demo")?.scrollIntoView({behavior:"smooth",block:"center"})}}>Try JD pipeline <ArrowRight size={15}/></Button><Button variant="secondary" onClick={()=>{setModal(null);document.querySelector(".ide-window")?.scrollIntoView({behavior:"smooth",block:"center"})}}>View coding IDE <Code2 size={15}/></Button></div>}{modal==="api"&&<div className="modal-actions"><Button onClick={()=>{setModal(null);document.getElementById("integrations")?.scrollIntoView({behavior:"smooth"})}}>View integration flow <ArrowRight size={15}/></Button><Button variant="secondary" onClick={()=>{setCopied(true);navigator.clipboard?.writeText("POST /v1/assessments/invites");setTimeout(()=>setCopied(false),1600)}}><Copy size={14}/>{copied?"Copied endpoint":"Copy sample endpoint"}</Button></div>}</motion.div></motion.div>}</AnimatePresence>
  </main></>;
}
