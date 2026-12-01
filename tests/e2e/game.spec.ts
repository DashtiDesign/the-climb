import { test, expect, type Browser, type Page } from "@playwright/test";

const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };

async function setupRoom(browser: Browser) {
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  await tv.goto("/tv?2d");
  const label = await tv.locator(".code-tiles").getAttribute("aria-label", { timeout: 15_000 });
  const code = label!.replace("room code ", "").trim();
  expect(code).toMatch(/^[A-Z0-9]{4}$/);

  const phones: Page[] = [];
  const names = ["Ana", "Bo", "Cy"];
  const colors = ["Lime", "Flame", "Gold"];
  for (let i = 0; i < 3; i++) {
    const ctx = await browser.newContext(PHONE);
    const p = await ctx.newPage();
    await p.goto(`/join/${code}`);
    await p.getByPlaceholder("1 to 16 characters").fill(names[i]);
    await p.getByRole("button", { name: new RegExp(`^${colors[i]} `) }).click();
    await p.getByRole("button", { name: "Join", exact: true }).click();
    await p.getByRole("button", { name: "Tap when ready" }).click();
    await expect(p.getByRole("button", { name: "✓ Ready" })).toBeVisible();
    phones.push(p);
  }
  await expect(tv.locator(".seat .name", { hasText: "👑 Ana" })).toBeVisible();
  return { tv, phones, host: phones[0] };
}

async function activePhone(phones: Page[], tv?: Page): Promise<Page | null> {
  for (let i = 0; i < 60; i++) {
    for (const p of phones) if (await p.getByRole("button", { name: "Roll", exact: true }).isVisible()) return p;
    if (tv && (await tv.getByText(/wins!/).isVisible())) return null;
    await phones[0].waitForTimeout(250);
  }
  throw new Error("no active phone");
}

async function hostDebug(host: Page, action: string) {
  await host.getByRole("button", { name: /Host controls/ }).click();
  if (await host.getByRole("button", { name: "Show debug tools" }).isVisible()) await host.getByRole("button", { name: "Show debug tools" }).click();
  await host.getByRole("button", { name: action }).click();
  await host.getByRole("button", { name: /^My game/ }).click();
}

test("join three phones, play a success turn and a Red failure turn with a forfeit", async ({ browser }) => {
  const { tv, phones, host } = await setupRoom(browser);

  await host.getByRole("button", { name: "Start game" }).click();
  await expect(tv.getByText("Turn order")).toBeVisible();

  // Turn 1: success
  let p = (await activePhone(phones))!;
  await p.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(p.getByRole("button", { name: "Start", exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(tv.getByText(/Waiting for .* to tap Start/)).toBeVisible();
  await hostDebug(host, "Force success");
  await expect(tv.getByText("Success!")).toBeVisible();
  await expect(tv.locator(".side .banner").getByText(/'s turn|, roll!/)).toBeVisible({ timeout: 10_000 });

  // Turn 2: forced Red tile and failure -> Red forfeit -> host Done
  await hostDebug(host, "Next tile Red");
  p = (await activePhone(phones))!;
  await p.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(p.getByRole("button", { name: "Start", exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(tv.locator(".badge-red").first()).toBeVisible();
  await hostDebug(host, "Force failure");
  await expect(tv.getByText("Failed!")).toBeVisible();
  await expect(tv.locator(".forfeit-card.red")).toBeVisible({ timeout: 10_000 });
  const agree = p.getByRole("button", { name: "I agree" });
  if (await agree.isVisible()) await agree.click();
  else await p.getByRole("button", { name: "Accept" }).click();
  await expect(tv.getByText("The host taps Done when it's complete.")).toBeVisible();
  await host.getByRole("button", { name: "✓ Forfeit done" }).click();
  await expect(tv.locator(".side .banner").getByText(/'s turn|, roll!/)).toBeVisible({ timeout: 10_000 });
});

test("a phone refresh restores the same player", async ({ browser }) => {
  const { tv, phones } = await setupRoom(browser);
  const p = phones[1];
  await p.reload();
  await expect(p.getByText("You're in, Bo!")).toBeVisible({ timeout: 10_000 });
  await expect(p.getByRole("button", { name: "✓ Ready" })).toBeVisible();
  await expect(tv.locator(".seat", { hasText: "Bo" })).toHaveCSS("opacity", "1");
});

test("reaches the winner screen", async ({ browser }) => {
  const { tv, phones, host } = await setupRoom(browser);
  await host.getByRole("button", { name: "Start game" }).click();
  await activePhone(phones);
  await hostDebug(host, "Everyone to tile 18");
  for (let turn = 0; turn < 15; turn++) {
    const p = await activePhone(phones, tv);
    if (!p) break;
    await p.getByRole("button", { name: "Roll", exact: true }).click();
    await expect(p.getByRole("button", { name: "Start", exact: true })).toBeVisible({ timeout: 15_000 });
    await hostDebug(host, "Force success");
    await expect(tv.getByText("Success!")).toBeVisible();
  }
  await expect(tv.getByText(/wins!/)).toBeVisible();
  await expect(host.getByRole("button", { name: "Play again" })).toBeVisible();
});
