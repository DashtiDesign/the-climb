import { test, expect, type Page } from "@playwright/test";

async function addTeam(host: Page, name: string) {
  await host.getByRole("button", { name: "Add team", exact: true }).click();
  await host.getByLabel("Team name").fill(name);
  await host.getByRole("button", { name: "Add team", exact: true }).click();
  await expect(host.getByRole("button", { name: "Edit " + name })).toBeVisible();
}

async function challenge(host: Page, tv: Page, die: number, tier: string) {
  await host.getByRole("button", { name: "Enter roll " + die, exact: true }).click();
  await expect(tv.locator(".show-challenge")).toContainText(tier);
  await host.getByRole("button", { name: "Start challenge", exact: true }).click();
  await expect(tv.locator(".tv-hud")).toContainText("Challenge");
}

test("two teams complete a three-color race with one host phone and a TV", async ({ browser }) => {
  const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const hostContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const tv = await tvContext.newPage();
  const host = await hostContext.newPage();
  const pageErrors: string[] = [];
  tv.on("pageerror", error => pageErrors.push(error.message));
  host.on("pageerror", error => pageErrors.push(error.message));
  try {
    await tv.goto("/tv?2d");
    const pair = tv.getByRole("link", { name: /Open host on this laptop/ });
    await expect(pair).toBeVisible();
    await host.goto((await pair.getAttribute("href"))!);
    await expect(host.getByRole("heading", {name:"Team lineup"})).toBeVisible();
    await expect(tv.getByText("Host connected")).toBeVisible();
    await addTeam(host,"Waves");
    await addTeam(host,"Comets");
    await expect(tv.locator(".show-standings")).toContainText("Comets");

    // Use ordinary host availability settings so the forfeit task is reproducible.
    await host.locator("summary").filter({hasText:"Forfeit decks"}).click();
    const redDeck = host.locator("details.host-deck").filter({has:host.locator("summary").filter({hasText:"Red deck"})});
    await redDeck.locator("summary").click();
    const cards = redDeck.locator("label");
    for (const card of await cards.all()) {
      if (!(await card.innerText()).includes("The Plank")) {
        const toggle = card.getByRole("checkbox");
        await toggle.click();
        await expect(toggle).not.toBeChecked();
      }
    }
    await host.getByRole("button",{name:"Start game",exact:true}).click();

    await challenge(host,tv,1,"Green");
    const title = await tv.locator(".show-challenge h1").innerText();
    await host.reload();
    await expect(host.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await tv.reload();
    await expect(tv.locator(".show-challenge h1")).toHaveText(title);
    await host.getByRole("button",{name:"Pass (+1)",exact:true}).click();
    await expect(tv.getByRole("heading",{name:"Turn complete"})).toBeVisible();
    await expect(tv.locator(".show-standings li").filter({hasText:"Waves"})).toContainText("Tile 2");
    await host.getByRole("button",{name:"Next team",exact:true}).click();

    await challenge(host,tv,2,"Yellow");
    await host.getByRole("button",{name:"Pass (+2)",exact:true}).click();
    await expect(tv.locator(".show-standings li").filter({hasText:"Comets"})).toContainText("Tile 4");
    await host.getByRole("button",{name:"Next team",exact:true}).click();

    // Waves lands on Red 5, then moves back to Yellow 2. Its card must still be Red.
    await challenge(host,tv,3,"Red");
    await host.getByRole("button",{name:"Fail (−3)",exact:true}).click();
    await host.getByRole("button",{name:"Draw card",exact:true}).click();
    await expect(tv.getByRole("heading",{name:"The Plank",exact:true})).toBeVisible();
    await expect(tv.locator(".show-standings li").filter({hasText:"Waves"})).toContainText("Tile 2");
    await host.reload();
    await expect(host.getByRole("heading",{name:"The Plank",exact:true})).toBeVisible();
    await host.getByLabel("The participant has agreed.").check();
    await host.getByRole("button",{name:"Complete forfeit",exact:true}).click();
    await host.getByRole("button",{name:"Next team",exact:true}).click();

    await expect(host.getByRole("heading",{name:"Enter the roll"})).toBeVisible();
    await host.locator("summary").filter({hasText:"Settings & recovery"}).click();
    await host.getByRole("combobox").selectOption({label:"Comets · space 4"});
    await host.getByLabel("New space").fill("47");
    await host.getByRole("button",{name:"Apply position"}).click();
    await host.getByRole("button",{name:"Enter roll 6",exact:true}).click();
    await expect(tv.getByRole("heading",{name:"Comets wins!"})).toBeVisible();
    await expect(tv.locator(".show-standings li").first()).toContainText("Finish");
    expect(pageErrors).toEqual([]);
  } finally { await hostContext.close(); await tvContext.close(); }
});

test("the 3D board falls back to the same six-biome room after WebGL context loss", async ({page}) => {
  await page.setViewportSize({width:960,height:540});
  await page.goto("/tv?quality=low");
  const canvas = page.getByRole("img",{name:/three-dimensional board/});
  await expect(canvas).toBeVisible({timeout:20_000});
  const code = await page.getByText(/^Room [A-Z2-9]{4}$/).innerText();
  await canvas.evaluate(el => {
    const gl = (el as HTMLCanvasElement).getContext("webgl2");
    const extension = gl?.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("WebGL context loss unavailable");
    extension.loseContext();
  });
  await expect(page.getByRole("img",{name:/Six-biome trail/})).toBeVisible();
  await expect(page.getByText(code,{exact:true})).toBeVisible();
});

test("board preflight animates forward and backward with the versioned contract",async ({page})=>{
  await page.goto("/world-check?quality=low");
  await page.getByRole("button",{name:"Test both directions"}).click();
  await expect(page.getByRole("status")).toContainText("returned to Meadows");
});

test("the TV follows the team into every biome through the host controls", async ({ browser }) => {
  const tv = await browser.newPage({viewport:{width:1280,height:720}});
  const host = await browser.newPage({viewport:{width:390,height:844}});
  try {
    await tv.goto("/tv?quality=low");
    const link = tv.getByRole("link",{name:/Open host on this laptop/});
    await expect(link).toBeVisible();
    await host.goto((await link.getAttribute("href"))!);
    await addTeam(host, "Explorers");
    await addTeam(host, "Rangers");
    await host.getByRole("button",{name:"Start game",exact:true}).click();
    await host.locator("summary").filter({hasText:"Settings & recovery"}).click();
    const canvas = tv.getByRole("img",{name:/three-dimensional board/});
    for (const [tile, id, name] of [
      [4,"MEADOWS","Meadows"], [12,"DESERT","Desert"], [20,"JUNGLE","Jungle"],
      [28,"SNOW","Frozen Peaks"], [36,"VOLCANO","Molten Lands"], [44,"SKY_KINGDOM","Sky Kingdom"],
    ] as const) {
      await host.getByLabel("New space").fill(String(tile));
      await host.getByRole("button",{name:"Apply position"}).click();
      await expect(tv.locator(".show-caption h2")).toHaveText(name);
      await expect.poll(async () => (await canvas.count())
        ? canvas.getAttribute("data-biome") : tv.locator(".board-fallback-tag").getAttribute("title", {timeout:300})
          .catch(() => "loading"), {message:"Camera follows the team into " + name}).toBe(id);
    }
    await host.getByRole("button",{name:"Enter roll 1",exact:true}).click();
    await host.getByRole("button",{name:"Skip without scoring",exact:true}).click();
    await expect(tv.getByRole("heading",{name:"Turn complete"})).toBeVisible();
    await expect(canvas).toHaveAttribute("data-biome","SKY_KINGDOM");
    await tv.reload();
    await expect(canvas).toHaveAttribute("data-biome","SKY_KINGDOM");
  } finally { await host.close(); await tv.close(); }
});
