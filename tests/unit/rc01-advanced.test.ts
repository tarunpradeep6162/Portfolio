import { describe, it, expect } from "vitest";
import { blogPosts } from "@/content/blog";
import { articleFor, describeGitHub, gatherLiveContext } from "@/lib/rc01/liveContext";
import { createTrailerFilter } from "@/lib/rc01/trailer";
import { isSpeakable } from "@/lib/rc01/text";

function run(answer: string, size: number) {
  const filter = createTrailerFilter();
  let text = "";
  for (let i = 0; i < answer.length; i += size) text += filter.push(answer.slice(i, i + size));
  const end = filter.end();
  return { ...end, text: text + end.text };
}

describe("the action line", () => {
  const line = '@@RC01 {"actions":[{"type":"copy_email"},{"type":"explode"}],"followups":["Where is he based?", 7]}';

  it("is never shown, however the stream is cut up", () => {
    for (let size = 1; size < 40; size++) {
      expect(run(`Copied.\n\n${line}`, size)).toEqual({
        text: "Copied.",
        actions: [{ type: "copy_email" }],
        followups: ["Where is he based?"],
      });
    }
  });

  it("is still found inside a code fence", () => {
    const result = run(`Copied.\n\`\`\`json\n${line}\n\`\`\``, 3);
    expect(result.text).toBe("Copied.");
    expect(result.actions).toHaveLength(1);
  });

  it("leaves ordinary text alone, including code fences and @ signs", () => {
    const plain = "Mail me @ home:\n\n```bash\necho @@R\n```\n";
    for (const size of [1, 4, 100]) expect(run(plain, size)).toEqual({ text: plain, actions: [], followups: [] });
  });

  it("does nothing when it is cut off or malformed", () => {
    expect(run('Hi. @@RC01 {"actions":[{"type":"navi', 5)).toEqual({ text: "Hi.", actions: [], followups: [] });
  });
});

describe("live context", () => {
  const context = { path: "/", section: null, audience: null, dwellSeconds: 0, returningVisitor: false };
  const post = blogPosts[0];

  it("reads the article on screen in full", async () => {
    const live = await gatherLiveContext("Summarise this", { ...context, path: `/blog/${post.slug}` }, new Date("2026-12-23"));
    expect(live.text).toContain("Today's date: 2026-12-23");
    expect(live.text).toContain(post.content.trim().slice(0, 200));
    expect(live.steps).toEqual(["Reading the article"]);
  });

  it("finds an article by subject, and none for unrelated questions", () => {
    expect(articleFor(`What does the article about ${post.title} say?`, "/")?.slug).toBe(post.slug);
    expect(articleFor("What is Docker?", "/")).toBeNull();
    expect(articleFor(`Jenkins and SonarQube role, good written communication. ${"Requirements. ".repeat(30)}`, "/")).toBeNull();
  });

  it("lists only his own repositories", () => {
    const repo = { description: null, language: "HCL", html_url: "https://github.com/x/y", stargazers_count: 0, forks_count: 0, pushed_at: "2026-12-01T00:00:00Z" };
    const text = describeGitHub({
      user: { public_repos: 2, followers: 0 },
      repos: [{ ...repo, name: "own", fork: false }, { ...repo, name: "copied", fork: true }],
    });
    expect(text).toContain("[own](https://github.com/x/y); last push 2026-12-01; HCL");
    expect(text).not.toContain("copied");
  });
});

it("does not read other scripts aloud in an English voice", () => {
  expect(isSpeakable("Tarun works with AWS.")).toBe(true);
  expect(isSpeakable("தருண் ஒரு கிளவுட் பொறியாளர்")).toBe(false);
});
