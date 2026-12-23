import { cn } from "@/lib/cn";

/**
 * Zero-JS-cost static portrait of RC-01, rendered from the same model as the
 * 3D companion (scripts/export-avatar.mjs): a round head-and-shoulders, or
 * with `cutout` a larger still that stands on the stage by itself. Used whenever the 3D
 * layer should not load or render: reduced motion, low-power mode, WebGL
 * unavailable, a canvas error, and the loading skeleton. No animation - if
 * this is on screen, it is unambiguously the "not running 3D" state, never
 * a disguised low-frame-rate version of it.
 */
export function CompanionPortrait({
  variant = "idle",
  cutout = false,
  className,
}: {
  variant?: "idle" | "error" | "sleep";
  cutout?: boolean;
  className?: string;
}) {
  const label =
    variant === "error"
      ? "RC-01 portrait, error state"
      : variant === "sleep"
        ? "RC-01 portrait, power-saving state"
        : "RC-01, the Reliability Companion, static portrait";

  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative", !cutout && "overflow-hidden rounded-2xl border border-white/10 bg-[#0b0b0c]", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- small pre-rendered stills */}
      <img
        src={cutout ? "/rc01/bust.webp" : "/rc01/portrait.webp"}
        alt=""
        width={cutout ? 1000 : 320}
        height={cutout ? 800 : 320}
        draggable={false}
        className={cn("rc01-portrait h-full w-full", cutout ? "object-contain object-bottom" : "object-cover")}
        style={variant === "sleep" ? { filter: "grayscale(0.7) brightness(0.45)" } : undefined}
      />
      {variant === "error" && !cutout && <span className="absolute inset-0 bg-[#ff6847]/30 mix-blend-color" aria-hidden />}
    </div>
  );
}
