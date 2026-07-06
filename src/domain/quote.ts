// The Quote lifecycle and money invariants (CONTEXT.md):
//   total = Σ line items − discount − trade-in credit  (always derived)
//   lifecycle is forward-only: draft → sent → accepted | declined | expired
//   `expired` is derived on read from expiresAt, never flipped by a job (ADR-0007)

import { assertIntegerCents } from "./money";

export const QUOTE_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "declined",
  "expired",
] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

const ALLOWED_TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  draft: ["sent"],
  sent: ["accepted", "declined", "expired"],
  accepted: [],
  declined: [],
  expired: [],
};

export function canTransition(from: QuoteStatus, to: QuoteStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isTerminal(status: QuoteStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}

// A quote is editable only while draft (CONTEXT.md lifecycle).
export function isEditable(status: QuoteStatus): boolean {
  return status === "draft";
}

export const DEFAULT_VALIDITY_DAYS = 14;

// Criterion 5 of the MVP spec: expiresAt is fixed the moment a quote is sent.
export function expiresAtFor(sentAt: Date): Date {
  return new Date(sentAt.getTime() + DEFAULT_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
}

// ADR-0007: expiry is a fact about the clock. A sent quote past its expiresAt
// IS expired, regardless of what the status column says. Every read and every
// transition guard must go through here — never compare the raw column.
export function effectiveStatus(
  status: QuoteStatus,
  expiresAt: Date | null,
  now: Date,
): QuoteStatus {
  if (status === "sent" && expiresAt !== null && now.getTime() > expiresAt.getTime()) {
    return "expired";
  }
  return status;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Whole 24-hour days remaining before a quote expires, derived on read like
// effectiveStatus (ADR-0007) — never stored. Floored: 2d1h left → 2, exactly
// 24h → 1, 23h → 0. Never negative; a quote at or past expiresAt returns 0
// (it is already expired via effectiveStatus).
export function daysUntilExpiry(expiresAt: Date, now: Date): number {
  const remaining = expiresAt.getTime() - now.getTime();
  if (remaining <= 0) return 0;
  return Math.floor(remaining / MS_PER_DAY);
}

// The expiry countdown line shown on a quote. Only a quote whose effective
// status is still `sent` gets one — draft (no expiresAt), expired, accepted,
// and declined all return null. "expires today" covers the final <24h.
export function expiryNotice(
  status: QuoteStatus,
  expiresAt: Date | null,
  now: Date,
): string | null {
  if (expiresAt === null) return null;
  if (effectiveStatus(status, expiresAt, now) !== "sent") return null;
  const days = daysUntilExpiry(expiresAt, now);
  if (days === 0) return "expires today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

export interface TotalInput {
  lineItemAmountsCents: readonly number[];
  discountCents: number;
  tradeInCreditCents: number;
}

export function computeTotalCents(input: TotalInput): number {
  input.lineItemAmountsCents.forEach((amount, i) =>
    assertIntegerCents(amount, `line item ${i}`),
  );
  assertIntegerCents(input.discountCents, "discount");
  assertIntegerCents(input.tradeInCreditCents, "trade-in credit");
  const subtotal = input.lineItemAmountsCents.reduce((sum, a) => sum + a, 0);
  return subtotal - input.discountCents - input.tradeInCreditCents;
}

// Total is never negative (CONTEXT.md): a discount or trade-in credit that
// would push Σ line items − discount − trade-in below zero is rejected upfront
// by the server-action guards. computeTotalCents itself stays permissive (pure
// arithmetic); the floor is a domain rule enforced at the write boundary.
export function totalWouldBeNegative(input: TotalInput): boolean {
  return computeTotalCents(input) < 0;
}

// --- Integrity (the runtime tripwire's contract, ADR-0004) ---

export interface QuoteIntegritySnapshot {
  id: string;
  status: QuoteStatus;
  lineItemAmountsCents: readonly number[];
  discountCents: number;
  tradeInCreditCents: number;
  sentAt: Date | null;
  expiresAt: Date | null;
  decidedAt: Date | null;
}

// Returns human-readable violations; empty array = healthy. Detects silent
// corruption (illegal stored state), not user errors — those are rejected
// upfront by the guards in the server actions.
export function checkQuoteIntegrity(q: QuoteIntegritySnapshot): string[] {
  const violations: string[] = [];

  for (const [label, value] of [
    ...q.lineItemAmountsCents.map(
      (a, i) => [`line item ${i} amount`, a] as const,
    ),
    ["discount", q.discountCents] as const,
    ["trade-in credit", q.tradeInCreditCents] as const,
  ]) {
    if (!Number.isSafeInteger(value)) {
      violations.push(`${label} is not integer cents (${value})`);
    } else if (value < 0) {
      violations.push(`${label} is negative (${value})`);
    }
  }

  if (q.status === "draft") {
    if (q.sentAt !== null) violations.push("draft quote has sentAt set");
    // expiresAt is fixed only at send (expiresAtFor, ADR-0007); a draft
    // carrying one is illegal stored state, the sibling of sentAt/decidedAt.
    if (q.expiresAt !== null) violations.push("draft quote has expiresAt set");
    if (q.decidedAt !== null) violations.push("draft quote has decidedAt set");
  } else {
    if (q.sentAt === null) violations.push(`${q.status} quote is missing sentAt`);
    if (q.expiresAt === null)
      violations.push(`${q.status} quote is missing expiresAt`);
  }

  if ((q.status === "accepted" || q.status === "declined") && q.decidedAt === null) {
    violations.push(`${q.status} quote is missing decidedAt`);
  }

  // A quote always keeps >=1 line item (the vehicle): createQuote seeds it and
  // removeLineItem refuses to drop the last one, for drafts too. So zero line
  // items is corruption in any status, not just after send.
  if (q.lineItemAmountsCents.length === 0) {
    violations.push(`${q.status} quote has no line items`);
  }

  // Total is never negative (CONTEXT.md). Computed directly rather than via
  // computeTotalCents, which throws on the non-integer inputs already flagged
  // above — a corrupt row must still yield a clean violation list, not a crash.
  const total =
    q.lineItemAmountsCents.reduce((sum, a) => sum + a, 0) -
    q.discountCents -
    q.tradeInCreditCents;
  if (total < 0) {
    violations.push(
      `total is negative (${total}) — discount and trade-in exceed line items`,
    );
  }

  return violations;
}
