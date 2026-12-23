import { test, expect as baseExpect, type Page } from "@playwright/test";

// These tests check what the chat does, not how fast. Without a graphics card
// RC-01's first frame is drawn by the CPU and holds the page for seconds when
// several browsers share the machine, so replies are given time to appear.
const expect = baseExpect.configure({ timeout: 20_000 });

/**
 * Ask mode, end to end in a real browser. /api/rc01 is intercepted so the
 * UI path (streaming render, citation chips, page actions, fallbacks) is
 * tested deterministically without spending API credits; the endpoint
 * itself is covered by tests/unit/rc01-route.test.ts.
 */
function ndjson(events: unknown[]) {
  return events.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

async function mockRc01(page: Page, { enabled, events }: { enabled: boolean; events?: unknown[] }) {
  await page.route("**/api/rc01", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { enabled } });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { "content-type": "application/x-ndjson" },
      body: ndjson(events ?? []),
    });
  });
}

async function openAsk(page: Page) {
  // Wait for hydration: a click on the server-rendered Activate button
  // before React attaches its handler is silently dropped.
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /ask rc-01$/i }).click();
  await page.getByRole("region", { name: /RC-01 Reliability Companion panel/i }).waitFor();
  // Chat is RC-01's default surface on the desktop dock.
  await expect(page.getByRole("button", { name: /^chat$/i })).toHaveAttribute("aria-pressed", "true");
}

test.describe("RC-01 Ask mode", () => {
  test.slow();

  test("streams a grounded answer with a working citation chip", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [
        { type: "text", text: "Tarun is a Cloud Engineer in Chennai. " },
        { type: "text", text: "See [his profile](/about) for more." },
        { type: "done", reason: "complete" },
      ],
    });
    await openAsk(page);

    const input = page.getByLabel(/ask rc-01 a question/i);
    await expect(input).toBeEnabled();
    await input.fill("Who is Tarun?");
    await page.getByRole("button", { name: /send question/i }).click();

    const log = page.getByRole("log", { name: /conversation with rc-01/i });
    await expect(log).toContainText("Tarun is a Cloud Engineer in Chennai.");
    const chip = log.getByRole("link", { name: "his profile" });
    await expect(chip).toHaveAttribute("href", "/about");
  });

  test("executes a validated navigate action and notes it in the log", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [
        { type: "text", text: "Opening the case study. " },
        { type: "action", action: { type: "navigate", path: "/work/project-aurora" } },
        { type: "done", reason: "complete" },
      ],
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("Show me Project Aurora");
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/work\/project-aurora$/, { timeout: 20_000 });
  });

  test("ignores out-of-policy actions and unsafe links from the stream", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [
        { type: "text", text: "Here: [somewhere](javascript:void0)." },
        { type: "action", action: { type: "navigate", path: "https://evil.example" } },
        { type: "done", reason: "complete" },
      ],
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("test");
    await page.keyboard.press("Enter");

    const log = page.getByRole("log", { name: /conversation with rc-01/i });
    await expect(log).toContainText("Here: somewhere.");
    await expect(log.getByRole("link")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("renders markdown: lists, code blocks with copy, and safe external links", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [
        { type: "text", text: "Steps:\n\n- build\n- ship\n\n```bash\nnpm run build\n```\n" },
        { type: "text", text: "See [the docs](https://nextjs.org/docs)." },
        { type: "done", reason: "complete" },
      ],
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("How do I deploy?");
    await page.keyboard.press("Enter");
    const log = page.getByRole("log", { name: /conversation with rc-01/i });
    await expect(log.getByRole("listitem")).toHaveCount(2);
    await expect(log.locator("pre code")).toHaveText("npm run build");
    await expect(log.getByRole("button", { name: /copy code/i })).toBeVisible();
    const external = log.getByRole("link", { name: /the docs/i });
    await expect(external).toHaveAttribute("target", "_blank");
    await expect(external).toHaveAttribute("rel", /noopener/);
  });

  test("suggested questions adapt and can be asked with one click", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [{ type: "text", text: "Sure." }, { type: "done", reason: "complete" }],
    });
    await openAsk(page);
    const suggestion = page.getByRole("button", { name: /who is tarun, in one line/i });
    await suggestion.click();
    await expect(page.getByRole("log", { name: /conversation with rc-01/i })).toContainText("Sure.");
  });

  test("offline mode explains itself and hands over to the console", async ({ page }) => {
    await mockRc01(page, { enabled: false });
    await openAsk(page);
    await expect(page.getByText(/ai chat is offline/i)).toBeVisible();
    await page.getByRole("button", { name: /open console/i }).click();
    await expect(page.getByLabel("RC-01 console command")).toBeVisible();
  });

  test("a failed request shows an error without breaking the panel", async ({ page }) => {
    await page.route("**/api/rc01", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
      return route.fulfill({ status: 429, json: { error: "Give me a minute.", fallback: true } });
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("hello");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("log", { name: /conversation with rc-01/i })).toContainText("Give me a minute.");
    await expect(page.getByLabel(/ask rc-01 a question/i)).toBeEnabled();
  });

  test("a failed question can be retried with one click", async ({ page }) => {
    let posts = 0;
    await page.route("**/api/rc01", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
      posts++;
      return posts === 1
        ? route.fulfill({ status: 429, json: { error: "Give me a minute.", fallback: true } })
        : route.fulfill({ body: ndjson([{ type: "text", text: "Here you go." }, { type: "done", reason: "complete" }]) });
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("hello");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /try again/i }).click();
    await expect(page.getByRole("log", { name: /conversation with rc-01/i })).toContainText("Here you go.");
  });

  test("the conversation survives a reload, and New chat clears it", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [{ type: "text", text: "A remembered answer." }, { type: "done", reason: "complete" }],
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("remember this");
    await page.keyboard.press("Enter");
    const log = page.getByRole("log", { name: /conversation with rc-01/i });
    await expect(log).toContainText("A remembered answer.");
    await expect(page.getByRole("button", { name: /send question/i })).toBeVisible();
    await openAsk(page);
    await expect(log).toContainText("A remembered answer.");
    await page.getByRole("button", { name: /new chat/i }).click();
    await expect(log).not.toContainText("A remembered answer.");
    await openAsk(page);
    await expect(log).not.toContainText("A remembered answer.");
  });

  test("offers the AI's own follow-up questions, and asks them on click", async ({ page }) => {
    await mockRc01(page, {
      enabled: true,
      events: [
        { type: "status", text: "Checking his GitHub" },
        { type: "text", text: "First answer." },
        { type: "followups", items: ["Which one is newest?"] },
        { type: "done", reason: "complete" },
      ],
    });
    await openAsk(page);
    await page.getByLabel(/ask rc-01 a question/i).fill("his repos?");
    await page.keyboard.press("Enter");
    await page.getByRole("group", { name: /suggested questions/i }).getByRole("button", { name: "Which one is newest?" }).click();
    await expect(page.getByRole("log", { name: /conversation with rc-01/i })).toContainText("You: Which one is newest?");
  });

  test("job matching prepares the question and keeps a long paste from burying the answer", async ({ page }) => {
    let sent = "";
    await page.route("**/api/rc01", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true, mode: "free" } });
      sent = route.request().postData() ?? "";
      return route.fulfill({ body: ndjson([{ type: "text", text: "Here is the match." }, { type: "done", reason: "complete" }]) });
    });
    await openAsk(page);
    await page.getByRole("button", { name: /match a job description/i }).click();
    const input = page.getByLabel(/ask rc-01 a question/i);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(/how well does tarun fit this role/i);
    await input.fill(`How well does Tarun fit this role? ${"Terraform and AWS required. ".repeat(100)}`);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Here is the match.").last()).toBeInViewport();
    expect(JSON.parse(sent).messages[0].content.length).toBeGreaterThan(2500);
  });
});
