import { hash } from "bcryptjs";
import { db } from "../src/server/db";
import { onboard, log } from "../src/server/tenancy";
import { password } from "../src/lib/rules";
async function seed() {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.pathname !== "/clientflow" ||
    process.env.NODE_ENV === "production"
  )
    throw Error("Demo requires local clientflow database");
  const email = "reviewer@northstar.example";
  const encrypted = await hash(password.parse(process.env.DEMO_PASSWORD), 12);
  await db.$transaction(
    async (tx) => {
      const existing = await tx.user.findUnique({ where: { email } });
      if (existing) {
        console.log("Demo account already provisioned. Skipping.");
        return;
      }
      const user = await tx.user.create({
        data: { email, password: encrypted, name: "Alex Morgan" },
      });
      const m = await onboard(tx, user, "Northstar Studio");
      const base = { orgId: m.orgId, ownerId: m.id };
      const stages = await tx.stage.findMany({
        where: { orgId: m.orgId },
        orderBy: { position: "asc" },
      });
      const companies = [
        "Aster Labs",
        "Brightline Co.",
        "Juniper House",
        "Haven Works",
        "Cobalt Studio",
        "Forma Health",
        "Evergreen Systems",
        "Pine & Peak",
        "Sora Design",
        "Ember Group",
        "Vale Robotics",
        "Meridian Works",
      ];
      const people = [
        "Maya Chen",
        "Eli Jones",
        "Sofia Reed",
        "Noah Park",
        "Ada Blake",
        "Sam Avery",
        "June Cruz",
        "Finn Bell",
        "Kai Brooks",
        "Zoe Stone",
        "Theo Lee",
        "Ava Scott",
      ];
      const day = (offset: number) => new Date(Date.now() + 86400000 * offset);
      for (const [i, name] of companies.entries()) {
        const company = await tx.company.create({
          data: {
            ...base,
            name,
            industry: ["Technology", "Design", "Healthcare"][i % 3],
            size: "11–50",
          },
        });
        await log(tx, m, "companies", company.id, "Created company · " + name);
        const [firstName, lastName] = people[i].split(" ");
        const contact = await tx.contact.create({
          data: {
            ...base,
            companyId: company.id,
            firstName,
            lastName,
            email:
              firstName.toLowerCase() +
              "@" +
              name.split(" ")[0].toLowerCase() +
              ".example",
            status: i % 3 ? "Active" : "Prospect",
            jobTitle: "Director",
          },
        });
        await log(
          tx,
          m,
          "contacts",
          contact.id,
          "Created contact · " + people[i],
        );
        const rel = { ...base, companyId: company.id, contactId: contact.id };
        for (let j = 0; j < 3; j++) {
          const stage =
            stages[j === 0 ? i % 4 : j === 1 && i % 3 === 0 ? 5 : 4];
          const deal = await tx.deal.create({
            data: {
              ...rel,
              stageId: stage.id,
              name: name + " " + ["expansion", "renewal", "pilot"][j],
              value: 1500 + ((i * 7 + j * 5) % 13) * 750,
              probability: j
                ? stage.outcome === "Lost"
                  ? 0
                  : 100
                : 25 + 15 * (i % 4),
              expected: day(i + 3),
              status: stage.outcome,
              closed: j ? day(-1 - i * 2 - (j - 1) * 3) : null,
              createdAt: day(-45),
            },
          });
          await log(tx, m, "deals", deal.id, "Created deal · " + deal.name);
          if (!j) {
            const lead = await tx.lead.create({
              data: {
                ...base,
                companyId: company.id,
                firstName,
                lastName,
                status: [
                  "New",
                  "Contacted",
                  "Qualified",
                  "Converted",
                  "Unqualified",
                ][i % 5],
                source: ["Website", "Referral", "Event", "Outbound"][i % 4],
                value: deal.value,
                ...(i % 5 === 3
                  ? { contactId: contact.id, dealId: deal.id }
                  : {}),
              },
            });
            await log(tx, m, "leads", lead.id, "Created lead · " + people[i]);
            const task = await tx.task.create({
              data: {
                ...base,
                contactId: contact.id,
                dealId: deal.id,
                name: [
                  "Follow up with " + firstName,
                  "Send proposal to " + name,
                  "Schedule discovery call with " + firstName,
                  "Review contract for " + name,
                ][i % 4],
                due: new Date(
                  day(i - 1)
                    .toISOString()
                    .slice(0, 10),
                ),
                priority: i % 3 ? "Normal" : "High",
                status: "Pending",
              },
            });
            await log(tx, m, "tasks", task.id, "Created task · " + task.name);
          }
        }
      }
    },
    { timeout: 30000 },
  );
}
seed().finally(() => db.$disconnect());
