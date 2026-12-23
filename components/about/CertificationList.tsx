import { isReady, type Certification } from "@/content/types";

/** Ledger style, not bordered cards - certifications are a record, not
    tiles to compare against skill badges or project cards elsewhere on
    the site (spec: avoid one container language used for everything). */
export function CertificationList({ items }: { items: Certification[] }) {
  return (
    <ul className="flex flex-col">
      {items.map((cert, index) => (
        <li
          key={cert.name}
          data-reveal
          className="grid grid-cols-[2rem_1fr] gap-3 border-t border-[var(--line)] py-4 last:border-b sm:grid-cols-[2.5rem_1fr_auto] sm:items-baseline"
        >
          <span className="font-mono text-[11px] text-[var(--accent-secondary)]">
            {String(index + 1).padStart(2, "0")}
          </span>
          <p className="font-display text-sm font-semibold tracking-[-0.02em] text-[var(--ink)]">
            {isReady(cert.issuerLink) ? (
              <a
                href={cert.issuerLink.value}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--line)] underline-offset-4 hover:decoration-[var(--accent)]"
              >
                {cert.name}
                <span className="sr-only"> (verify credential, opens in a new tab)</span>
              </a>
            ) : (
              cert.name
            )}
            {isReady(cert.credentialId) && (
              <span className="mt-1 block font-mono text-[11px] tracking-normal text-[var(--ink-muted)]">
                ID {cert.credentialId.value}
              </span>
            )}
          </p>
          {/* No issuer link/credential ID supplied yet for some entries: the
              control is simply omitted rather than announced (CONTENT_GAPS.md tracks it). */}
          {cert.completed && (
            <p className="col-start-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)] sm:col-start-auto">
              Completed {cert.completed}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
