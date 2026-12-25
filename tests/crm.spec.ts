import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("API rejects unauthenticated and cross-origin requests", async ({
  request,
}) => {
  expect((await request.get("/api/organizations")).status()).toBe(401);
  expect(
    (
      await request.post("/api/register", {
        data: {},
        headers: { Origin: "https://untrusted.example" },
      })
    ).status(),
  ).toBe(403);
});
test("sales lifecycle and workspace navigation", async ({ page: p }) => {
  const email = randomUUID() + "@qa.example",
    password = randomUUID();
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.text().includes("Content Security Policy")) errors.push(m.text());
  });
  const button = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const link = (name: string) =>
    p.getByRole("link", { name, exact: true }).first().click();
  const fill = (name: string, value: string) =>
    p.locator('[name="' + name + '"]').fill(value);
  const nav = (name: string) =>
    p.locator("nav").getByText(name, { exact: true }).click();
  const save = async (kind: string) => {
    await button("Save " + kind);
    await expect(p.getByRole("dialog")).toHaveCount(0);
  };
  await p.goto("/");
  await button("Create account");
  await fill("name", "Taylor");
  await fill("organization", "Orbit");
  await fill("email", email);
  await fill("password", password);
  await p.locator("form button.primary").click();
  await expect(p.getByText("Total contacts")).toBeVisible();
  await button("Sign out");
  await fill("email", email);
  await fill("password", password);
  await button("Sign in");
  await nav("Companies");
  await button("New company");
  await fill("name", "Pine");
  await save("company");
  await link("Pine");
  await button("Edit");
  await fill("industry", "Design");
  await save("company");
  await expect(p.getByText("Design")).toBeVisible();
  await nav("Contacts");
  await button("New contact");
  await fill("firstName", "Kim");
  await fill("lastName", "Reed");
  await p.locator("[name=companyId]").selectOption({ label: "Pine" });
  await save("contact");
  await link("Kim Reed");
  await button("Edit");
  await fill("lastName", "Wren");
  await save("contact");
  await p.reload();
  await expect(p.getByRole("heading", { name: "Kim Wren" })).toBeVisible();
  await p.getByLabel("New note").fill("Call on Friday");
  await button("Add note");
  await expect(
    p.getByText("Call on Friday", { exact: false }).first(),
  ).toBeVisible();
  await button("Search");
  await p.getByLabel("Search all records").fill("Kim Wren");
  await expect(p.getByRole("dialog").getByText("Kim Wren")).toBeVisible();
  await p.keyboard.press("Escape");
  await nav("Contacts");
  await p.getByLabel("Select Kim Wren").check();
  await p.getByLabel("Set status").selectOption("Inactive");
  await button("Apply status");
  await expect(p.getByRole("table").getByText("Inactive")).toBeVisible();
  await nav("Leads");
  await button("New lead");
  await fill("firstName", "Lee");
  await fill("lastName", "Sato");
  await fill("source", "Web");
  await p.locator("[name=status]").selectOption("Qualified");
  await save("lead");
  await link("Lee Sato");
  await fill("companyName", "Origin");
  await button("Convert lead");
  await expect(
    p.getByRole("heading", { name: "Lee Sato opportunity" }),
  ).toBeVisible();
  await nav("Deals");
  await button("New deal");
  await fill("name", "Design contract");
  await fill("value", "1325.20");
  await save("deal");
  await nav("Sales Pipeline");
  const move = p.getByLabel("Move Design contract");
  const qualified = p
    .locator("section")
    .filter({ has: p.locator("b", { hasText: "Qualified" }) });
  await p
    .locator("article")
    .filter({ hasText: "Design contract" })
    .dragTo(qualified);
  await expect(qualified.getByText("Design contract")).toBeVisible();
  await move.selectOption({ label: "Closed Won" });
  await expect(
    p
      .locator("section")
      .filter({ hasText: "Closed Won" })
      .filter({ has: p.locator("b", { hasText: "Closed Won" }) })
      .getByText("$1,325.20")
      .first(),
  ).toBeVisible();
  await nav("Overview");
  await expect(
    p.locator(".metrics a").filter({ hasText: "Won revenue" }),
  ).toContainText("$1,325.20");
  await nav("Tasks");
  await button("New task");
  await fill("name", "Call Kim");
  await fill("due", "2031-01-01");
  await save("task");
  await button("Complete Call Kim");
  await expect(
    p.getByRole("table").getByText("Completed", { exact: true }),
  ).toBeVisible();
  await p.locator(".org").click();
  await fill("organization", "Other");
  await button("Create workspace");
  await expect(p.getByText("Total contacts")).toBeVisible();
  await p.locator(".org").click();
  await button("Orbit · Owner");
  await expect(p.locator(".org")).toContainText("Orbit");
  await p.locator(".org").click();
  await button("Other · Owner");
  await expect(p.locator(".org")).toContainText("Other");
  await nav("Contacts");
  await expect(p.getByText("No contacts found")).toBeVisible();
  for (const width of [820, 375]) {
    await p.setViewportSize({ width, height: 850 });
    await button("Open navigation");
    await nav(width === 820 ? "Overview" : "Companies");
    await expect(p.locator("aside")).toBeHidden();
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
});
test("separate sessions enforce membership, invitation roles and export boundaries", async ({
  browser,
  baseURL,
}) => {
  const a = await browser.newContext({ baseURL }),
    b = await browser.newContext({ baseURL });
  const headers = { Origin: baseURL! };
  async function signup(ctx: typeof a) {
    const email = randomUUID() + "@qa.example",
      password = randomUUID();
    const response = await ctx.request.post("/api/register", {
      headers,
      data: { name: "Test Person", organization: "Example", email, password },
    });
    expect(response.status()).toBe(201);
    const { data: m } = await response.json();
    const { csrfToken } = await (
      await ctx.request.get("/api/auth/csrf")
    ).json();
    await ctx.request.post("/api/auth/callback/credentials", {
      form: { csrfToken, email, password, json: "true" },
    });
    expect((await ctx.request.get("/api/organizations")).status()).toBe(200);
    return { ...m, email, base: "/api/organizations/" + m.orgId };
  }
  try {
    const owner = await signup(a),
      guest = await signup(b);
    const company = await a.request.post(owner.base + "/companies", {
      headers,
      data: { name: "=1+1", ownerId: owner.id },
    });
    expect(company.status()).toBe(201);
    const { data: row } = await company.json();
    for (const path of [
      "/companies/" + row.id,
      "/reports",
      "/companies?format=csv",
      "/search?q=test",
      "/meta",
      "/activity",
      "/pipeline",
    ]) {
      expect((await b.request.get(owner.base + path)).status()).toBe(403);
    }
    expect(
      (await b.request.get(guest.base + "/companies/" + row.id)).status(),
    ).toBe(404);
    const inv = await a.request.post(owner.base + "/invitations", {
      headers,
      data: { email: guest.email, role: "Viewer" },
    });
    const {
      data: { token },
    } = await inv.json();
    const accepted = await b.request.post("/api/organizations", {
      headers,
      data: { token },
    });
    expect(accepted.status()).toBe(201);
    const { data: viewer } = await accepted.json();
    expect(
      await (await b.request.get(owner.base + "/companies?format=csv")).text(),
    ).toContain("'=1+1");
    expect(
      (
        await b.request.delete(owner.base + "/companies/" + row.id, {
          headers,
          data: {},
        })
      ).status(),
    ).toBe(403);
    expect((await b.request.get(owner.base + "/audit")).status()).toBe(403);
    expect(
      (
        await a.request.patch(owner.base + "/members/" + viewer.id, {
          headers,
          data: { active: false },
        })
      ).status(),
    ).toBe(200);
    expect((await b.request.get(owner.base + "/companies")).status()).toBe(403);
  } finally {
    await a.close();
    await b.close();
  }
});
