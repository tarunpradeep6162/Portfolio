import { blogPosts, type BlogPost } from "@/content/blog";
import { getGitHubProfile, type GitHubProfile } from "@/lib/github";
import type { VisitorContext } from "./protocol";

/**
 * Facts looked up for one question, added to that question rather than to
 * the fixed system prompt: today's date, the full article being discussed,
 * and Tarun's current public GitHub activity.
 */
export interface LiveContext {
  text: string;
  /** What was looked up, shown to the visitor while the answer is prepared. */
  steps: string[];
}

const ABOUT_GITHUB = /\b(git ?hub|repos?|repositor(y|ies)|commits?|pushed|open[- ]source|recent(ly)? (work|project|activity)|latest (work|project|code)|working on)\b/i;
const MAX_ARTICLE_CHARS = 9000;
const MAX_REPOS = 12;

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/** The article on screen, or one the question clearly names. */
export function articleFor(question: string, path: string): BlogPost | null {
  const open = blogPosts.find((post) => path === `/blog/${post.slug}`);
  if (open) return open;
  // A pasted job description may say "written" or "post"; it isn't about an article.
  if (question.length > 300 || !/\b(article|blog|post|write-?up|wrote|written)\b/i.test(question)) return null;
  const asked = words(question);
  let best: { post: BlogPost; hits: number } | null = null;
  for (const post of blogPosts) {
    const hits = [...words(`${post.title} ${post.tags.join(" ")}`)].filter((word) => asked.has(word)).length;
    if (hits > (best?.hits ?? 0)) best = { post, hits };
  }
  return best?.post ?? null;
}

export function describeGitHub({ user, repos }: GitHubProfile): string {
  const own = repos.filter((repo) => !repo.fork).slice(0, MAX_REPOS);
  return [
    `Live from GitHub (at most six hours old). Public repositories: ${user.public_repos}. Most recently updated of his own:`,
    ...own.map((repo) =>
      [
        `- [${repo.name}](${repo.html_url})`,
        `last push ${repo.pushed_at.slice(0, 10)}`,
        repo.language,
        repo.description?.slice(0, 160),
      ]
        .filter(Boolean)
        .join("; "),
    ),
  ].join("\n");
}

export async function gatherLiveContext(
  question: string,
  context: VisitorContext,
  now = new Date(),
): Promise<LiveContext> {
  const parts = [`Today's date: ${now.toISOString().slice(0, 10)}`];
  const steps: string[] = [];

  const article = articleFor(question, context.path);
  if (article) {
    steps.push("Reading the article");
    parts.push(
      `Full text of the article "${article.title}" (/blog/${article.slug}):\n${article.content.trim().slice(0, MAX_ARTICLE_CHARS)}`,
    );
  }

  if (ABOUT_GITHUB.test(question)) {
    const profile = await getGitHubProfile(3000);
    if (profile) {
      steps.push("Checking his GitHub");
      parts.push(describeGitHub(profile));
    } else {
      parts.push("GitHub could not be reached just now, so his latest repository activity is unknown.");
    }
  }

  return { text: `<live_context>\n${parts.join("\n\n")}\n</live_context>`, steps };
}
