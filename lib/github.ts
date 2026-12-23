import { site } from "@/content/site";

export interface GitHubRepo {
  name: string;
  description: string | null;
  language: string | null;
  fork: boolean;
  html_url: string;
  stargazers_count: number;
  forks_count: number;
  pushed_at: string;
}

export interface GitHubProfile {
  user: { public_repos: number; followers: number };
  /** Most recently pushed first. */
  repos: GitHubRepo[];
}

const REFRESH_SECONDS = 6 * 60 * 60;

/**
 * Read on the server and cached, so visitors never spend GitHub's hourly
 * request allowance. Null means GitHub refused or failed - never a guess.
 */
export async function getGitHubProfile(timeoutMs = 8000): Promise<GitHubProfile | null> {
  const api = `https://api.github.com/users/${site.github.split("/").pop()}`;
  const options = {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: REFRESH_SECONDS },
    signal: AbortSignal.timeout(timeoutMs),
  };
  try {
    const [userRes, reposRes] = await Promise.all([
      fetch(api, options),
      fetch(`${api}/repos?per_page=100&sort=pushed`, options),
    ]);
    if (!userRes.ok || !reposRes.ok) return null;
    return { user: await userRes.json(), repos: await reposRes.json() };
  } catch {
    return null;
  }
}
