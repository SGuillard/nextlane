// Mapping between persisted quotes and the pure domain types. Everything the
// UI shows about status and totals goes through the domain functions —
// never the raw columns (ADR-0007).
import {
  type QuoteIntegritySnapshot,
  type QuoteStatus,
  computeTotalCents,
  effectiveStatus,
  expiryNotice,
} from "@/domain/quote";

interface PersistedQuote {
  id: string;
  status: QuoteStatus;
  discountCents: number;
  sentAt: Date | null;
  expiresAt: Date | null;
  decidedAt: Date | null;
  lineItems: { amountCents: number }[];
  tradeIn: { creditCents: number } | null;
}

export function toIntegritySnapshot(q: PersistedQuote): QuoteIntegritySnapshot {
  return {
    id: q.id,
    status: q.status,
    lineItemAmountsCents: q.lineItems.map((l) => l.amountCents),
    discountCents: q.discountCents,
    tradeInCreditCents: q.tradeIn?.creditCents ?? 0,
    sentAt: q.sentAt,
    expiresAt: q.expiresAt,
    decidedAt: q.decidedAt,
  };
}

export function quoteEffectiveStatus(q: PersistedQuote, now = new Date()): QuoteStatus {
  return effectiveStatus(q.status, q.expiresAt, now);
}

export function quoteExpiryNotice(q: PersistedQuote, now = new Date()): string | null {
  return expiryNotice(q.status, q.expiresAt, now);
}

export function quoteSubtotalCents(q: PersistedQuote): number {
  return q.lineItems.reduce((sum, l) => sum + l.amountCents, 0);
}

export function quoteTotalCents(q: PersistedQuote): number {
  return computeTotalCents({
    lineItemAmountsCents: q.lineItems.map((l) => l.amountCents),
    discountCents: q.discountCents,
    tradeInCreditCents: q.tradeIn?.creditCents ?? 0,
  });
}
