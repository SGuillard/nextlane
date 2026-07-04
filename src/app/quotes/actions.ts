"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  canTransition,
  effectiveStatus,
  expiresAtFor,
  isEditable,
  totalWouldBeNegative,
  type QuoteStatus,
} from "@/domain/quote";
import { parseEuroToCents } from "@/domain/money";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { toIntegritySnapshot } from "@/lib/quote-view";
import { assertQuoteIntegrity } from "@/lib/tripwire";

// Guards are user-error rejections (illegal request → refused with a message).
// The tripwire is different: it detects illegal *stored* state (ADR-0004).

function fail(quoteId: string, message: string): never {
  redirect(`/quotes/${quoteId}?error=${encodeURIComponent(message)}`);
}

async function loadQuote(quoteId: string) {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    include: { lineItems: true, tradeIn: true },
  });
  if (!quote) redirect("/quotes");
  return quote;
}

async function requireEditableQuote(quoteId: string) {
  const quote = await loadQuote(quoteId);
  if (!isEditable(quote.status)) {
    fail(quoteId, "Only draft quotes can be edited.");
  }
  return quote;
}

// Lock the quote row and read its status in one round-trip. A concurrent
// sendQuote (draft→sent) between a caller's stale pre-check and its write must
// not slip an edit past the forward-only lifecycle (issue #3 C): the FOR UPDATE
// serialises against that send, and the status returned is the value under the
// lock. Every multi-statement mutation guards on this; single-statement writes
// (setDiscount, decideQuote) instead carry the guard in a conditional
// updateMany where-clause. Centralised so the lock-then-read contract lives in
// exactly one place — a divergent copy would silently reopen the race.
async function isLockedDraft(
  tx: Prisma.TransactionClient,
  quoteId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<
    { status: QuoteStatus }[]
  >`SELECT status FROM "quote" WHERE id = ${quoteId} FOR UPDATE`;
  return rows[0]?.status === "draft";
}

export async function createQuote(formData: FormData): Promise<void> {
  const session = await requireSession();
  const customerId = String(formData.get("customerId") ?? "");
  const vehicleId = String(formData.get("vehicleId") ?? "");

  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!vehicle || !customer) redirect("/quotes/new?error=Pick+a+customer+and+a+vehicle");

  const quote = await prisma.quote.create({
    data: {
      customerId,
      vehicleId,
      createdBy: session.user.id,
      lineItems: {
        create: [
          {
            label: `${vehicle.make} ${vehicle.model} (${vehicle.year})`,
            amountCents: vehicle.priceCents,
            sortOrder: 0,
          },
        ],
      },
    },
  });
  redirect(`/quotes/${quote.id}`);
}

export async function addLineItem(quoteId: string, formData: FormData): Promise<void> {
  await requireSession();
  await requireEditableQuote(quoteId);

  const label = String(formData.get("label") ?? "").trim();
  const amountCents = parseEuroToCents(String(formData.get("amount") ?? ""));
  if (!label) fail(quoteId, "Line item label is required.");
  if (amountCents === null || amountCents === 0) {
    fail(quoteId, "Amount must be a euro amount greater than zero, like 1234,56.");
  }

  // Atomic sortOrder: lock the parent quote so two concurrent adds can't read
  // the same max and collide (the detail page orders by sortOrder). Mirrors
  // removeLineItem's FOR UPDATE discipline. max + 1, not count: after a removal
  // the count collides with an existing row and Postgres gives ties no stable
  // order.
  const outcome = await prisma.$transaction(async (tx) => {
    // Re-check status under the row lock (issue #3 C): the stale pre-check above
    // is not enough against a concurrent sendQuote.
    if (!(await isLockedDraft(tx, quoteId))) return "notdraft";
    const max = await tx.lineItem.aggregate({
      where: { quoteId },
      _max: { sortOrder: true },
    });
    await tx.lineItem.create({
      data: {
        quoteId,
        label,
        amountCents,
        sortOrder: (max._max.sortOrder ?? -1) + 1,
      },
    });
    return "ok";
  });
  if (outcome === "notdraft") fail(quoteId, "Only draft quotes can be edited.");
  revalidatePath(`/quotes/${quoteId}`);
}

export async function removeLineItem(quoteId: string, lineItemId: string): Promise<void> {
  await requireSession();
  await requireEditableQuote(quoteId);

  // Atomic guard: lock the parent quote row so two concurrent removals cannot
  // both pass the checks and race the quote into an illegal state. Mirrors the
  // conditional-update discipline sendQuote/decideQuote use — a stale in-memory
  // check is not enough.
  const outcome = await prisma.$transaction(async (tx) => {
    // Re-check status under the row lock (issue #3 C) before any read or write.
    if (!(await isLockedDraft(tx, quoteId))) return "notdraft";
    const items = await tx.lineItem.findMany({ where: { quoteId } });
    // Keep >=1 line item (the vehicle).
    if (items.length <= 1) return "min";
    const remaining = items.filter((l) => l.id !== lineItemId);
    if (remaining.length === items.length) return "ok"; // no match — no-op
    // Total is never negative (CONTEXT.md): removing a line item shrinks the
    // subtotal, so a discount / trade-in that was valid before can push Total
    // below zero. Guard here at the same write boundary as setDiscount /
    // setTradeIn — otherwise a user edit silently corrupts the quote and trips
    // the tripwire.
    const quote = await tx.quote.findUnique({
      where: { id: quoteId },
      include: { tradeIn: true },
    });
    if (
      totalWouldBeNegative({
        lineItemAmountsCents: remaining.map((l) => l.amountCents),
        discountCents: quote?.discountCents ?? 0,
        tradeInCreditCents: quote?.tradeIn?.creditCents ?? 0,
      })
    ) {
      return "negative";
    }
    await tx.lineItem.deleteMany({ where: { id: lineItemId, quoteId } });
    return "ok";
  });
  if (outcome === "notdraft") {
    fail(quoteId, "Only draft quotes can be edited.");
  }
  if (outcome === "min") {
    fail(quoteId, "A quote keeps at least one line item — the vehicle.");
  }
  if (outcome === "negative") {
    fail(
      quoteId,
      "Removing this line item would make the Total negative — lower the discount or trade-in first.",
    );
  }
  revalidatePath(`/quotes/${quoteId}`);
}

export async function setDiscount(quoteId: string, formData: FormData): Promise<void> {
  await requireSession();
  const quote = await requireEditableQuote(quoteId);
  // Blank means "remove the discount" (0), matching the field's "0 to remove"
  // hint — an empty submit must not hard-fail.
  const raw = String(formData.get("amount") ?? "").trim();
  const discountCents = raw === "" ? 0 : parseEuroToCents(raw);
  if (discountCents === null) fail(quoteId, "Discount must be a euro amount like 500,00 (0 to remove).");
  // Total is never negative (CONTEXT.md): a discount cannot exceed the quote's
  // value net of the trade-in credit.
  if (
    totalWouldBeNegative({
      lineItemAmountsCents: quote.lineItems.map((l) => l.amountCents),
      discountCents,
      tradeInCreditCents: quote.tradeIn?.creditCents ?? 0,
    })
  ) {
    fail(quoteId, "Discount cannot exceed the quote total — that would make the Total negative.");
  }
  // Conditional on status=draft at the write: a concurrent sendQuote between the
  // pre-check and here must not let an edit land on a non-draft quote (issue
  // #3 C). Zero rows matched → the quote left draft → reject.
  const result = await prisma.quote.updateMany({
    where: { id: quoteId, status: "draft" },
    data: { discountCents },
  });
  if (result.count === 0) fail(quoteId, "Only draft quotes can be edited.");
  revalidatePath(`/quotes/${quoteId}`);
}

export async function setTradeIn(quoteId: string, formData: FormData): Promise<void> {
  await requireSession();
  const quote = await requireEditableQuote(quoteId);
  const description = String(formData.get("description") ?? "").trim();
  const creditCents = parseEuroToCents(String(formData.get("credit") ?? ""));
  if (!description) fail(quoteId, "Trade-in description is required.");
  if (creditCents === null || creditCents === 0) {
    fail(quoteId, "Trade-in credit must be a euro amount greater than zero, like 8500,00.");
  }
  // Total is never negative (CONTEXT.md): a trade-in credit cannot exceed the
  // quote's value net of the discount.
  if (
    totalWouldBeNegative({
      lineItemAmountsCents: quote.lineItems.map((l) => l.amountCents),
      discountCents: quote.discountCents,
      tradeInCreditCents: creditCents,
    })
  ) {
    fail(quoteId, "Trade-in credit cannot exceed the quote total — that would make the Total negative.");
  }

  // Upsert under the row lock (issue #3 C): a concurrent sendQuote must not
  // attach a trade-in to a non-draft quote. An upsert can't carry the status
  // guard in its where-clause, so the lock + re-check enforces it.
  const outcome = await prisma.$transaction(async (tx) => {
    if (!(await isLockedDraft(tx, quoteId))) return "notdraft";
    await tx.tradeIn.upsert({
      where: { quoteId },
      update: { description, creditCents },
      create: { quoteId, description, creditCents },
    });
    return "ok";
  });
  if (outcome === "notdraft") fail(quoteId, "Only draft quotes can be edited.");
  revalidatePath(`/quotes/${quoteId}`);
}

export async function removeTradeIn(quoteId: string): Promise<void> {
  await requireSession();
  await requireEditableQuote(quoteId);
  // Delete under the row lock (issue #3 C): a concurrent sendQuote must not
  // mutate a non-draft quote. A draft with no trade-in is a legitimate no-op
  // (deleteMany count 0), not a rejection — only a non-draft status is refused.
  const outcome = await prisma.$transaction(async (tx) => {
    if (!(await isLockedDraft(tx, quoteId))) return "notdraft";
    await tx.tradeIn.deleteMany({ where: { quoteId } });
    return "ok";
  });
  if (outcome === "notdraft") fail(quoteId, "Only draft quotes can be edited.");
  revalidatePath(`/quotes/${quoteId}`);
}

export async function sendQuote(quoteId: string): Promise<void> {
  await requireSession();
  const quote = await loadQuote(quoteId);

  if (!canTransition(quote.status, "sent")) {
    fail(quoteId, `A ${quote.status} quote cannot be sent.`);
  }
  if (quote.lineItems.length === 0) {
    fail(quoteId, "Add at least one line item before sending.");
  }

  const now = new Date();
  // Conditional update, not check-then-act: a concurrent send of the same
  // quote must not double-apply the transition.
  const result = await prisma.quote.updateMany({
    where: { id: quoteId, status: "draft" },
    data: {
      status: "sent",
      sentAt: now,
      // ADR-0007: expiresAt is fixed at send; `expired` is derived from it.
      expiresAt: expiresAtFor(now),
    },
  });
  if (result.count === 0) fail(quoteId, "Only a draft quote can be sent.");

  const updated = await loadQuote(quoteId);
  assertQuoteIntegrity(toIntegritySnapshot(updated));
  revalidatePath(`/quotes/${quoteId}`);
}

export async function decideQuote(quoteId: string, decision: "accepted" | "declined"): Promise<void> {
  await requireSession();
  // Server-action arguments are client-forgeable; the union type above is
  // compile-time only. Without this check a forged decision like "sent"
  // passes canTransition("draft","sent") and corrupts the quote.
  if (decision !== "accepted" && decision !== "declined") {
    redirect("/quotes");
  }
  const quote = await loadQuote(quoteId);
  // Capture `now` once, AFTER the read: the same instant derives the pre-check
  // status, gates the write, and stamps decidedAt, so nothing shifts under a
  // TOCTOU race. Capturing before loadQuote would compare the write bound
  // against a pre-read timestamp, letting a quote that expires *during* the read
  // still satisfy `expiresAt: { gte: now }` and be decided (Copilot, PR #14).
  const now = new Date();

  // ADR-0007: the guard runs on the DERIVED status — a sent quote past its
  // expiry cannot be accepted, even though the column still says `sent`.
  const current = effectiveStatus(quote.status, quote.expiresAt, now);
  if (current === "expired" && quote.status === "sent") {
    fail(quoteId, "This quote has expired — the customer can no longer decide on it.");
  }
  if (!canTransition(current, decision)) {
    fail(quoteId, `A ${current} quote cannot be ${decision}.`);
  }

  // Conditional update: two concurrent decisions (accept + decline
  // double-click) must not overwrite a terminal state — last writer loses.
  // `expiresAt: { gte: now }` enforces expiry atomically at the write (issue
  // #3 B): a quote that crosses expiresAt between the check above and here
  // matches zero rows. `gte` mirrors effectiveStatus exactly — that guard marks
  // a quote expired only when now > expiresAt (strictly), so a quote AT its
  // expiresAt is still decidable in both the read and the write. This does not
  // store expiry — the column stays `sent`, expiry stays derived (ADR-0007);
  // the bound only refuses the transition.
  const result = await prisma.quote.updateMany({
    where: { id: quoteId, status: "sent", expiresAt: { gte: now } },
    data: { status: decision, decidedAt: now },
  });
  if (result.count === 0) {
    fail(quoteId, "The quote was already decided or is no longer sent.");
  }

  const updated = await loadQuote(quoteId);
  assertQuoteIntegrity(toIntegritySnapshot(updated));
  revalidatePath(`/quotes/${quoteId}`);
}
