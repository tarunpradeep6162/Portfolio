import { Eyebrow } from "@/components/ui/Eyebrow";
import { Container } from "@/components/ui/Container";
import { site } from "@/content/site";

const REFRESH_SECONDS = 6 * 60 * 60;

type Repo = { stargazers_count: number; forks_count: number; pushed_at: string };

/**
 * Read on the server and cached, so visitors never spend GitHub's hourly
 * request allowance. Null means GitHub refused or failed - never a guess.
 */
async function getStats(): Promise<{ label: string; value: string }[] | null> {
  const api = `https://api.github.com/users/${site.github.split("/").pop()}`;
  const options = {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: REFRESH_SECONDS },
    signal: AbortSignal.timeout(8000),
  };
  try {
    const [userRes, reposRes] = await Promise.all([
      fetch(api, options),
      fetch(`${api}/repos?per_page=100&sort=pushed`, options),
    ]);
    if (!userRes.ok || !reposRes.ok) return null;
    const user: { public_repos: number; followers: number } = await userRes.json();
    const repos: Repo[] = await reposRes.json();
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
  } catch {
    return null;
  }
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
