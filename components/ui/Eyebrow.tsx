import { cn } from "@/lib/cn";

export function Eyebrow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.32em] text-[var(--ink-muted)]",
        className,
      )}
    >
      <span aria-hidden className="h-px w-10 bg-[var(--accent)]" />
      <span>{children}</span>
    </p>
  );
}
