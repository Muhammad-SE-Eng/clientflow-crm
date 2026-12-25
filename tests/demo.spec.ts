import { expect, test } from "@playwright/test";
test("guest browses only the isolated read-only workspace", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try Live Demo" }).click();
  await expect(page.getByText("Read-only demo")).toBeVisible();
  await expect(page.locator(".metrics")).toContainText("$53,900");
  await expect(page.locator(".metrics")).toContainText("$27,400");
  await expect(page.getByLabel("Quick create")).toHaveCount(0);
  await expect(page.locator("nav")).not.toContainText("Settings");
  await page.locator("nav").getByText("Contacts").click();
  await page.getByRole("link", { name: "Amina Shah", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Amina Shah", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await page.locator("nav").getByText("Sales Pipeline").click();
  await expect(page.locator("article")).toHaveCount(12);
  await expect(page.locator("article select")).toHaveCount(0);
  await page.locator("nav").getByText("Reports").click();
  await expect(page.getByText("Team performance")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/?demo=1#settings");
  await page.reload();
  await expect(page.getByText("Total contacts")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.getByRole("link", { name: "Exit demo" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  for (const method of ["POST", "PATCH", "DELETE"]) {
    expect(
      (
        await request.fetch("/api/demo/public/contacts", { method, data: {} })
      ).status(),
    ).toBe(403);
  }
  for (const r of [
    "public/audit",
    "public/invitations",
    "public/members",
    "other/contacts",
    "public/contacts/unknown",
  ])
    expect((await request.get("/api/demo/" + r)).status()).toBe(404);
  expect(
    (await request.get("/api/organizations/northstar-public-v1/meta")).status(),
  ).toBe(401);
});
