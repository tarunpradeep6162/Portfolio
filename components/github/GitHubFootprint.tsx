import { Eyebrow } from "@/components/ui/Eyebrow";
import { Container } from "@/components/ui/Container";
import { getGitHubProfile } from "@/lib/github";

async function getStats(): Promise<{ label: string; value: string }[] | null> {
  const profile = await getGitHubProfile();
  if (!profile) return null;
  const { user, repos } = profile;
  const total = (key: "stargazers_count" | "forks_count") => repos.reduce((sum, repo) => sum + repo[key], 0);
  const counts: [string, number][] = [
    ["Public repositories", user.public_repos],
    ["Stars received", total("stargazers_count")],
    ["Forks", total("forks_count")],
    ["Followers", user.followers],
  ];
  const items = counts
    .filter(([, value]) => value > 0)
    .map(([label, value]) => ({ label, value: value.toLocaleString("en-GB") }));
  if (repos[0]) {
    items.push({
      label: "Last push",
      value: new Date(repos[0].pushed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    });
  }
  return items.length ? items : null;
}

/** The whole section, so it disappears cleanly when GitHub has no answer. */
export async function GitHubFootprint() {
  const items = await getStats();
  if (!items) return null;
  return (
    <section
      data-field="manual"
      className="manual-grid border-t border-[var(--line)] bg-[var(--surface)] py-16 text-[var(--ink)] sm:py-20"
    >
      <Container>
        <Eyebrow>GitHub footprint</Eyebrow>
        <dl className="mt-8 flex flex-wrap gap-x-14 gap-y-8 border-t border-[var(--line)] pt-8">
          {items.map((item) => (
            <div key={item.label} className="flex flex-col-reverse">
              <dt className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">{item.label}</dt>
              <dd className="font-display text-[2.4rem] leading-none">{item.value}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
