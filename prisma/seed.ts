// Idempotent seed: demo staff user (sign-up is disabled — accounts are
// provisioned here, ADR-0001) plus customers, vehicles, and quotes in every
// lifecycle state, including a sent quote whose expiry has passed so the
// derived-expiry rule (ADR-0007) is visible immediately.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_VALIDITY_DAYS } from "../src/domain/quote";

const adapter = new PrismaPg({
  connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

export const DEMO_USER = {
  name: "Demo Salesperson",
  email: "demo@nextlane.test",
  password: "demo-nextlane-2026",
};

const DAY_MS = 24 * 60 * 60 * 1000;

async function main() {
  // Domain data is rebuilt from scratch on every run.
  await prisma.quote.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.vehicle.deleteMany();

  // Demo user: recreate cleanly (cascades to sessions/accounts).
  await prisma.user.deleteMany({ where: { email: DEMO_USER.email } });
  const user = await prisma.user.create({
    data: {
      name: DEMO_USER.name,
      email: DEMO_USER.email,
      emailVerified: true,
    },
  });
  await prisma.account.create({
    data: {
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(DEMO_USER.password),
    },
  });

  const [martin, dubois, keller] = await Promise.all([
    prisma.customer.create({
      data: { name: "Claire Martin", email: "claire.martin@example.com", phone: "+33 6 12 34 56 78" },
    }),
    prisma.customer.create({
      data: { name: "Paul Dubois", email: "paul.dubois@example.com" },
    }),
    prisma.customer.create({
      data: { name: "Anna Keller", email: "anna.keller@example.com", phone: "+41 79 555 12 34" },
    }),
  ]);

  const [golf, model3, clio, tiguan] = await Promise.all([
    prisma.vehicle.create({
      data: { make: "Volkswagen", model: "Golf GTE", year: 2024, vin: "WVWZZZAUZPW000001", priceCents: 3890000 },
    }),
    prisma.vehicle.create({
      data: { make: "Tesla", model: "Model 3", year: 2025, vin: "5YJ3E7EBXPF000002", priceCents: 4290000 },
    }),
    prisma.vehicle.create({
      data: { make: "Renault", model: "Clio E-Tech", year: 2024, vin: "VF1RJA00000000003", priceCents: 2190000 },
    }),
    prisma.vehicle.create({
      data: { make: "Volkswagen", model: "Tiguan", year: 2023, vin: "WVGZZZ5NZPW000004", priceCents: 3450000 },
    }),
  ]);

  const now = Date.now();

  // Draft: freely editable.
  await prisma.quote.create({
    data: {
      status: "draft",
      customerId: martin.id,
      vehicleId: golf.id,
      createdBy: user.id,
      lineItems: {
        create: [
          { label: "Volkswagen Golf GTE", amountCents: golf.priceCents, sortOrder: 0 },
          { label: "Winter tyre set", amountCents: 89000, sortOrder: 1 },
        ],
      },
    },
  });

  // Sent, still valid: can be accepted or declined.
  await prisma.quote.create({
    data: {
      status: "sent",
      customerId: dubois.id,
      vehicleId: model3.id,
      createdBy: user.id,
      discountCents: 100000,
      sentAt: new Date(now - 2 * DAY_MS),
      expiresAt: new Date(now + (DEFAULT_VALIDITY_DAYS - 2) * DAY_MS),
      lineItems: {
        create: [
          { label: "Tesla Model 3", amountCents: model3.priceCents, sortOrder: 0 },
          { label: "Enhanced Autopilot", amountCents: 380000, sortOrder: 1 },
        ],
      },
      tradeIn: {
        create: { description: "2019 Renault Zoe, 60 000 km", creditCents: 850000 },
      },
    },
  });

  // Sent but past expiry: the status column still says `sent` — the app must
  // present it as expired (derived on read, ADR-0007).
  await prisma.quote.create({
    data: {
      status: "sent",
      customerId: keller.id,
      vehicleId: clio.id,
      createdBy: user.id,
      sentAt: new Date(now - 30 * DAY_MS),
      expiresAt: new Date(now - 16 * DAY_MS),
      lineItems: {
        create: [{ label: "Renault Clio E-Tech", amountCents: clio.priceCents, sortOrder: 0 }],
      },
    },
  });

  // Accepted: terminal.
  await prisma.quote.create({
    data: {
      status: "accepted",
      customerId: keller.id,
      vehicleId: tiguan.id,
      createdBy: user.id,
      discountCents: 150000,
      sentAt: new Date(now - 10 * DAY_MS),
      expiresAt: new Date(now + 4 * DAY_MS),
      decidedAt: new Date(now - 3 * DAY_MS),
      lineItems: {
        create: [
          { label: "Volkswagen Tiguan", amountCents: tiguan.priceCents, sortOrder: 0 },
          { label: "Tow bar + installation", amountCents: 120000, sortOrder: 1 },
        ],
      },
    },
  });

  console.log(`Seeded: demo user ${DEMO_USER.email} / ${DEMO_USER.password}, 3 customers, 4 vehicles, 4 quotes.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
