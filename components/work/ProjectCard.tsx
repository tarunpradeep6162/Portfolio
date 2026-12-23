import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Project } from "@/content/types";
import { ProjectCoverArt, getCoverArtVariant } from "./ProjectCoverArt";
import { cn } from "@/lib/cn";

export function ProjectCard({
  project,
  index = 0,
  className,
}: {
  project: Project;
  index?: number;
  className?: string;
}) {
  const href =
    project.kind === "flagship" ? `/work/${project.slug}` : undefined;

  const body = (
    <>
      {project.kind === "flagship" && (
        <div data-flip-cover className="relative overflow-hidden bg-[var(--color-control-black)]">
          {project.screenshot.status === "ready" ? (
            <Image
              src={project.screenshot.value.src}
              alt={project.screenshot.value.alt}
              width={1600}
              height={1000}
              sizes="(min-width: 1024px) 60vw, 100vw"
              // contain, not cover: evidence screenshots and diagrams must show
              // in full, framed on the dark panel, never cropped at the edges.
              className="aspect-[16/10] w-full bg-[var(--color-control-black)] object-contain p-3 transition-transform duration-700 ease-[var(--ease-spine)] group-hover:scale-[1.02] sm:p-4"
            />
          ) : (
            <ProjectCoverArt
              flow={project.flow}
              variant={getCoverArtVariant(project.slug)}
            />
          )}
          <span className="absolute left-4 top-4 border border-white/15 bg-black/35 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-white/65 backdrop-blur">
            System {String(index + 1).padStart(2, "0")}
          </span>
        </div>
      )}

      <div className="relative grid grid-cols-[1fr_auto] gap-4 border-t border-[var(--line)] pt-5 transition-all duration-300">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-secondary)]">
            {project.categories.join(" / ")}
          </p>
          <h3 className="mt-3 max-w-[28ch] font-display text-heading font-semibold leading-[1.05] tracking-[-0.045em] text-[var(--ink)] transition-colors duration-300 group-hover:text-[var(--accent)]">
            {project.title}
          </h3>
          <p className="mt-3 max-w-[58ch] text-sm leading-6 text-[var(--ink-muted)] transition-colors duration-300 group-hover:text-[var(--ink)]">
            {project.summary}
          </p>
        </div>
        {href && (
          <span className="project-card-arrow flex h-11 w-11 items-center justify-center border border-[var(--line)] text-[var(--ink)] transition-all duration-300 ease-[var(--ease-spine)] group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]">
            <ArrowUpRight size={17} aria-hidden />
          </span>
        )}
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={cn("project-card group block", className)}>
        {body}
      </Link>
    );
  }

  return <div className={className}>{body}</div>;
}
