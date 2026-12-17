import { ArrowDownRight, Download } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { HeroCopyReveal } from "./HeroCopyReveal";
import { InfrastructureObservatory } from "./InfrastructureObservatory";
import { ParallaxLayers } from "./ParallaxLayers";
import { HeroScrollScene } from "./HeroScrollScene";
import { KineticName } from "@/components/cinema/KineticName";
import { hero, resumeFile, site } from "@/content/site";

export function Hero() {
  return (
    <HeroScrollScene className="cinema-window control-grid relative overflow-hidden border-b border-[var(--line)] bg-[var(--color-control-black)]">
      <ParallaxLayers />

      <Container className="relative grid min-h-[calc(100svh-4.5rem)] items-center gap-12 py-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(30rem,1.1fr)] lg:gap-8 lg:py-16">
        <HeroCopyReveal>
          <div data-scene="copy" className="relative z-10 max-w-[46rem]">
            <p
              data-reveal
              className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.34em] text-[var(--ink-muted)] sm:text-[11px]"
            >
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              {hero.eyebrow}
            </p>

            <h1
              data-reveal
              className="mt-8 font-display text-name uppercase leading-[0.86] text-[var(--ink)]"
            >
              <KineticName lines={[{ text: "Tarun" }, { text: "Pradeep", className: "italic text-[var(--color-cloud-linen)]/80" }]} />
            </h1>

            <p
              data-reveal
              className="mt-10 max-w-xl font-display text-[clamp(1.75rem,1.2rem+1.8vw,3rem)] italic leading-[1.08] text-[var(--ink)]"
            >
              {hero.primaryLine}
            </p>
            <p
              data-reveal
              className="mt-5 max-w-[58ch] text-[0.98rem] leading-7 text-[var(--ink-muted)] sm:text-base"
            >
              {hero.supportingCopy}
            </p>

            <div data-reveal className="mt-10 flex flex-wrap items-center gap-4">
              <Button href={hero.primaryCta.href}>
                {hero.primaryCta.label} <ArrowDownRight size={16} aria-hidden />
              </Button>
              <Button href={hero.secondaryCta.href} variant="secondary">
                {hero.secondaryCta.label}
              </Button>
            </div>

            <div
              data-reveal
              className="mt-8 flex gap-7 font-mono text-[10px] uppercase tracking-[0.28em] text-[var(--ink-muted)]"
            >
              <ExternalLink href={site.github}>GitHub</ExternalLink>
              <ExternalLink href={site.linkedin}>LinkedIn</ExternalLink>
              {resumeFile.status === "ready" && (
                <a
                  href={resumeFile.value.href}
                  download={resumeFile.value.filename}
                  className="inline-flex items-center gap-1.5 underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--accent)] hover:decoration-[var(--accent)]"
                >
                  <Download size={12} aria-hidden /> Résumé PDF
                </a>
              )}
            </div>
          </div>
        </HeroCopyReveal>

        <div data-scene="orbit" className="relative -mx-10 -mb-20 -mt-6 min-w-0 sm:-mx-4 lg:m-0">
          <InfrastructureObservatory />
        </div>
      </Container>

      <div data-scene="stats" className="border-t border-[var(--line)] bg-black/15">
        <Container className="grid divide-y divide-[var(--line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            ["Role", "Cloud Engineer"],
            ["Focus", "Secure delivery · Reliability"],
            ["Base", site.location],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-5 py-4 sm:block sm:px-6 sm:first:pl-0"
            >
              <p className="font-mono text-[9px] uppercase tracking-[0.32em] text-[var(--ink-muted)]">
                {label}
              </p>
              <p className="mt-1.5 font-display text-lg text-[var(--ink)]">
                {value}
              </p>
            </div>
          ))}
        </Container>
      </div>
    </HeroScrollScene>
  );
}
