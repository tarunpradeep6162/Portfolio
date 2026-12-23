"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * The 404 page is prerendered once at build time, so the server can't know
 * which path was requested - reading it during render made the server HTML
 * ("/_not-found") disagree with the browser ("/whatever"): React #418.
 * The real path is read only on the client, after hydration.
 */
function useRequestedPath() {
  return useSyncExternalStore(noop, () => window.location.pathname, () => null);
}

export function UnresolvedEndpoint() {
  const pathname = useRequestedPath() ?? "requested path";

  return (
    <div
      data-anim-scope
      role="img"
      aria-label={`Request flow: request received, path ${pathname} unresolved, no matching route`}
      className="relative aspect-square w-full max-w-[38rem] justify-self-center overflow-hidden rounded-full border border-white/10 bg-[radial-gradient(circle,#093e78_0%,#0e0e10_58%,#0b0b0c_72%)]"
    >
      <div
        aria-hidden
        className="absolute inset-[12%] rounded-full border border-dashed border-white/10 route-orbit"
      />
      <div
        aria-hidden
        className="absolute inset-[29%] rounded-full border border-white/10"
      />
      <svg
        viewBox="0 0 600 600"
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        <path
          d="M88 300 H 224"
          stroke="#c9ff39"
          strokeWidth="2"
          className="cover-flow"
        />
        <path
          d="M376 300 H 512"
          stroke="#ff6847"
          strokeWidth="2"
          strokeDasharray="5 10"
        />
        <circle cx="78" cy="300" r="12" fill="#c9ff39" />
        <circle
          cx="300"
          cy="300"
          r="76"
          fill="#111317"
          stroke="#5b9be6"
          strokeWidth="2"
        />
        <circle
          cx="522"
          cy="300"
          r="18"
          fill="none"
          stroke="#ff6847"
          strokeWidth="2"
          strokeDasharray="4 4"
        />
        <path
          d="M512 290 L532 310 M532 290 L512 310"
          stroke="#ff6847"
          strokeWidth="2"
        />
        <text
          x="78"
          y="340"
          textAnchor="middle"
          fill="#8c919a"
          fontFamily="var(--font-mono)"
          fontSize="9"
          letterSpacing="1.5"
        >
          REQUEST
        </text>
        <text
          x="300"
          y="288"
          textAnchor="middle"
          fill="#8c919a"
          fontFamily="var(--font-mono)"
          fontSize="9"
          letterSpacing="1.5"
        >
          ROUTER
        </text>
        <text
          x="300"
          y="319"
          textAnchor="middle"
          fill="#f8f8f3"
          fontFamily="var(--font-display)"
          fontWeight="700"
          fontSize="25"
        >
          404
        </text>
        <text
          x="522"
          y="340"
          textAnchor="middle"
          fill="#ff6847"
          fontFamily="var(--font-mono)"
          fontSize="9"
          letterSpacing="1.5"
        >
          UNRESOLVED
        </text>
      </svg>
      <p className="absolute inset-x-[16%] bottom-[12%] truncate border-t border-white/10 pt-4 text-center font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-telemetry-steel)]">
        {pathname}
      </p>
    </div>
  );
}
