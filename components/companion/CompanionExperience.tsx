"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Volume2,
  VolumeX,
  Captions,
  BatteryLow,
  Compass,
  TerminalSquare,
  Bell,
  Minus,
  ChevronUp,
  Maximize2,
  Minimize2,
  X,
  MessageSquare,
} from "lucide-react";
import {
  scripts,
  tours,
  accentForProjectSlug,
  type CompanionScript,
  type CompanionTourId,
  type ConsoleCommand,
} from "@/content/companion";
import { useCompanionSpeech } from "@/lib/companion/useCompanionSpeech";
import { useCompanionPreferences } from "@/lib/companion/useCompanionPreferences";
import { useWebGLSupport } from "@/lib/companion/useWebGLSupport";
import { useActiveSection } from "@/lib/companion/useActiveSection";
import { useCompanionSound } from "@/lib/companion/useCompanionSound";
import { dispatchObservatoryHighlight } from "@/lib/companion/observatoryHighlight";
import {
  flinch,
  lookAtElement,
  playGesture,
  setAttention,
} from "@/lib/companion/robotSignals";
import { useVoiceInput } from "@/lib/companion/useVoiceInput";
import {
  ensureMemory,
  forgetMemory,
  recordAudience,
  returningGreeting,
} from "@/lib/companion/visitorMemory";
import type { Rc01Action } from "@/lib/rc01/actions";
import { suggestionsFor } from "@/lib/rc01/suggestions";
import { useRc01Chat } from "@/lib/rc01/useRc01Chat";
import { site } from "@/content/site";
import { useMediaQuery } from "@/lib/motion/useMediaQuery";
import { useReducedMotion } from "@/lib/motion/useReducedMotion";
import { qualityPresets, resolveQualityTier, type CompanionState } from "@/lib/companion/state";
import { useExperienceDispatch, useExperienceState } from "@/lib/v6/ExperienceProvider";
import { CompanionCanvas } from "./CompanionCanvas";
import { CompanionPortrait } from "./CompanionPortrait";
import { CompanionStage } from "./CompanionStage";
import { RC01_THEMES, rc01ThemeNames } from "@/lib/companion/themes";
import { CompanionTourPanel } from "./CompanionTourPanel";
import { CompanionConsole } from "./CompanionConsole";
import { CompanionChat } from "./CompanionChat";
import { cn } from "@/lib/cn";
import { emitCue } from "@/lib/cinema/cues";

const SENTENCE_FALLBACK_MS = 3200;
const INACTIVITY_SLEEP_MS = 3 * 60 * 1000;
const SECTION_IDS = ["work", "spine", "contact"];

const STATE_LABELS: Record<CompanionState, string> = {
  boot: "Starting up",
  greeting: "Hello",
  idle: "Ready",
  briefing: "Speaking",
  pointing: "Look here",
  thinking: "Thinking",
  success: "Done",
  error: "Something went wrong",
  sleep: "Resting",
};

const iconButton =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/15 text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-lime)] hover:text-[var(--color-signal-lime)] aria-pressed:border-[var(--color-signal-lime)]/60 aria-pressed:text-[var(--color-signal-lime)]";

/** Header controls stay quiet until needed, so the name and status lead. */
const headerButton =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-telemetry-steel)] transition-colors hover:bg-white/10 hover:text-[var(--color-cloud-linen)] aria-pressed:text-[var(--color-signal-lime)]";

type Subpanel = "none" | "tours" | "console" | "chat";

// px per ms of scroll that reads as a "whoa" moment for the robot.
const FLINCH_SCROLL_VELOCITY = 4.5;
// Seconds on one page/section before RC-01 leans in and offers depth.
const ATTENTION_DWELL_SECONDS = 15;

interface CompanionExperienceProps {
  onDeactivate: () => void;
}

/** sessionStorage key: the visitor chose the 3D model despite a slow device. */
export const KEEP_3D_KEY = "rc01-keep-3d";

export function CompanionExperience({ onDeactivate }: CompanionExperienceProps) {
  const reducedMotion = useReducedMotion();
  const webglSupported = useWebGLSupport();
  const speech = useCompanionSpeech();
  const { preferences, update } = useCompanionPreferences();
  const experienceDispatch = useExperienceDispatch();
  const { visitorPath } = useExperienceState();
  const router = useRouter();
  const pathname = usePathname();

  const [companionState, setCompanionState] = useState<CompanionState>("boot");
  // The chat is RC-01's main surface: open by default.
  const [subpanel, setSubpanel] = useState<Subpanel>("chat");
  const [activeTourId, setActiveTourId] = useState<CompanionTourId | null>(null);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [currentScript, setCurrentScript] = useState<CompanionScript | null>(null);
  const [fallbackCaptionIndex, setFallbackCaptionIndex] = useState(-1);
  const [canvasErrored, setCanvasErrored] = useState(false);
  // Set when this device rendered the 3D model too slowly; session-only, so
  // the visitor's saved low-power preference is never changed behind their back.
  const [canvasTooSlow, setCanvasTooSlow] = useState(false);
  // "Show 3D anyway" lasts for the browser session (per-tab, not persisted).
  const [keep3D, setKeep3D] = useState(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem(KEEP_3D_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [announcement, setAnnouncement] = useState("RC-01 activated.");
  const [paused, setPaused] = useState(false);
  // Header-only bar, chosen by the visitor. Opening RC-01 always lands in
  // the chat: someone who just tapped "Ask RC-01" wants to ask something.
  const [minimised, setMinimised] = useState(false);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  // Mobile-only medium/expanded distinction (irrelevant on the desktop
  // dock, which always shows full content once un-minimised).
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const fallbackTimerRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const usingRealSpeech = speech.supported && !preferences.muted;
  const sound = useCompanionSound(preferences.soundOn, preferences.theme, companionState === "sleep");

  // Boot -> greeting -> idle, once per activation. Purely visual, no speech.
  // The activation chime (if enabled) fires here because this effect runs
  // exactly once, as a direct consequence of the user's own Activate click.
  useEffect(() => {
    sound.play("activate");
    const t1 = window.setTimeout(() => setCompanionState("greeting"), 900);
    const t2 = window.setTimeout(() => setCompanionState("idle"), 1500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per activation only
  }, []);

  // Guard values read by the scroll-linked section watcher's onChange
  // callback, kept fresh via a ref written during render rather than a
  // separate synchronizing effect (the callback fires later, asynchronously,
  // from a real IntersectionObserver event).
  const guardRef = useRef({ activeTourId, subpanel, companionState });
  useEffect(() => {
    guardRef.current = { activeTourId, subpanel, companionState };
  }, [activeTourId, subpanel, companionState]);

  const activeSection = useActiveSection(SECTION_IDS, pathname === "/", () => {
    const guard = guardRef.current;
    if (guard.activeTourId || guard.subpanel !== "none") return;
    if (guard.companionState === "boot" || guard.companionState === "sleep") return;
    setCompanionState("pointing");
    window.setTimeout(() => {
      setCompanionState((previous) => (previous === "pointing" ? "idle" : previous));
    }, 900);
  });

  // Derived at render time, not synced via effect: when real speech is the
  // active driver, the caption index IS speech.activeLineIndex - no
  // separate state to keep in sync. The timer-driven fallback path (speech
  // unsupported or muted) owns its own independent state.
  const captionIndex = usingRealSpeech ? speech.activeLineIndex : fallbackCaptionIndex;

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current !== null) window.clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = window.setTimeout(() => {
      setCompanionState("sleep");
    }, INACTIVITY_SLEEP_MS);
  }, []);

  useEffect(() => {
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current !== null) window.clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer]);

  const playScript = useCallback(
    (script: CompanionScript, gestureState: CompanionState = "briefing") => {
      resetInactivityTimer();
      clearFallbackTimer();
      speech.stop();
      setCurrentScript(script);
      setPaused(false);
      setCompanionState((previous) => (previous === "sleep" ? "idle" : gestureState));

      if (speech.supported && !preferences.muted) {
        speech.speak(script.lines, () => {
          setCompanionState((previous) => (previous === "briefing" ? "idle" : previous));
        });
      } else {
        let index = 0;
        setFallbackCaptionIndex(0);
        const step = () => {
          index += 1;
          if (index >= script.lines.length) {
            setFallbackCaptionIndex(-1);
            setCompanionState("idle");
            return;
          }
          setFallbackCaptionIndex(index);
          fallbackTimerRef.current = window.setTimeout(step, SENTENCE_FALLBACK_MS);
        };
        fallbackTimerRef.current = window.setTimeout(step, SENTENCE_FALLBACK_MS);
      }
    },
    [speech, preferences.muted, clearFallbackTimer, resetInactivityTimer],
  );

  const handleSpeak = useCallback(() => {
    playScript(currentScript ?? scripts.welcome);
  }, [currentScript, playScript]);

  const handlePauseResume = useCallback(() => {
    resetInactivityTimer();
    if (usingRealSpeech) {
      if (speech.playbackState === "speaking") {
        speech.pause();
      } else if (speech.playbackState === "paused") {
        speech.resume();
      }
      return;
    }
    // Timer-driven fallback: pause just halts advancement, caption stays put.
    if (!paused) {
      clearFallbackTimer();
      setPaused(true);
    } else {
      setPaused(false);
    }
  }, [usingRealSpeech, speech, paused, clearFallbackTimer, resetInactivityTimer]);

  const handleStop = useCallback(() => {
    resetInactivityTimer();
    clearFallbackTimer();
    speech.stop();
    setPaused(false);
    setFallbackCaptionIndex(-1);
    setCompanionState("idle");
  }, [speech, clearFallbackTimer, resetInactivityTimer]);

  const handleReplay = useCallback(() => {
    if (!currentScript) return;
    playScript(currentScript, "briefing");
  }, [currentScript, playScript]);

  const closeSubpanel = useCallback(() => {
    setSubpanel("none");
  }, []);

  const exitTour = useCallback(() => {
    setActiveTourId(null);
    setTourStepIndex(0);
    handleStop();
  }, [handleStop]);

  const runTourStep = useCallback(
    (tourId: CompanionTourId, index: number) => {
      const tour = tours.find((item) => item.id === tourId);
      const step = tour?.steps[index];
      if (!tour || !step) return;

      if (step.anchor && pathname === "/") {
        document
          .getElementById(step.anchor)
          ?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      }

      const script = scripts[step.scriptId];
      if (!script) return;

      if (step.anchor) {
        setCompanionState("pointing");
        const settleDelay = reducedMotion ? 0 : 650;
        window.setTimeout(() => {
          // Dispatched only once smooth-scroll has had time to settle, so
          // the flash is actually visible on whichever real component the
          // scroll landed on - not fired the instant scrolling starts,
          // where it would fade out before the section is even in view.
          // RC-01 "pointing" at the Reliability Spine should visibly affect
          // the real Observatory/spine list, not just play an isolated arm
          // gesture in its own panel (v5.0 audit: "robot does not clearly
          // interact with real Observatory stages"). Both
          // InfrastructureObservatory.tsx and ReliabilitySpine.tsx listen
          // for this typed event; whichever is actually on screen reacts.
          // v5.1: dispatches the one specific stage this step is about
          // (step.stageId) rather than a generic "highlight everything"
          // flash, so RC-01's pointing corresponds to the exact stage being
          // narrated.
          if (step.anchor === "spine") {
            dispatchObservatoryHighlight(step.stageId ?? "all");
          }
          playScript(script, "briefing");
        }, settleDelay);
      } else {
        playScript(script, "briefing");
      }

      if (index === tour.steps.length - 1) {
        setAnnouncement(`${tour.label} complete.`);
      }
    },
    [pathname, reducedMotion, playScript],
  );

  const selectTour = useCallback(
    (tourId: CompanionTourId) => {
      setActiveTourId(tourId);
      setTourStepIndex(0);
      setAnnouncement(`${tours.find((t) => t.id === tourId)?.label ?? "Tour"} started.`);
      runTourStep(tourId, 0);
    },
    [runTourStep],
  );

  const advanceTour = useCallback(
    (direction: 1 | -1) => {
      if (!activeTourId) return;
      const tour = tours.find((item) => item.id === activeTourId);
      if (!tour) return;
      const nextIndex = tourStepIndex + direction;
      if (nextIndex < 0 || nextIndex >= tour.steps.length) return;
      setTourStepIndex(nextIndex);
      runTourStep(activeTourId, nextIndex);
      if (nextIndex === tour.steps.length - 1 && direction === 1) {
        window.setTimeout(() => {
          setCompanionState("success");
          sound.play("success");
        }, 400);
      }
    },
    [activeTourId, tourStepIndex, runTourStep, sound],
  );

  const handleUnknownCommand = useCallback(() => {
    sound.play("error");
    setCompanionState("error");
    window.setTimeout(() => {
      setCompanionState((previous) => (previous === "error" ? "idle" : previous));
    }, 700);
  }, [sound]);

  const confirmNavigate = useCallback(
    (href: string) => {
      resetInactivityTimer();
      router.push(href);
    },
    [router, resetInactivityTimer],
  );

  const handleConsoleCommand = useCallback(
    (command: ConsoleCommand): string => {
      resetInactivityTimer();
      setCompanionState("thinking");
      const run = () => {
        switch (command) {
          case "help":
            setCompanionState("idle");
            break;
          case "projects":
            playScript(scripts.projects);
            break;
          case "spine":
            playScript(scripts.spine);
            break;
          case "skills":
            playScript(scripts.skills);
            break;
          case "resume":
            playScript(scripts.contact);
            break;
          case "contact":
            playScript(scripts.contact);
            break;
          case "mute":
            update({ muted: !preferences.muted });
            setCompanionState("idle");
            break;
          case "stop":
            handleStop();
            break;
          case "atlas":
          case "proof":
            setCompanionState("idle");
            break;
          case "recruiter":
            experienceDispatch({ type: "VISITOR_PATH_SET", path: "recruiter" });
            setCompanionState("idle");
            break;
          case "engineer":
            experienceDispatch({ type: "VISITOR_PATH_SET", path: "engineer" });
            setCompanionState("idle");
            break;
          case "explorer":
            experienceDispatch({ type: "VISITOR_PATH_SET", path: "explorer" });
            setCompanionState("idle");
            break;
        }
      };
      window.setTimeout(run, 260);

      switch (command) {
        case "help":
          return "Documented commands only: help, projects, spine, skills, resume, contact, mute, stop, atlas, proof, recruiter, engineer, explorer.";
        case "projects":
          return "Speaking flagship project summaries — see captions below.";
        case "spine":
          return "Speaking the eight-stage Reliability Spine — see captions below.";
        case "skills":
          return "Speaking the capability matrix — see captions below.";
        case "resume":
          return "Résumé: open /resume from the header nav for the full operating history.";
        case "contact":
          return "Speaking verified contact methods — see captions below.";
        case "mute":
          return preferences.muted ? "Unmuted." : "Muted. Captions continue regardless.";
        case "stop":
          return "Stopped current playback.";
        case "atlas":
          return "The Living Infrastructure Atlas and Architecture Time Machine live on each case-study page, under 'The architecture' — real nodes and stages derived from that project's own verified data, no invented ones.";
        case "proof":
          return "Proof Mode is the 'Proof Mode' disclosure near the bottom of each case-study page — verified evidence, the engineering explanation, and known limitations, kept explicitly separate.";
        case "recruiter":
          return "Visitor path set to Recruiter — fast, outcome-first framing. Reset any time from the /work index.";
        case "engineer":
          return "Visitor path set to Engineer — full implementation detail. Reset any time from the /work index.";
        case "explorer":
          return "Visitor path set to Explorer — a slower, guided walk. Reset any time from the /work index.";
        default:
          return "Unrecognized.";
      }
    },
    [playScript, update, preferences.muted, handleStop, resetInactivityTimer, experienceDispatch],
  );

  // -------------------------------------------------------------------------
  // Conversational mode: awareness, memory, page actions, live speech.
  // -------------------------------------------------------------------------

  // Awareness: how long the visitor has stayed on this page/section. Ticks
  // every 5s (cheap) and resets whenever either changes.
  const [dwellSeconds, setDwellSeconds] = useState(0);
  const dwellStartRef = useRef(0);
  useEffect(() => {
    dwellStartRef.current = Date.now();
    const reset = window.setTimeout(() => setDwellSeconds(0), 0);
    const id = window.setInterval(() => {
      setDwellSeconds(Math.round((Date.now() - dwellStartRef.current) / 1000));
    }, 5000);
    return () => {
      window.clearTimeout(reset);
      window.clearInterval(id);
    };
  }, [pathname, activeSection]);

  // Leans in when the visitor is reading attentively; straightens up again
  // as soon as they move on.
  useEffect(() => {
    setAttention(dwellSeconds >= ATTENTION_DWELL_SECONDS ? 1 : 0);
  }, [dwellSeconds]);
  useEffect(() => () => setAttention(0), []);

  // Memory: starts on first activation, local to this device only.
  const [memory, setMemory] = useState(() => (typeof window === "undefined" ? null : ensureMemory()));
  const greetedRef = useRef(false);

  const chatContext = useCallback(
    () => ({
      path: pathname ?? "/",
      section: pathname === "/" ? activeSection : null,
      audience: visitorPath,
      dwellSeconds: Math.round((Date.now() - dwellStartRef.current) / 1000),
      returningVisitor: (memory?.visits ?? 0) > 1,
    }),
    [pathname, activeSection, visitorPath, memory],
  );

  const scrollToSection = useCallback(
    (sectionId: string) => {
      const element = document.getElementById(sectionId);
      element?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      window.setTimeout(() => lookAtElement(element, panelRef.current), reducedMotion ? 0 : 650);
      return element;
    },
    [reducedMotion],
  );

  const executeAction = useCallback(
    (action: Rc01Action) => {
      resetInactivityTimer();
      switch (action.type) {
        case "navigate": {
          playGesture("point");
          sound.play("servo");
          const [path, hash] = action.path.split("#");
          if (path === pathname && hash) scrollToSection(hash);
          else router.push(action.path);
          break;
        }
        case "scroll_to_section":
          playGesture("point");
          if (pathname === "/") scrollToSection(action.section);
          else router.push(`/#${action.section}`);
          break;
        case "highlight_spine_stage":
          if (pathname !== "/") break;
          playGesture("point");
          scrollToSection("spine");
          window.setTimeout(() => dispatchObservatoryHighlight(action.stage), reducedMotion ? 0 : 650);
          break;
        case "gesture":
          playGesture(action.gesture);
          break;
        case "set_audience":
          experienceDispatch({ type: "VISITOR_PATH_SET", path: action.audience });
          recordAudience(action.audience);
          break;
        case "copy_email":
          playGesture("nod");
          if (!navigator.clipboard) return Promise.resolve(false);
          return navigator.clipboard.writeText(site.email).then(
            () => true,
            () => false,
          );
      }
    },
    [pathname, router, reducedMotion, scrollToSection, experienceDispatch, sound, resetInactivityTimer],
  );

  const firstSentenceRef = useRef(false);
  const chat = useRc01Chat({
    onStart: () => {
      resetInactivityTimer();
      clearFallbackTimer();
      speech.stop();
      setCurrentScript(null);
      firstSentenceRef.current = false;
      setCompanionState("thinking");
      sound.play("think");
      if (usingRealSpeech) speech.beginStream();
    },
    onSentence: (sentence) => {
      if (!firstSentenceRef.current) {
        firstSentenceRef.current = true;
        setCompanionState("briefing");
      }
      speech.enqueue(sentence);
    },
    onAction: executeAction,
    onComplete: (outcome) => {
      if (outcome === "error") {
        speech.endStream();
        sound.play("error");
        setCompanionState("error");
        window.setTimeout(() => setCompanionState((p) => (p === "error" ? "idle" : p)), 900);
        return;
      }
      sound.play("message");
      speech.endStream(() => {
        setCompanionState((previous) =>
          previous === "briefing" || previous === "thinking" ? "idle" : previous,
        );
      });
      if (!usingRealSpeech) setCompanionState("idle");
    },
  });

  const askQuestion = useCallback(
    (text: string) => {
      void chat.send(text, chatContext());
    },
    [chat, chatContext],
  );

  const voice = useVoiceInput(askQuestion);

  const openChat = useCallback(() => {
    setSubpanel("chat");
  }, []);

  // First time the chat is shown (by default or by click): wave, and greet
  // returning visitors by name of what they looked at last time.
  const addLocalMessage = chat.addLocalMessage;
  const hasConversation = chat.messages.length > 0;
  useEffect(() => {
    if (subpanel !== "chat" || greetedRef.current) return;
    greetedRef.current = true;
    const greeting = returningGreeting(memory);
    if (greeting && !hasConversation) addLocalMessage(greeting);
    playGesture("wave");
  }, [subpanel, memory, addLocalMessage, hasConversation]);

  const clearChat = chat.clear;
  const handleForget = useCallback(() => {
    forgetMemory();
    setMemory(null);
    clearChat();
  }, [clearChat]);

  const suggestions = suggestionsFor({
    path: pathname ?? "/",
    section: pathname === "/" ? activeSection : null,
    audience: visitorPath,
    dwellSeconds,
  });

  // Reactions: flinch at a fast scroll, wake up from sleep on any activity.
  const stateRef = useRef(companionState);
  useEffect(() => {
    stateRef.current = companionState;
  }, [companionState]);

  useEffect(() => {
    let lastY = window.scrollY;
    let lastT = performance.now();
    let lastFlinch = 0;
    const onScroll = () => {
      const now = performance.now();
      const velocity = Math.abs(window.scrollY - lastY) / Math.max(1, now - lastT);
      lastY = window.scrollY;
      lastT = now;
      if (velocity > FLINCH_SCROLL_VELOCITY && now - lastFlinch > 900) {
        lastFlinch = now;
        flinch();
      }
    };
    const wake = () => {
      if (stateRef.current !== "sleep") return;
      resetInactivityTimer();
      setCompanionState("greeting");
      sound.play("servo");
      window.setTimeout(() => setCompanionState((p) => (p === "greeting" ? "idle" : p)), 900);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("scroll", wake, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("scroll", wake);
    };
  }, [resetInactivityTimer, sound]);

  // Listening posture: lean in while the microphone is open.
  useEffect(() => {
    if (voice.state === "listening") {
      sound.play("listen");
      setAttention(1);
    }
  }, [voice.state, sound]);

  const handleEscape = useCallback(() => {
    if (subpanel !== "none") {
      setSubpanel("none");
      return;
    }
    if (activeTourId) {
      exitTour();
      return;
    }
    handleStop();
    onDeactivate();
  }, [subpanel, activeTourId, exitTour, handleStop, onDeactivate]);

  // A document-level listener, not a handler scoped to this panel's DOM
  // subtree: after keyboard activation the previously-focused Activate
  // button is unmounted, which moves focus to document.body - outside any
  // panel-scoped onKeyDown's bubble path. Escape must work regardless of
  // where focus currently sits.
  // A layout effect, so it is listening from the moment the panel is visible.
  useLayoutEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") handleEscape();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [handleEscape]);

  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  // Real docking, not just an overlay with a height cap: on desktop
  // (>=1024px, matched by the [data-rc01-docked] rule in globals.css) this
  // reserves body padding-right for the dock's own width, so the header,
  // hero, and every other section actually reflow into a narrower content
  // column instead of the panel floating on top of them. Below 1024px this
  // is a no-op (mobile keeps the bottom-sheet treatment from Phase B) and
  // nothing shifts.
  useEffect(() => {
    if (minimised) return;
    document.body.dataset.rc01Docked = "true";
    return () => {
      delete document.body.dataset.rc01Docked;
    };
  }, [minimised]);

  const show3D =
    webglSupported === true &&
    !reducedMotion &&
    !preferences.lowPowerMode &&
    !canvasErrored &&
    !canvasTooSlow;
  const qualityTier = resolveQualityTier(preferences.lowPowerMode);
  // v5.1: project briefings use a project-specific accent color (by real
  // category, see PROJECT_ACCENT_BY_CATEGORY) instead of the standard lime
  // status color, so RC-01 visibly differentiates "narrating a project"
  // from its other states.
  const projectAccent =
    companionState === "briefing" && currentScript?.id.startsWith("project:")
      ? accentForProjectSlug(currentScript.id.slice("project:".length))
      : null;
  const portraitVariant =
    companionState === "error" ? "error" : companionState === "sleep" ? "sleep" : "idle";

  const activeTour = activeTourId ? tours.find((t) => t.id === activeTourId) : null;
  const activeStep = activeTour?.steps[tourStepIndex];

  // Phase 14 - director mode: while a tour runs, the site is framed
  // widescreen with a slate naming the shot, and each step lands as a cut
  // (a brief focus pull on the page) rather than a plain scroll.
  const directorLabel = activeTour ? `${activeTour.label} · shot ${tourStepIndex + 1}/${activeTour.steps.length}` : null;
  useEffect(() => {
    if (!directorLabel) return;
    emitCue({ type: "director", on: true, label: directorLabel });
    if (!reducedMotion) {
      const root = document.documentElement;
      root.classList.remove("director-cut");
      void root.offsetWidth;
      root.classList.add("director-cut");
    }
    return () => emitCue({ type: "director", on: false });
  }, [directorLabel, reducedMotion]);

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label="RC-01 Reliability Companion panel"
      data-rc01-theme={preferences.theme}
      data-rc01-mood={voice.state === "listening" ? "listening" : companionState}
      // Phones and tablets: a bottom sheet with a medium and an expanded
      // height. Desktop (>=1024px): a dock below the sticky header, in the
      // space [data-rc01-docked] in globals.css reserves, so it never covers
      // the page. Minimised, both become a small bar in the corner.
      className={cn(
        "rc01-panel fixed inset-x-3 bottom-3 z-50 flex flex-col overflow-hidden rounded-xl border border-white/10 backdrop-blur-xl print:hidden sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[23rem]",
        !minimised &&
          (mobileExpanded
            ? "h-[calc(100dvh-1.5rem)] pb-[env(safe-area-inset-bottom)]"
            : "h-[min(calc(100dvh-6.5rem),34rem)]"),
        !minimised &&
          "lg:top-[4.5rem] lg:right-0 lg:bottom-0 lg:left-auto lg:h-auto lg:w-[22rem] lg:rounded-none lg:border-y-0 lg:border-r-0 lg:pb-0",
      )}
    >
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Header: identity, status, and the controls that must always be
          reachable whatever is open below. */}
      <div className={cn("flex shrink-0 items-center justify-between gap-3 p-3", !minimised && "pb-2")}>
        <div className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed 8 KB portrait */}
          <img
            src="/rc01/portrait.webp"
            alt=""
            width={44}
            height={44}
            className="rc01-portrait rc01-halo h-11 w-11 shrink-0 rounded-full object-cover"
          />
          <div className="min-w-0">
            <p className="font-display text-[1.35rem] leading-tight text-[var(--color-cloud-linen)]">RC-01</p>
            <p className="flex items-center gap-1.5 truncate text-xs text-[var(--color-telemetry-steel)]">
              <span
                aria-hidden
                className={cn(
                  "rc01-status h-1.5 w-1.5 shrink-0 rounded-full",
                  companionState === "error" ? "bg-[var(--color-signal-coral)]" : "bg-[var(--color-signal-lime)]",
                )}
              />
              {voice.state === "listening" ? "Listening" : STATE_LABELS[companionState]}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              if (!preferences.muted) handleStop();
              update({ muted: !preferences.muted });
            }}
            aria-pressed={preferences.muted}
            aria-label={preferences.muted ? "Unmute RC-01" : "Mute RC-01"}
            title={preferences.muted ? "Answers are silent" : "Answers are read aloud"}
            className={headerButton}
          >
            {preferences.muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
          </button>
          {!minimised && (
            <button
              type="button"
              onClick={() => setMobileExpanded((value) => !value)}
              aria-pressed={mobileExpanded}
              aria-label={mobileExpanded ? "Collapse RC-01 to medium size" : "Expand RC-01"}
              className={cn(headerButton, "lg:hidden")}
            >
              {mobileExpanded ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMinimised((value) => !value);
              setMobileExpanded(false);
            }}
            aria-pressed={minimised}
            aria-label={minimised ? "Restore RC-01" : "Minimise RC-01"}
            className={headerButton}
          >
            {minimised ? <ChevronUp size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
          </button>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => {
              handleStop();
              onDeactivate();
            }}
            aria-label="Deactivate RC-01"
            className={cn(headerButton, "hover:text-[var(--color-signal-coral)]")}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      </div>

      {!minimised && (
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-stretch border-b border-white/10">
        {(
          [
            ["chat", "Chat", MessageSquare],
            ["tours", "Tours", Compass],
            ["console", "Console", TerminalSquare],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              if (key === "chat") return openChat();
              setSubpanel(subpanel === key ? "none" : key);
              setMobileExpanded(true); // These need the room on phones.
            }}
            aria-pressed={subpanel === key}
            className="flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent text-[13px] text-[var(--color-telemetry-steel)] hover:text-[var(--color-cloud-linen)] focus-visible:-outline-offset-2 aria-pressed:border-[var(--color-signal-lime)] aria-pressed:text-[var(--color-cloud-linen)]"
          >
            <Icon size={14} aria-hidden /> {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setSettingsOpen((value) => !value)}
          aria-expanded={settingsOpen}
          aria-label="RC-01 settings"
          className="flex min-h-11 w-11 items-center justify-center text-[var(--color-telemetry-steel)] hover:text-[var(--color-cloud-linen)] focus-visible:-outline-offset-2 aria-expanded:text-[var(--color-signal-lime)]"
        >
          <Settings2 size={15} aria-hidden />
        </button>
      </div>

      {settingsOpen && (
        <div className="shrink-0 border-b border-white/10 p-3">
        <div role="group" aria-label="RC-01 theme" className="mb-1.5 grid grid-cols-3 gap-1.5">
          {rc01ThemeNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => update({ theme: name })}
              aria-pressed={preferences.theme === name}
              className="flex min-h-11 items-center justify-center gap-2 rounded border border-white/10 text-[13px] text-[var(--color-telemetry-steel)] transition-colors hover:text-[var(--color-cloud-linen)] aria-pressed:border-[var(--color-signal-lime)]/60 aria-pressed:text-[var(--color-cloud-linen)]"
            >
              <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: RC01_THEMES[name].accent }} />
              {RC01_THEMES[name].label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              {
                label: "Captions",
                name: preferences.captionsOn ? "Turn captions off" : "Turn captions on",
                on: preferences.captionsOn,
                Icon: Captions,
                toggle: () => update({ captionsOn: !preferences.captionsOn }),
              },
              {
                label: "Low power",
                name: preferences.lowPowerMode ? "Turn off low-power mode" : "Turn on low-power mode",
                on: preferences.lowPowerMode,
                Icon: BatteryLow,
                toggle: () => {
                  update({ lowPowerMode: !preferences.lowPowerMode });
                  setCanvasErrored(false);
                },
              },
              {
                label: "Sounds",
                name: preferences.soundOn ? "Turn off interface sounds" : "Turn on interface sounds",
                on: preferences.soundOn,
                Icon: Bell,
                toggle: () => update({ soundOn: !preferences.soundOn }),
              },
            ] as const
          ).map(({ label, name, on, Icon, toggle }) => (
            <button
              key={label}
              type="button"
              onClick={toggle}
              aria-pressed={on}
              aria-label={name}
              className={cn(iconButton, "h-11 w-full gap-1.5 text-xs")}
            >
              <Icon size={14} aria-hidden /> {label}
            </button>
          ))}
        </div>
        </div>
      )}

      {/* On phones the chat gets the whole sheet; the robot (and its 3D
          canvas) only appears with the tours and the console. */}
      {(isDesktop || subpanel !== "chat") && (
      <CompanionStage
        className={cn(
          "relative w-full shrink-0 overflow-hidden transition-[height] duration-300",
          hasConversation && subpanel === "chat" ? "h-40" : "h-60",
        )}
      >
        {show3D ? (
          <CompanionCanvas
            state={companionState}
            theme={preferences.theme}
            quality={qualityPresets[qualityTier]}
            accentColor={projectAccent}
            onError={() => setCanvasErrored(true)}
            onSlow={
              keep3D
                ? undefined
                : () => {
                    setCanvasTooSlow(true);
                    setAnnouncement("Switched RC-01 to a lightweight portrait to keep the page responsive.");
                  }
            }
          />
        ) : (
          <div className="flex h-full items-start justify-center pt-2">
            <CompanionPortrait
              variant={portraitVariant}
              className={cn("rc01-halo rounded-full border-0", hasConversation && subpanel === "chat" ? "h-24 w-24" : "h-40 w-40")}
            />
          </div>
        )}
        <span className="sr-only">RC-01 is currently in the {companionState} state.</span>
        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-1.5 p-3">
          <button type="button" onClick={handleSpeak} className={cn(iconButton, "w-auto gap-1.5 bg-black/50 px-3 text-xs")}>
            <Volume2 size={13} aria-hidden /> Speak
          </button>
          {currentScript && (
            <>
              <button
                type="button"
                onClick={handlePauseResume}
                aria-label={
                  usingRealSpeech
                    ? speech.playbackState === "speaking"
                      ? "Pause RC-01"
                      : "Resume RC-01"
                    : paused
                      ? "Resume captions"
                      : "Pause captions"
                }
                className={cn(iconButton, "bg-black/50")}
              >
                {(usingRealSpeech ? speech.playbackState === "speaking" : !paused) ? (
                  <Pause size={14} aria-hidden />
                ) : (
                  <Play size={14} aria-hidden />
                )}
              </button>
              <button
                type="button"
                onClick={handleReplay}
                aria-label="Replay current script"
                className={cn(iconButton, "bg-black/50")}
              >
                <RotateCcw size={13} aria-hidden />
              </button>
            </>
          )}
          <button type="button" onClick={handleStop} aria-label="Stop RC-01" className={cn(iconButton, "ml-auto bg-black/50")}>
            <Square size={13} aria-hidden />
          </button>
        </div>
      </CompanionStage>
      )}

      <div className={cn("flex min-h-0 flex-1 flex-col p-3", subpanel !== "chat" && "overflow-y-auto")}>
      {canvasTooSlow && !preferences.lowPowerMode && (isDesktop || subpanel !== "chat") && (
        <p className="mb-2 shrink-0 text-xs text-[var(--color-telemetry-steel)]">
          Showing a portrait: the 3D model was slowing this device.{" "}
          <button
            type="button"
            onClick={() => {
              setKeep3D(true);
              setCanvasTooSlow(false);
              try {
                sessionStorage.setItem(KEEP_3D_KEY, "1");
              } catch {
                // Storage blocked: the choice still holds for this page view.
              }
            }}
            className="underline underline-offset-2 hover:text-[var(--color-signal-lime)]"
          >
            Show 3D anyway
          </button>
        </p>
      )}

      {!speech.supported && (
        <p className="mb-2 shrink-0 text-xs text-[var(--color-telemetry-steel)]">
          Voice synthesis unavailable in this browser — captions continue below.
        </p>
      )}

      {preferences.captionsOn && currentScript && (
        <div className="mb-3 max-h-40 shrink-0 overflow-y-auto rounded-lg border border-white/10 bg-black/30 p-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-packet-blue)]">
            {currentScript.title}
          </p>
          <p aria-live="polite" className="sr-only">
            {captionIndex >= 0 ? currentScript.lines[captionIndex] : ""}
          </p>
          <ul className="mt-1.5 space-y-1">
            {currentScript.lines.map((line, index) => (
              <li
                key={index}
                className={cn(
                  "text-[13px] leading-5",
                  index === captionIndex
                    ? "text-[var(--color-cloud-linen)]"
                    : "text-[var(--color-telemetry-steel)]",
                )}
              >
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {activeTour && activeStep && (
        <div className="mb-3 flex shrink-0 items-center justify-between rounded-lg border border-white/10 bg-black/20 p-2.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-telemetry-steel)]">
            {activeTour.label} — step {tourStepIndex + 1} / {activeTour.steps.length}
          </p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => advanceTour(-1)}
              disabled={tourStepIndex === 0}
              className="rounded border border-white/15 px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[var(--color-cloud-linen)] disabled:opacity-30"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => advanceTour(1)}
              disabled={tourStepIndex === activeTour.steps.length - 1}
              className="rounded border border-white/15 px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[var(--color-cloud-linen)] disabled:opacity-30"
            >
              Next
            </button>
            <button
              type="button"
              onClick={exitTour}
              className="rounded border border-white/15 px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-coral)]"
            >
              Exit
            </button>
          </div>
        </div>
      )}
      {activeStep?.suggestedRoute && (
        <button
          type="button"
          onClick={() => confirmNavigate(activeStep.suggestedRoute!.href)}
          className="mb-3 w-full shrink-0 rounded border border-[var(--color-signal-lime)]/40 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-signal-lime)] hover:bg-[var(--color-signal-lime)]/10"
        >
          {activeStep.suggestedRoute.label} →
        </button>
      )}

      {subpanel === "tours" && (
        <CompanionTourPanel
          activeTourId={activeTourId}
          onSelect={selectTour}
          onClose={closeSubpanel}
        />
      )}
      {subpanel === "chat" && (
        <CompanionChat
          availability={chat.availability}
          mode={chat.mode}
          activity={chat.activity}
          messages={chat.messages}
          suggestions={suggestions}
          onSubmit={askQuestion}
          onStop={() => {
            chat.stop();
            speech.stop();
          }}
          onNewChat={chat.clear}
          onOpenConsole={() => setSubpanel("console")}
          voice={voice}
          memoryActive={memory !== null}
          onForget={handleForget}
        />
      )}
      {subpanel === "console" && (
        <CompanionConsole
          onCommand={handleConsoleCommand}
          onUnknownCommand={handleUnknownCommand}
          onClose={closeSubpanel}
        />
      )}
      </div>
      </div>
      )}
    </div>
  );
}
