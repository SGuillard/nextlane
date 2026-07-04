// Write-boundary invariant hardening (issue #3 B + C, spec:
// docs/specs/harden-write-boundary-invariants.md). Each acceptance criterion has
// a named test. The verify gate is DB-free (ADR-0002), so these drive a mocked
// Prisma client and assert the atomic guard *wiring* — the FOR UPDATE lock +
// status re-read, the conditional where-clause, and the zero-rows/not-draft →
// reject branch — plus a happy path per mutation so a guard that wrongly rejects
// a legitimate draft write is also caught. Not a live race.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, txMock } = vi.hoisted(() => {
  const txMock = {
    // The FOR UPDATE lock + status read (isLockedDraft) — returns [{ status }].
    $queryRaw: vi.fn(),
    quote: { findUnique: vi.fn() },
    lineItem: {
      aggregate: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    tradeIn: { upsert: vi.fn(), deleteMany: vi.fn() },
  };
  const prismaMock = {
    quote: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
  };
  return { prismaMock, txMock };
});

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/session", () => ({
  requireSession: vi.fn(async () => ({ user: { id: "u1" } })),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Mirror Next's real redirect: it throws to abort the action. The thrown error
// carries the target URL, whose `error=` query is the user-facing rejection.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), { url });
  }),
}));

import {
  addLineItem,
  decideQuote,
  removeLineItem,
  removeTradeIn,
  setDiscount,
  setTradeIn,
} from "./actions";

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
const PAST = new Date(Date.now() - 60 * 1000);

function draftQuote(over: Record<string, unknown> = {}) {
  return {
    id: "q1",
    status: "draft",
    discountCents: 0,
    sentAt: null,
    expiresAt: null,
    decidedAt: null,
    lineItems: [{ id: "li-vehicle", amountCents: 100000, sortOrder: 0 }],
    tradeIn: null,
    ...over,
  };
}

// The decoded rejection message `fail()` redirected to, or null if the action
// completed without redirecting.
async function rejectionOf(run: () => Promise<void>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (e) {
    const url = (e as { url?: string }).url;
    return url ? decodeURIComponent(url) : null;
  }
}

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

// Set the status the FOR UPDATE lock reads back inside the transaction.
const lockStatus = (status: string) =>
  txMock.$queryRaw.mockResolvedValue([{ status }]);

beforeEach(() => {
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => unknown) => cb(txMock),
  );
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("write-boundary invariant hardening (issue #3 B + C)", () => {
  // --- Criterion 1 (B): decideQuote enforces expiry atomically at the write ---

  it("decideQuote bounds the write on status=sent and expiresAt>=now with a single captured now", async () => {
    const sent = draftQuote({ status: "sent", sentAt: new Date(), expiresAt: FUTURE });
    prismaMock.quote.findUnique
      .mockResolvedValueOnce(sent) // pre-check load
      .mockResolvedValueOnce({ ...sent, status: "accepted", decidedAt: new Date() }); // reload
    prismaMock.quote.updateMany.mockResolvedValue({ count: 1 });

    await decideQuote("q1", "accepted");

    expect(prismaMock.quote.updateMany).toHaveBeenCalledTimes(1);
    const call = prismaMock.quote.updateMany.mock.calls[0][0];
    expect(call.where.status).toBe("sent");
    expect(call.where.expiresAt.gte).toBeInstanceOf(Date);
    // Same Date *object* gates the row and stamps decidedAt → `now` is captured
    // exactly once (identity, not equality: two `new Date()` calls would be
    // distinct objects even at the same millisecond).
    expect(call.where.expiresAt.gte).toBe(call.data.decidedAt);
  });

  it("decideQuote rejects at the write when the row no longer matches (expired or already decided)", async () => {
    const sent = draftQuote({ status: "sent", sentAt: new Date(), expiresAt: FUTURE });
    prismaMock.quote.findUnique.mockResolvedValue(sent); // pre-check passes
    prismaMock.quote.updateMany.mockResolvedValue({ count: 0 }); // expired/decided under the write

    const msg = await rejectionOf(() => decideQuote("q1", "accepted"));

    expect(msg).toContain("already decided or is no longer sent");
  });

  it("decideQuote refuses a quote already past expiresAt at the derived pre-check, never reaching the write (ADR-0007)", async () => {
    const expired = draftQuote({ status: "sent", sentAt: new Date(), expiresAt: PAST });
    prismaMock.quote.findUnique.mockResolvedValue(expired);

    const msg = await rejectionOf(() => decideQuote("q1", "accepted"));

    expect(msg).toContain("expired");
    expect(prismaMock.quote.updateMany).not.toHaveBeenCalled();
  });

  // --- Criterion 2 (C): addLineItem ---

  it("addLineItem aborts and creates nothing when the quote is no longer draft at the locked write", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote()); // stale pre-check passes
    lockStatus("sent"); // concurrent send won the lock

    const msg = await rejectionOf(() =>
      addLineItem("q1", form({ label: "Mats", amount: "50,00" })),
    );

    expect(txMock.$queryRaw).toHaveBeenCalled(); // lock acquired
    expect(txMock.lineItem.create).not.toHaveBeenCalled();
    expect(msg).toContain("Only draft quotes can be edited");
  });

  it("addLineItem appends a line item at max(sortOrder)+1 on a draft quote", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    lockStatus("draft");
    txMock.lineItem.aggregate.mockResolvedValue({ _max: { sortOrder: 2 } });

    const msg = await rejectionOf(() =>
      addLineItem("q1", form({ label: "Mats", amount: "50,00" })),
    );

    expect(msg).toBeNull();
    expect(txMock.lineItem.create).toHaveBeenCalledTimes(1);
    const data = txMock.lineItem.create.mock.calls[0][0].data;
    expect(data.sortOrder).toBe(3);
    expect(data.amountCents).toBe(5000);
  });

  // --- Criterion 3 (C): removeLineItem ---

  it("removeLineItem rejects and deletes nothing when the quote is no longer draft at the locked write", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote()); // stale pre-check passes
    lockStatus("sent");

    const msg = await rejectionOf(() => removeLineItem("q1", "li-2"));

    expect(txMock.$queryRaw).toHaveBeenCalled(); // lock acquired
    expect(txMock.lineItem.findMany).not.toHaveBeenCalled(); // aborted before reading items
    expect(txMock.lineItem.deleteMany).not.toHaveBeenCalled();
    expect(msg).toContain("Only draft quotes can be edited");
  });

  it("removeLineItem deletes a non-last line item on a draft quote", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    lockStatus("draft");
    txMock.lineItem.findMany.mockResolvedValue([
      { id: "li-vehicle", amountCents: 100000 },
      { id: "li-2", amountCents: 5000 },
    ]);
    txMock.quote.findUnique.mockResolvedValue({ discountCents: 0, tradeIn: null });

    const msg = await rejectionOf(() => removeLineItem("q1", "li-2"));

    expect(msg).toBeNull();
    expect(txMock.lineItem.deleteMany).toHaveBeenCalledWith({
      where: { id: "li-2", quoteId: "q1" },
    });
  });

  // --- Criterion 4 (C): setDiscount ---

  it("setDiscount writes conditionally on status=draft and rejects when zero rows match", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote()); // stale pre-check passes
    prismaMock.quote.updateMany.mockResolvedValue({ count: 0 }); // row no longer draft

    const msg = await rejectionOf(() => setDiscount("q1", form({ amount: "100,00" })));

    expect(prismaMock.quote.update).not.toHaveBeenCalled(); // must be the conditional updateMany
    expect(prismaMock.quote.updateMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.quote.updateMany.mock.calls[0][0].where.status).toBe("draft");
    expect(msg).toContain("Only draft quotes can be edited");
  });

  it("setDiscount applies the discount to a draft quote", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    prismaMock.quote.updateMany.mockResolvedValue({ count: 1 });

    const msg = await rejectionOf(() => setDiscount("q1", form({ amount: "100,00" })));

    expect(msg).toBeNull();
    expect(prismaMock.quote.updateMany.mock.calls[0][0].data.discountCents).toBe(10000);
  });

  // --- Criterion 5 (C): setTradeIn ---

  it("setTradeIn rejects a non-draft quote inside its FOR UPDATE lock, writing no trade-in", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote()); // stale pre-check passes
    lockStatus("accepted");

    const msg = await rejectionOf(() =>
      setTradeIn("q1", form({ description: "Old Clio", credit: "500,00" })),
    );

    expect(txMock.$queryRaw).toHaveBeenCalled(); // lock acquired
    expect(txMock.tradeIn.upsert).not.toHaveBeenCalled();
    expect(msg).toContain("Only draft quotes can be edited");
  });

  it("setTradeIn upserts the trade-in on a draft quote", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    lockStatus("draft");

    const msg = await rejectionOf(() =>
      setTradeIn("q1", form({ description: "Old Clio", credit: "500,00" })),
    );

    expect(msg).toBeNull();
    expect(txMock.tradeIn.upsert).toHaveBeenCalledTimes(1);
    expect(txMock.tradeIn.upsert.mock.calls[0][0].create.creditCents).toBe(50000);
  });

  // --- Criterion 6 (C): removeTradeIn ---

  it("removeTradeIn rejects a non-draft quote inside its FOR UPDATE lock, deleting nothing", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    lockStatus("declined");

    const msg = await rejectionOf(() => removeTradeIn("q1"));

    expect(txMock.$queryRaw).toHaveBeenCalled(); // lock acquired
    expect(txMock.tradeIn.deleteMany).not.toHaveBeenCalled();
    expect(msg).toContain("Only draft quotes can be edited");
  });

  it("removeTradeIn leaves a draft with no trade-in as a no-op success (not a false rejection)", async () => {
    prismaMock.quote.findUnique.mockResolvedValue(draftQuote());
    lockStatus("draft");
    txMock.tradeIn.deleteMany.mockResolvedValue({ count: 0 });

    const msg = await rejectionOf(() => removeTradeIn("q1"));

    expect(msg).toBeNull();
    expect(txMock.$queryRaw).toHaveBeenCalled(); // lock acquired even for the no-op
    expect(txMock.tradeIn.deleteMany).toHaveBeenCalledTimes(1);
  });
});
