import { expect, it } from "vitest";
import { can, registration } from "../src/lib/rules";
it.each(["Owner", "Admin", "Member", "Viewer"] as const)(
  "enforces %s capabilities",
  (role) => {
    expect(
      (["read", "write", "delete", "manage", "organization"] as const).map(
        (a) => can(role, a),
      ),
    ).toEqual([
      true,
      role !== "Viewer",
      role === "Admin" || role === "Owner",
      role === "Admin" || role === "Owner",
      role === "Owner",
    ]);
  },
);
it("rejects invalid credentials", () =>
  expect(
    registration.safeParse({ email: "bad", password: "short" }).success,
  ).toBe(false));
