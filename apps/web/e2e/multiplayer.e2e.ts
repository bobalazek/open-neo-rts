import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const app = fileURLToPath(new URL("..", import.meta.url));
test.beforeAll(() => {
  execFileSync("bun", ["./build.ts"], { cwd: app });
});

async function startHost(peer?: URL) {
  const host = spawn("bun", ["../server/src/index.ts", ...(peer ? ["--peer", peer.host] : [])], {
    cwd: app,
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const [line] = await Promise.race([
      once(host.stdout, "data"),
      once(host, "exit").then(() => {
        throw new Error("Game host stopped before listening");
      }),
    ]);
    const url = new URL(
      String(line)
        .trim()
        .replace(/^Multiplayer: /, ""),
    );
    return { url, stop: () => host.kill() };
  } catch (error) {
    host.kill();
    throw error;
  }
}

test("two browsers join a private LAN game, train, reconnect and finish", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(150_000);
  const guest = await browser.newPage();
  const host = await startHost();
  const errors: string[] = [];
  for (const player of [page, guest]) player.on("pageerror", (error) => errors.push(error.message));
  try {
    const { url } = host;
    await page.goto(url.origin);
    await expect(page.locator("#game")).toHaveAttribute("data-menu", "ready", { timeout: 30000 });
    await page.getByRole("button", { name: "Multiplayer", exact: true }).press("Enter");
    const mismatch = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const ws = new WebSocket("/rooms");
          ws.onopen = () => ws.send(JSON.stringify({ type: "hello", version: -1 }));
          ws.onclose = (event) => resolve(event.reason);
        }),
    );
    expect(mismatch).toBe("version");
    await page.getByLabel("Commander name").fill("Blue");
    await page.getByRole("button", { name: "Create private room" }).click();
    const invite = page.getByLabel("Invite link");
    await expect(invite).toHaveValue(/\/lobby\/[A-Z2-9]{6}$/);
    await guest.goto(await invite.inputValue());
    await guest.getByLabel("Commander name").fill("Red");
    await expect(guest.locator("[data-rooms]")).toContainText("No open rooms");
    await guest.getByRole("button", { name: "Join room" }).click();
    await expect(page.getByRole("list")).toContainText("Red");
    await expect(guest.getByRole("list")).toContainText("Red · You · Team 2");
    const start = page.getByRole("button", { name: "Start match", exact: true });
    await expect(start).toBeDisabled();
    await expect(guest.getByRole("button", { name: "Start match" })).toHaveCount(0);
    for (const player of [page, guest])
      await player.getByRole("button", { name: "Ready", exact: true }).click();
    await start.click();
    await expect(guest.locator("[data-start-status]")).toContainText("Match starts in");
    await guest.getByRole("button", { name: "Cancel ready" }).click();
    await expect(page.locator("[data-start-status]")).toContainText("Choose Ready");
    await expect(start).toBeDisabled();
    await guest.getByRole("button", { name: "Ready", exact: true }).click();
    await start.click();
    for (const player of [page, guest])
      await expect(player.locator("#game")).toHaveAttribute("data-session", "ready", {
        timeout: 60_000,
      });
    for (const player of [page, guest]) {
      await expect(player.locator("#game")).toHaveAttribute("data-tick", /^[1-9]\d*$/, {
        timeout: 15_000,
      });
      await expect(player.locator("[data-pause]")).toHaveCount(0);
    }
    await guest.bringToFront();
    await guest.locator("#game").focus();
    await guest.keyboard.press("Comma");
    const train = guest.locator(
      '[data-definition="core.unit:eastern-collective/field-technician"]',
    );
    await expect(train).toBeEnabled();
    await train.press("Enter");
    await expect(guest.locator("[data-credits]")).toHaveText("Credits 4550");
    await expect(page.locator("[data-credits]")).toHaveText("Credits 5000");
    await guest.screenshot({ path: info.outputPath("match.png") });
    await guest.reload();
    await expect(page.locator("[data-lan-notice]")).toContainText("Opponent disconnected");
    await guest.getByRole("button", { name: "Rejoin match" }).click();
    await expect(guest.locator("[data-credits]")).toHaveText("Credits 4550", { timeout: 30_000 });
    await expect(page.locator("[data-lan-notice]")).toBeEmpty();
    guest.once("dialog", (dialog) => dialog.accept());
    await guest.getByRole("button", { name: "Surrender", exact: true }).press("Enter");
    await expect(guest.getByRole("dialog", { name: "Defeat", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Victory", exact: true })).toBeVisible();
    await page.goto(url.href);
    await guest.goto(url.href);
    await page.getByLabel("Commander name").fill("Blue");
    await page.getByRole("button", { name: "Create listed room" }).click();
    await guest.getByRole("button", { name: /Join Blue/ }).click();
    await expect(guest.getByRole("list")).toContainText("Blue");
    const originalInvite = await guest.getByLabel("Invite link").inputValue();
    for (const player of [page, guest])
      await player.getByRole("button", { name: "Ready", exact: true }).click();
    await start.click();
    await expect(guest.locator("[data-start-status]")).toContainText("Match starts in");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(guest.getByRole("list")).toContainText("You · Team 1 · Room host");
    await expect(guest.getByLabel("Invite link")).toHaveValue(originalInvite);
    await expect(guest.getByRole("button", { name: "Start match" })).toBeDisabled();
    await expect(guest.getByRole("button", { name: "Ready", exact: true })).toBeDisabled();
    await page.goto(originalInvite);
    await page.getByRole("button", { name: "Join room" }).click();
    await expect(guest.getByRole("button", { name: "Ready", exact: true })).toBeEnabled();
    await expect(guest.getByRole("button", { name: "Start match" })).toBeDisabled();
    expect(errors).toEqual([]);
  } finally {
    host.stop();
    await guest.close();
  }
});

test("the directory lists only open games and sends players to the correct host", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  const player = await browser.newPage();
  const remote = await startHost();
  let directory: Awaited<ReturnType<typeof startHost>> | undefined;
  try {
    await player.goto(remote.url.href);
    await player.getByLabel("Commander name").fill("Private");
    await player.getByRole("button", { name: "Create private room" }).click();
    await expect(player.getByLabel("Invite link")).toBeVisible();
    directory = await startHost(remote.url);
    await page.goto(directory.url.href);
    const hosts = page.locator("[data-hosts]");
    await expect(hosts).toContainText(remote.url.host);
    await expect(hosts).toContainText("Online · No open rooms");
    await expect(hosts.getByRole("link", { name: "Open host" })).toHaveAttribute(
      "href",
      remote.url.href,
    );
    await expect(hosts).not.toContainText("Private");
    await player.goto(remote.url.href);
    await player.getByLabel("Commander name").fill("Blue");
    await player.getByRole("button", { name: "Create listed room" }).click();
    await expect(player.getByLabel("Invite link")).toBeVisible();
    const invite = await player.getByLabel("Invite link").inputValue();
    const link = hosts.getByRole("link", { name: /Open Blue/ });
    await expect(link).toHaveAttribute("href", invite, { timeout: 12_000 });
    await page.screenshot({ path: info.outputPath("directory.png") });
    const local = await page.request.get(new URL("/rooms/list", directory.url).href);
    expect((await local.json()).rooms).toEqual([]);
    await link.click();
    await expect(page).toHaveURL(invite);
    await page.getByLabel("Commander name").fill("Red");
    await page.getByRole("button", { name: "Join room" }).click();
    await expect(player.getByRole("list")).toContainText("Red");
    const full = await page.request.get(new URL("/rooms/list", remote.url).href);
    expect((await full.json()).rooms).toEqual([]);
    await page.goto(directory.url.href);
    await expect(player.getByRole("list")).toContainText("Waiting for opponent");
    await expect(link).toHaveAttribute("href", invite, { timeout: 12_000 });
    remote.stop();
    await expect(hosts).toContainText("Host unavailable", { timeout: 12_000 });
    await expect(hosts.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Create private room" })).toBeEnabled();
  } finally {
    directory?.stop();
    remote.stop();
    await player.close();
  }
});
