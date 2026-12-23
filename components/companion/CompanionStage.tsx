import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The room RC-01 stands in: a light from above, a pool on the floor and slow
 * haze, all CSS so it costs nothing beside the 3D canvas. The mood comes from
 * [data-rc01-mood] on the panel (see globals.css), so the light answers what
 * RC-01 is doing.
 */
export function CompanionStage({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rc01-stage", className)}>
      <div aria-hidden className="rc01-stage-haze" />
      <div aria-hidden className="rc01-stage-beam" />
      <div aria-hidden className="rc01-stage-floor" />
      {children}
    </div>
  );
}
