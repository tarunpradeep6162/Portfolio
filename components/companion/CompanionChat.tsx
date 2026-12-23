"use client";

import Link from "next/link";
import { CompanionPortrait } from "./CompanionPortrait";
import { CompanionStage } from "./CompanionStage";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowUp, Check, Copy, Mic, RotateCcw, Square, TerminalSquare } from "lucide-react";
import { cn } from "@/lib/cn";
import { parseBlocks, type RichSegment } from "@/lib/rc01/text";
import type { BrainMode, ChatActivity, ChatAvailability, ChatMessage } from "@/lib/rc01/useRc01Chat";
import type { VoiceInputState } from "@/lib/companion/useVoiceInput";
import { LIMITS } from "@/lib/rc01/protocol";

/** A pasted job description shouldn't push its own answer off the screen. */
const MAX_SHOWN_QUESTION = 400;
const SHORTENED_TO = 110;
const JOB_PROMPT = "How well does Tarun fit this role?\n\n";

interface CompanionChatProps {
  availability: ChatAvailability;
  mode: BrainMode;
  activity: ChatActivity;
  messages: ChatMessage[];
  suggestions: string[];
  onSubmit: (text: string) => void;
  onStop: () => void;
  onNewChat: () => void;
  onOpenConsole: () => void;
  voice: {
    supported: boolean;
    state: VoiceInputState;
    transcript: string;
    error: string | null;
    start: () => void;
    stop: () => void;
  };
  memoryActive: boolean;
  onForget: () => void;
}

function Inline({ segments }: { segments: RichSegment[] }) {
  return (
    <>
      {segments.map((segment, index) => {
        switch (segment.type) {
          case "link":
            if (/\.pdf$/i.test(segment.href)) {
              return (
                <a
                  key={index}
                  href={segment.href}
                  download
                  className="text-[var(--color-signal-lime)] underline underline-offset-4"
                >
                  {segment.label} ↓
                </a>
              );
            }
            return (
              <Link
                key={index}
                href={segment.href}
                className="text-[var(--color-packet-blue)] underline decoration-[var(--color-packet-blue)]/40 underline-offset-4 hover:text-[var(--color-signal-lime)]"
              >
                {segment.label}
              </Link>
            );
          case "external":
            return (
              <a
                key={index}
                href={segment.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-[var(--color-packet-blue)] underline underline-offset-2 hover:text-[var(--color-signal-lime)]"
              >
                {segment.label}
                <span aria-hidden> ↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            );
          case "strong":
            return (
              <strong key={index} className="font-semibold text-[var(--color-cloud-linen)]">
                {segment.text}
              </strong>
            );
          case "code":
            return (
              <code key={index} className="rounded bg-white/10 px-1 py-px font-mono text-[11px] text-[var(--color-signal-lime)]">
                {segment.text}
              </code>
            );
          default:
            return <span key={index}>{segment.text}</span>;
        }
      })}
    </>
  );
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="overflow-hidden rounded-md border border-white/10 bg-black/60">
      <div className="flex items-center justify-between border-b border-white/10 px-2 py-1">
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-telemetry-steel)]">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
          aria-label={copied ? "Copied" : "Copy code"}
          className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-telemetry-steel)] hover:text-[var(--color-signal-lime)]"
        >
          {copied ? <Check size={11} aria-hidden /> : <Copy size={11} aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-2 font-mono text-[11px] leading-[1.55] text-[var(--color-cloud-linen)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {parseBlocks(text).map((block, index) => {
        if (block.type === "code") return <CodeBlock key={index} language={block.language} code={block.code} />;
        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={index}
              className={cn("space-y-1 pl-4", block.ordered ? "list-decimal" : "list-disc", "marker:text-[var(--color-telemetry-steel)]")}
            >
              {block.items.map((item, i) => (
                <li key={i}>
                  <Inline segments={item} />
                </li>
              ))}
            </ListTag>
          );
        }
        return (
          <p key={index} className={block.type === "heading" ? "font-semibold text-[var(--color-cloud-linen)]" : undefined}>
            <Inline segments={block.segments} />
          </p>
        );
      })}
    </div>
  );
}

function TypingDots({ step }: { step?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <span className="inline-flex items-center gap-1 py-1" role="img" aria-label="RC-01 is typing">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--color-signal-lime)] motion-reduce:animate-none"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
      {(step || slow) && (
        <span className="ml-2 text-xs text-[var(--color-telemetry-steel)]">{slow ? "Still working on it…" : `${step}…`}</span>
      )}
    </span>
  );
}

/**
 * RC-01's chat window: a general-purpose AI assistant that is also the
 * expert on Tarun's portfolio. Presentation and accessibility live here:
 * - the visual log is not a live region (token streaming would flood a
 *   screen reader); each *completed* answer is announced once instead;
 * - markdown is parsed into React elements - HTML is never interpreted;
 * - citations to portfolio pages render as chips, https links open in a
 *   new tab, anything else degrades to text;
 * - voice input is hold-to-talk with the transcript shown as it's heard.
 */
export function CompanionChat({
  availability,
  mode,
  activity,
  messages,
  suggestions,
  onSubmit,
  onStop,
  onNewChat,
  onOpenConsole,
  voice,
  memoryActive,
  onForget,
}: CompanionChatProps) {
  const [value, setValue] = useState("");
  const [pasting, setPasting] = useState(false);
  const inputId = useId();
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = activity !== "idle";

  // Ready to type on a computer; on touch screens focusing would throw the
  // keyboard over the panel before the visitor has seen it.
  useEffect(() => {
    if (availability === "online" && window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [availability]);

  // Follow the answer as it streams, but never push the question off the top:
  // a long answer should be read from its first line. Stops following once
  // the visitor scrolls for themselves.
  const followRef = useRef(true);
  useEffect(() => {
    const log = logRef.current;
    if (!log || !followRef.current) return;
    if (messages.length === 0) {
      log.scrollTop = 0;
      return;
    }
    const questions = log.querySelectorAll<HTMLElement>("[data-question]");
    const latest = questions[questions.length - 1];
    const bottom = log.scrollHeight - log.clientHeight;
    log.scrollTop = latest ? Math.min(bottom, latest.offsetTop - log.offsetTop) : bottom;
  }, [messages]);

  // Auto-grow the composer up to ~5 lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
  }, [value]);

  const lastMessage = messages[messages.length - 1];
  const failedQuestion =
    lastMessage?.role === "assistant" && lastMessage.status === "error"
      ? messages.findLast((m) => m.role === "user")?.text
      : undefined;

  const lastComplete = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && (m.status === "done" || m.status === "error" || m.status === "local"));

  const nextQuestions = lastMessage?.followups?.length ? lastMessage.followups : suggestions;

  function startJobMatch() {
    setValue(JOB_PROMPT);
    setPasting(true);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // After React has written the new value.
    requestAnimationFrame(() => input.setSelectionRange(JOB_PROMPT.length, JOB_PROMPT.length));
  }

  function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    followRef.current = true;
    onSubmit(trimmed);
    setValue("");
    setPasting(false);
  }

  if (availability === "offline") {
    return (
      <div className="border-t border-white/10 pt-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--color-telemetry-steel)]">
          Chat with RC-01
        </p>
        <p className="mt-2 text-[12px] leading-5 text-[var(--color-telemetry-steel)]">
          RC-01&apos;s AI chat is offline right now. The guided tours and the command console still work.
        </p>
        <button
          type="button"
          onClick={onOpenConsole}
          className="mt-2 flex items-center gap-1.5 rounded border border-white/15 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-lime)] hover:text-[var(--color-signal-lime)]"
        >
          <TerminalSquare size={13} aria-hidden /> Open console
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div aria-live="polite" className="sr-only">
        {lastComplete ? `RC-01: ${lastComplete.text}` : ""}
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="off"
        aria-label="Conversation with RC-01"
        tabIndex={0}
        onWheel={() => (followRef.current = false)}
        onTouchMove={() => (followRef.current = false)}
        onKeyDown={() => (followRef.current = false)}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1 text-sm leading-6 focus-visible:-outline-offset-2"
      >
        {messages.length === 0 && (
          <div className="py-2">
            {/* Phones chat without the 3D stage, so RC-01 greets them as a still. */}
            <CompanionStage className="relative -mt-2 mb-3 h-32 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)] lg:hidden">
              <div className="h-full pt-1">
                <CompanionPortrait cutout className="h-full w-full" />
              </div>
            </CompanionStage>
            <p className="font-display text-[1.6rem] leading-tight text-[var(--color-cloud-linen)]">What would you like to know?</p>
            <p className="mt-2 text-[var(--color-telemetry-steel)]">
              {mode === "local"
                ? "I'm RC-01. Ask me about Tarun's projects, skills, experience or how to contact him. I'll link the page each answer comes from."
                : "I'm RC-01. Ask about Tarun, cloud or DevOps, or give me a job description to compare with his work."}
            </p>
          </div>
        )}
        {messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} data-question className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-lg rounded-tr-sm bg-[var(--rc01-bubble)] px-3 py-2 text-[var(--color-cloud-linen)]">
                <span className="sr-only">You: </span>
                {message.text.length > MAX_SHOWN_QUESTION
                  ? `${message.text.replace(/\s+/g, " ").slice(0, SHORTENED_TO).trimEnd()}…`
                  : message.text}
              </p>
            </div>
          ) : (
            <div key={message.id}>
              <div
                className={cn(
                  "min-w-0 break-words border-l pl-3",
                  message.status === "error"
                    ? "border-[var(--color-signal-coral)] text-[var(--color-signal-coral)]"
                    : "border-[var(--color-signal-lime)]/40 text-[var(--color-cloud-linen)]",
                )}
              >
                {message.actionNotes.map((note, index) => (
                  <p
                    key={index}
                    className="mb-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-signal-lime)]"
                  >
                    ▸ {note}
                  </p>
                ))}
                {message.text ? (
                  message.status === "error" ? (
                    <p>{message.text}</p>
                  ) : (
                    <Markdown text={message.text} />
                  )
                ) : (
                  message.status === "streaming" && <TypingDots step={message.step} />
                )}
              </div>
            </div>
          ),
        )}
      </div>

      {!busy && failedQuestion && (
        <button
          type="button"
          onClick={() => submit(failedQuestion)}
          className="mt-3 flex min-h-9 shrink-0 items-center gap-1.5 self-start rounded border border-white/20 px-3 text-[13px] text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-lime)]"
        >
          <RotateCcw size={13} aria-hidden /> Try again
        </button>
      )}

      {!busy && !pasting && nextQuestions.length > 0 && (
        <div
          role="group"
          className={cn(
            "mt-3 flex shrink-0 gap-1.5",
            // One swipeable row on phones, and once a conversation needs the height.
            "overflow-x-auto [scrollbar-width:none]",
            !messages.length && "lg:flex-wrap",
          )}
          aria-label="Suggested questions"
        >
          {mode !== "local" && availability === "online" && !lastMessage?.followups?.length && (
            <button
              type="button"
              onClick={startJobMatch}
              className="min-h-9 shrink-0 rounded-full border border-[var(--color-signal-lime)]/50 px-3 text-left text-[13px] leading-5 text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-lime)] focus-visible:-outline-offset-2"
            >
              Match a job description
            </button>
          )}
          {nextQuestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => submit(suggestion)}
              className="min-h-9 shrink-0 rounded-full border border-white/15 px-3 text-left text-[13px] leading-5 text-[var(--color-telemetry-steel)] hover:border-[var(--color-signal-lime)] hover:text-[var(--color-cloud-linen)] focus-visible:-outline-offset-2"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {pasting && value.length <= JOB_PROMPT.length && (
        <p className="mt-3 shrink-0 text-[13px] text-[var(--color-signal-lime)]" aria-live="polite">
          Paste the job description below the question, then send.
        </p>
      )}

      {voice.state === "listening" && (
        <p className="mt-2 font-mono text-[11px] text-[var(--color-signal-lime)]" aria-live="polite">
          Listening… {voice.transcript}
        </p>
      )}
      {voice.error && <p className="mt-2 text-[11px] text-[var(--color-signal-coral)]">{voice.error}</p>}

      <form
        className="mt-3 flex shrink-0 items-end gap-1.5 rounded-lg border border-white/20 bg-black/40 p-1.5 focus-within:border-[var(--color-signal-lime)]"
        onSubmit={(event) => {
          event.preventDefault();
          submit(value);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Ask RC-01 a question
        </label>
        <textarea
          id={inputId}
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (!event.target.value) setPasting(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit(value);
            }
          }}
          maxLength={LIMITS.maxMessageChars}
          placeholder={availability === "checking" ? "Connecting…" : mode === "local" ? "Ask about Tarun's work…" : "Ask me anything…"}
          disabled={availability === "checking"}
          autoComplete="off"
          className="max-h-[110px] min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-base leading-6 text-[var(--color-cloud-linen)] !shadow-none !outline-none placeholder:text-[var(--color-telemetry-steel)] lg:text-sm disabled:opacity-50"
        />
        {voice.supported && (
          <button
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              voice.start();
            }}
            onPointerUp={voice.stop}
            onPointerLeave={() => voice.state === "listening" && voice.stop()}
            onKeyDown={(event) => {
              if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                event.preventDefault();
                if (voice.state === "listening") voice.stop();
                else voice.start();
              }
            }}
            disabled={busy || availability !== "online"}
            aria-pressed={voice.state === "listening"}
            aria-label={voice.state === "listening" ? "Stop listening" : "Hold to talk"}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-[var(--color-cloud-linen)] disabled:opacity-40",
              voice.state === "listening"
                ? "border-[var(--color-signal-lime)] text-[var(--color-signal-lime)]"
                : "border-white/15 hover:border-[var(--color-signal-lime)] hover:text-[var(--color-signal-lime)]",
            )}
          >
            <Mic size={14} aria-hidden />
          </button>
        )}
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop the answer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/15 text-[var(--color-cloud-linen)] hover:border-[var(--color-signal-coral)] hover:text-[var(--color-signal-coral)]"
          >
            <Square size={13} aria-hidden />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!value.trim() || availability !== "online"}
            aria-label="Send question"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--color-signal-lime)] text-[var(--color-control-black)] hover:brightness-110 disabled:bg-white/10 disabled:text-[var(--color-telemetry-steel)]"
          >
            <ArrowUp size={15} aria-hidden />
          </button>
        )}
      </form>

      <p className="mt-2 shrink-0 text-[11px] leading-4 text-[var(--color-telemetry-steel)]">
        {mode === "local"
          ? "Answers come straight from Tarun's portfolio."
          : "AI answers can be wrong. Portfolio facts link to their page."}
        {messages.length > 0 && (
          <>
            {" "}
            <button
              type="button"
              onClick={onNewChat}
              className="underline underline-offset-2 hover:text-[var(--color-signal-lime)]"
            >
              New chat
            </button>
          </>
        )}
        {memoryActive && (
          <>
            {messages.length > 0 ? " · " : " Your visits are remembered on this device. "}
            <button
              type="button"
              onClick={onForget}
              className="underline underline-offset-2 hover:text-[var(--color-signal-lime)]"
            >
              Forget me
            </button>
          </>
        )}
      </p>
    </div>
  );
}
