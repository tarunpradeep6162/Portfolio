import Link from "next/link";
import { cn } from "@/lib/cn";

type ButtonBaseProps = {
  variant?: "primary" | "secondary";
  className?: string;
  children: React.ReactNode;
};

const base =
  "inline-flex min-h-12 items-center justify-center gap-3 px-7 py-3 font-mono text-[10px] uppercase tracking-[0.28em] transition-[background-color,border-color,color] duration-500 ease-[var(--ease-spine)] whitespace-nowrap active:translate-y-px relative";

const variants = {
  primary:
    "border border-[var(--color-cloud-linen)]/70 text-[var(--color-cloud-linen)] hover:border-[var(--color-cloud-linen)] hover:bg-[var(--color-cloud-linen)] hover:text-[var(--color-control-black)]",
  secondary:
    "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--color-cloud-linen)]/60 hover:text-[var(--color-cloud-linen)]",
};

export function Button({
  href,
  variant = "primary",
  className,
  children,
  ...rest
}: ButtonBaseProps & {
  href: string;
} & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  // Files (e.g. the résumé PDF) are plain links, not client-side routes.
  const isExternal = href.startsWith("http") || href.startsWith("mailto:") || /\.pdf$/i.test(href);
  const classes = cn(base, variants[variant], className);

  if (isExternal) {
    return (
      <a href={href} className={classes} data-magnetic {...rest}>
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={classes} data-magnetic {...rest}>
      {children}
    </Link>
  );
}
