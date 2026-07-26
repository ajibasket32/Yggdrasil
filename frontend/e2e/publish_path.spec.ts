import { expect, test, type Page } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:8080";

const closeMenuIfOpen = async (page: Page) => {
  const closeButton = page.locator("button.menu-close-btn");
  if (await closeButton.isVisible().catch(() => false)) {
    await closeButton.click();
  }
};

const travelTo = async (page: Page, locationName: string) => {
  await closeMenuIfOpen(page);
  await page.getByRole("button", { name: "Travel" }).click();
  await page
    .locator("article")
    .filter({ hasText: locationName })
    .getByRole("button", { name: "Travel here" })
    .click();
  await expect(
    page.locator(".hud-overlay").getByText(locationName),
  ).toBeVisible({ timeout: 15000 });
};

const attackUntilVictory = async (page: Page) => {
  const victory = page.getByText(/Victory!/);
  const attack = page.getByRole("button", { name: "Attack" });
  for (let round = 0; round < 15; round += 1) {
    if (await victory.isVisible().catch(() => false)) return;
    if (await attack.isEnabled().catch(() => false)) await attack.click();
    await page.waitForTimeout(600);
  }
};

test("new player publish path: guided quest arc to Greenwood", async ({
  page,
}) => {
  test.setTimeout(120000);

  await page.goto(`${baseUrl}/?audit=1`);
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByLabel("Character name").fill("Publish Path");
  await page.getByLabel("Starting job").selectOption({ label: "Warrior" });
  await page.getByRole("button", { name: "Create character" }).click();

  // Intro framing appears after creation.
  await expect(page.getByText(/Valeris City stirs at dawn/)).toBeVisible({
    timeout: 15000,
  });

  // A level-1 quest is acceptable in the starting city.
  await page.getByRole("button", { name: "Quests" }).click();
  const errand = page
    .locator("article")
    .filter({ hasText: "The Frontier Errand" });
  await expect(errand).toBeVisible();
  await errand.getByRole("button", { name: "Accept quest" }).click();
  await expect(errand.getByText("ACTIVE")).toBeVisible();

  // First combat is one hop from the start.
  await travelTo(page, "Valeris Outskirts");
  await page.getByRole("button", { name: "Encounters" }).click();
  const roadSlime = page
    .locator("article")
    .filter({ hasText: "Slime on the Road" });
  await expect(roadSlime).toBeVisible();
  await roadSlime.getByRole("button", { name: "Begin combat" }).click();
  await attackUntilVictory(page);
  await expect(page.getByText(/Victory!/)).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Travel" })).toBeVisible({
    timeout: 15000,
  });

  // Helping Marcus progresses the errand.
  await page.getByRole("button", { name: "Quests" }).click();
  const marcus = page
    .locator("article.grid-card")
    .filter({ hasText: "Captain Marcus" });
  await expect(marcus).toBeVisible();
  await marcus.getByRole("button", { name: "Offer help" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  // Reaching Greenwood completes the objectives; rewards can be claimed.
  await travelTo(page, "Greenwood Verge");
  await page.getByRole("button", { name: "Quests" }).click();
  const errandDone = page
    .locator("article")
    .filter({ hasText: "The Frontier Errand" });
  await errandDone.getByRole("button", { name: "Claim rewards" }).click();
  await expect(errandDone.getByText("COMPLETED")).toBeVisible({
    timeout: 15000,
  });

  // A potion can be used outside combat from the status menu.
  await closeMenuIfOpen(page);
  await page.getByRole("button", { name: "Status" }).click();
  await page.getByRole("button", { name: "Use" }).first().click();
  await expect(page.getByText(/Recovered \d+ HP/)).toBeVisible({
    timeout: 15000,
  });
});
