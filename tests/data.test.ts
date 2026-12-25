import { it, expect, beforeAll, afterAll } from "vitest";
import { db } from "../src/server/db";
import { membership, onboard, settings } from "../src/server/tenancy";
import { detail, write, query, list } from "../src/server/records";
import { report, rate } from "../src/server/reports";
import { csv, schemas } from "../src/lib/records";
import type { Membership, Role } from "@prisma/client";
import { testDatabase } from "./database";
let a: Membership, b: Membership;
const user = () =>
  db.user.create({
    data: {
      email: crypto.randomUUID() + "@qa.example",
      name: "Integration",
      password: "disabled",
    },
  });
beforeAll(async () => {
  expect(process.env.DATABASE_URL).toBe(testDatabase);
  a = await onboard(db, await user(), "First");
  b = await onboard(db, await user(), "Second");
});
afterAll(() => db.$disconnect());
it("prevents tenant crossover in membership, detail, search and relationships", async () => {
  const foreign = await db.company.create({
    data: { orgId: b.orgId, ownerId: b.id, name: "Hidden" },
  });
  await expect(membership(db, a.userId, b.orgId)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    detail(db, a.orgId, "companies", foreign.id),
  ).rejects.toMatchObject({ code: "P2025" });
  expect(
    await list(db, a.orgId, "companies", query.parse({ q: "Hidden" })),
  ).toMatchObject({ total: 0 });
  await expect(
    write(db, a, "contacts", undefined, undefined, "POST", {
      firstName: "A",
      lastName: "B",
      companyId: foreign.id,
      status: "Active",
      ownerId: a.id,
    }),
  ).rejects.toMatchObject({ code: "P2003" });
  await expect(
    write(db, a, "companies", undefined, undefined, "POST", {
      name: "Bad",
      ownerId: b.id,
    }),
  ).rejects.toMatchObject({ code: "P2025" });
});
it.each<Role>(["Owner", "Admin", "Member", "Viewer"])(
  "checks persisted %s membership",
  async (role) => {
    const member =
      role === "Owner"
        ? a
        : await db.membership.create({
            data: { userId: (await user()).id, orgId: a.orgId, role },
          });
    const m = await membership(db, member.userId, a.orgId);
    const create = write(db, m, "companies", undefined, undefined, "POST", {
      name: "Role " + role,
      ownerId: m.id,
    });
    if (role === "Viewer")
      await expect(create).rejects.toMatchObject({ status: 403 });
    else await expect(create).resolves.toMatchObject({ orgId: a.orgId });
    if (role !== "Owner")
      await expect(
        settings(db, m, "members", a.id, "PATCH", { role: "Viewer" }),
      ).rejects.toMatchObject({ status: 403 });
  },
);
it("converts once and derives decimal revenue from the current stage", async () => {
  const orgId = a.orgId;
  const lead = await db.lead.create({
    data: {
      orgId,
      ownerId: a.id,
      firstName: "Test",
      lastName: "Lead",
      source: "Referral",
      value: "109.31",
      status: "Qualified",
    },
  });
  const convert = () =>
    db.$transaction((tx) =>
      write(tx, a, "leads", lead.id, "convert", "POST", {
        companyName: "Start",
      }),
    );
  await convert();
  await expect(convert()).rejects.toMatchObject({ status: 409 });
  expect(await db.deal.count({ where: { orgId } })).toBe(1);
  const deal = await db.deal.findFirstOrThrow({ where: { orgId } });
  for (const outcome of ["Won", "Lost", "Open"] as const) {
    const stage = await db.stage.findFirstOrThrow({
      where: { orgId, outcome },
    });
    await write(db, a, "deals", deal.id, undefined, "PATCH", {
      stageId: stage.id,
    });
    expect(await report(db, orgId, query.parse({}))).toMatchObject({
      revenue: outcome === "Won" ? "109.31" : "0",
      active: outcome === "Open" ? 1 : 0,
      winRate: outcome === "Won" ? 100 : 0,
    });
  }
  expect(rate(2, 3)).toBe(66.7);
});
it("escapes malicious spreadsheet cells and rejects mass assignment", () => {
  expect(csv([[" =1", "+2", '"']])).toContain(
    `"' =1","'+2","""""`.slice(0, -1),
  );
  expect(
    schemas.companies.safeParse({ name: "Test", ownerId: "x", orgId: "y" })
      .success,
  ).toBe(false);
});
it("consumes invitations once and suspends access immediately", async () => {
  const guest = await user();
  const invite = await settings(db, a, "invitations", undefined, "POST", {
    email: guest.email,
    role: "Viewer",
  });
  if (!("token" in invite) || typeof invite.token !== "string")
    throw Error("Missing link");
  const token = invite.token;
  await expect(
    db.$transaction((tx) =>
      onboard(tx, { ...guest, email: "wrong@qa.example" }, undefined, token),
    ),
  ).rejects.toMatchObject({ status: 400 });
  const joined = await db.$transaction((tx) =>
    onboard(tx, guest, undefined, token),
  );
  await expect(onboard(db, guest, undefined, token)).rejects.toMatchObject({
    status: 400,
  });
  await settings(db, a, "members", joined.id, "PATCH", { active: false });
  await expect(membership(db, guest.id, a.orgId)).rejects.toMatchObject({
    status: 403,
  });
});
