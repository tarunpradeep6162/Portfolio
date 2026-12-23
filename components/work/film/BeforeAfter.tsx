/**
 * The constraint a project started from and what shipped, side by side
 * (stacked on phones). Both are always readable in full: an earlier
 * draggable wipe hid part of each sentence behind the other.
 */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  return (
    <dl className="mt-12 grid border border-[var(--line)] bg-[var(--color-control-black)] text-[var(--color-cloud-linen)] sm:grid-cols-2">
      <div className="border-b border-[var(--line)] p-6 sm:border-b-0 sm:border-r sm:p-8">
        <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--color-telemetry-steel)]">Before</dt>
        <dd className="mt-3 font-display text-lg leading-snug text-[var(--color-telemetry-steel)] sm:text-xl">{before}</dd>
      </div>
      <div className="p-6 sm:p-8">
        <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--color-signal-lime)]">After</dt>
        <dd className="mt-3 font-display text-lg leading-snug sm:text-xl">{after}</dd>
      </div>
    </dl>
  );
}
