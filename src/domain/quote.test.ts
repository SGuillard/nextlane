import { describe, expect, it } from "vitest";
import {
  DEFAULT_VALIDITY_DAYS,
  QUOTE_STATUSES,
  type QuoteStatus,
  canTransition,
  checkQuoteIntegrity,
  computeTotalCents,
  daysUntilExpiry,
  effectiveStatus,
  expiresAtFor,
  expiryNotice,
  isEditable,
  isTerminal,
  totalWouldBeNegative,
} from "./quote";

// The forward-only lifecycle from CONTEXT.md, written out exhaustively so any
// drift in the transition table fails loudly.
const LEGAL: ReadonlyArray<[QuoteStatus, QuoteStatus]> = [
  ["draft", "sent"],
  ["sent", "accepted"],
  ["sent", "declined"],
  ["sent", "expired"],
];

describe("state machine", () => {
  it("allows exactly the legal transitions — full 5x5 matrix", () => {
    for (const from of QUOTE_STATUSES) {
      for (const to of QUOTE_STATUSES) {
        const legal = LEGAL.some(([f, t]) => f === from && t === to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(legal);
      }
    }
  });

  it("never moves backward from a terminal state", () => {
    for (const terminal of ["accepted", "declined", "expired"] as const) {
      expect(isTerminal(terminal)).toBe(true);
      for (const to of QUOTE_STATUSES) {
        expect(canTransition(terminal, to)).toBe(false);
      }
    }
  });

  it("only draft is editable", () => {
    expect(isEditable("draft")).toBe(true);
    for (const s of ["sent", "accepted", "declined", "expired"] as const) {
      expect(isEditable(s)).toBe(false);
    }
  });
});

describe("effectiveStatus (ADR-0007: expiry derived on read)", () => {
  const past = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-06-01T00:00:00Z");
  const future = new Date("2026-12-01T00:00:00Z");

  it("treats a sent quote past expiresAt as expired", () => {
    expect(effectiveStatus("sent", past, now)).toBe("expired");
  });

  it("keeps a sent quote before expiresAt as sent", () => {
    expect(effectiveStatus("sent", future, now)).toBe("sent");
  });

  it("is not expired at exactly expiresAt — only strictly after", () => {
    expect(effectiveStatus("sent", now, now)).toBe("sent");
  });

  it("never expires a draft, even with a stale expiresAt", () => {
    expect(effectiveStatus("draft", past, now)).toBe("draft");
  });

  it("leaves terminal states untouched", () => {
    expect(effectiveStatus("accepted", past, now)).toBe("accepted");
    expect(effectiveStatus("declined", past, now)).toBe("declined");
  });

  it("handles a sent quote with no expiresAt (integrity violation, but no crash)", () => {
    expect(effectiveStatus("sent", null, now)).toBe("sent");
  });
});

describe("expiresAtFor (MVP spec criterion 5)", () => {
  it("is exactly sentAt + DEFAULT_VALIDITY_DAYS", () => {
    const sentAt = new Date("2026-06-01T09:30:00Z");
    const expires = expiresAtFor(sentAt);
    expect(expires.getTime() - sentAt.getTime()).toBe(
      DEFAULT_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
    );
    expect(DEFAULT_VALIDITY_DAYS).toBe(14);
  });

  it("a quote sent now is not expired, and is expired one day past validity", () => {
    const sentAt = new Date("2026-06-01T09:30:00Z");
    const expires = expiresAtFor(sentAt);
    const dayBefore = new Date(expires.getTime() - 24 * 60 * 60 * 1000);
    const dayAfter = new Date(expires.getTime() + 24 * 60 * 60 * 1000);
    expect(effectiveStatus("sent", expires, dayBefore)).toBe("sent");
    expect(effectiveStatus("sent", expires, dayAfter)).toBe("expired");
  });
});

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const at = (expiresAt: Date, offsetMs: number) =>
  new Date(expiresAt.getTime() - offsetMs);

describe("daysUntilExpiry (days-until-expiry spec, derived on read)", () => {
  const expires = new Date("2026-06-15T09:30:00Z");

  it("returns whole 24-hour days remaining, floored", () => {
    expect(daysUntilExpiry(expires, at(expires, 2 * DAY + HOUR))).toBe(2);
    expect(daysUntilExpiry(expires, at(expires, DAY))).toBe(1);
    expect(daysUntilExpiry(expires, at(expires, 23 * HOUR))).toBe(0);
  });

  it("returns 0 (never negative) at or past expiresAt", () => {
    expect(daysUntilExpiry(expires, expires)).toBe(0);
    expect(daysUntilExpiry(expires, at(expires, -DAY))).toBe(0);
  });
});

describe("expiryNotice (days-until-expiry spec)", () => {
  const expires = new Date("2026-06-15T09:30:00Z");

  it("shows 'N days left' when a sent quote has more than one day left", () => {
    expect(expiryNotice("sent", expires, at(expires, 3 * DAY + HOUR))).toBe(
      "3 days left",
    );
  });

  it("shows '1 day left' (singular) with exactly one whole day left", () => {
    expect(expiryNotice("sent", expires, at(expires, DAY + HOUR))).toBe(
      "1 day left",
    );
  });

  it("shows 'expires today' with less than 24 hours left", () => {
    expect(expiryNotice("sent", expires, at(expires, 23 * HOUR))).toBe(
      "expires today",
    );
  });

  it("shows no countdown once effective status is expired", () => {
    expect(expiryNotice("sent", expires, at(expires, -HOUR))).toBeNull();
  });

  it("shows no countdown for draft (no expiresAt) or terminal decisions", () => {
    const now = at(expires, 3 * DAY);
    expect(expiryNotice("draft", null, now)).toBeNull();
    expect(expiryNotice("accepted", expires, now)).toBeNull();
    expect(expiryNotice("declined", expires, now)).toBeNull();
  });
});

describe("computeTotalCents — total = Σ lines − discount − trade-in", () => {
  it("sums line items", () => {
    expect(
      computeTotalCents({
        lineItemAmountsCents: [2500000, 120000],
        discountCents: 0,
        tradeInCreditCents: 0,
      }),
    ).toBe(2620000);
  });

  it("subtracts the discount AND the trade-in credit", () => {
    expect(
      computeTotalCents({
        lineItemAmountsCents: [2500000, 120000],
        discountCents: 50000,
        tradeInCreditCents: 800000,
      }),
    ).toBe(1770000);
  });

  it("can go negative when the trade-in exceeds the subtotal", () => {
    expect(
      computeTotalCents({
        lineItemAmountsCents: [100000],
        discountCents: 0,
        tradeInCreditCents: 150000,
      }),
    ).toBe(-50000);
  });

  it("stays exact across many small amounts (no float drift)", () => {
    const lines = Array.from({ length: 1000 }, () => 1); // 1000 × 0,01 €
    expect(
      computeTotalCents({
        lineItemAmountsCents: lines,
        discountCents: 0,
        tradeInCreditCents: 0,
      }),
    ).toBe(1000);
  });

  it("rejects float inputs", () => {
    expect(() =>
      computeTotalCents({
        lineItemAmountsCents: [10.5],
        discountCents: 0,
        tradeInCreditCents: 0,
      }),
    ).toThrow(/integer cents/);
    expect(() =>
      computeTotalCents({
        lineItemAmountsCents: [100],
        discountCents: 0.5,
        tradeInCreditCents: 0,
      }),
    ).toThrow(/integer cents/);
  });
});

describe("totalWouldBeNegative (Total is never negative — write guard)", () => {
  it("is true when the discount alone exceeds the subtotal", () => {
    expect(
      totalWouldBeNegative({
        lineItemAmountsCents: [100000],
        discountCents: 100001,
        tradeInCreditCents: 0,
      }),
    ).toBe(true);
  });

  it("is true when discount plus trade-in credit exceed the subtotal", () => {
    expect(
      totalWouldBeNegative({
        lineItemAmountsCents: [100000],
        discountCents: 60000,
        tradeInCreditCents: 60000,
      }),
    ).toBe(true);
  });

  it("allows a total of exactly zero (the floor is inclusive)", () => {
    expect(
      totalWouldBeNegative({
        lineItemAmountsCents: [100000],
        discountCents: 100000,
        tradeInCreditCents: 0,
      }),
    ).toBe(false);
  });

  it("is false for a normal positive total", () => {
    expect(
      totalWouldBeNegative({
        lineItemAmountsCents: [100000],
        discountCents: 5000,
        tradeInCreditCents: 1000,
      }),
    ).toBe(false);
  });
});

describe("checkQuoteIntegrity (runtime tripwire, ADR-0004)", () => {
  const healthySent = {
    id: "q1",
    status: "sent" as const,
    lineItemAmountsCents: [2500000],
    discountCents: 0,
    tradeInCreditCents: 0,
    sentAt: new Date("2026-06-01"),
    expiresAt: new Date("2026-06-15"),
    decidedAt: null,
  };

  it("passes a healthy sent quote", () => {
    expect(checkQuoteIntegrity(healthySent)).toEqual([]);
  });

  it("passes a healthy draft", () => {
    expect(
      checkQuoteIntegrity({
        ...healthySent,
        status: "draft",
        sentAt: null,
        expiresAt: null,
      }),
    ).toEqual([]);
  });

  it("flags a draft with sentAt set (illegal stored state)", () => {
    expect(
      checkQuoteIntegrity({ ...healthySent, status: "draft" }),
    ).toContainEqual(expect.stringContaining("draft quote has sentAt"));
  });

  it("flags a draft with expiresAt set (illegal stored state)", () => {
    // expiresAt is fixed only at send (expiresAtFor); a draft carrying one is
    // corruption, the same class as a draft with sentAt or decidedAt set.
    expect(
      checkQuoteIntegrity({
        ...healthySent,
        status: "draft",
        sentAt: null,
      }),
    ).toContainEqual(expect.stringContaining("draft quote has expiresAt"));
  });

  it("flags a draft with no line items (a quote always keeps the vehicle)", () => {
    // createQuote seeds the vehicle line item and removeLineItem refuses to
    // drop the last one, so the >=1 invariant holds for drafts too — a stored
    // empty draft is corruption the tripwire must catch.
    expect(
      checkQuoteIntegrity({
        ...healthySent,
        status: "draft",
        sentAt: null,
        expiresAt: null,
        lineItemAmountsCents: [],
      }),
    ).toContainEqual(expect.stringContaining("no line items"));
  });

  it("flags an accepted quote missing decidedAt", () => {
    expect(
      checkQuoteIntegrity({ ...healthySent, status: "accepted" }),
    ).toContainEqual(expect.stringContaining("missing decidedAt"));
  });

  it("flags non-integer and negative amounts", () => {
    const violations = checkQuoteIntegrity({
      ...healthySent,
      lineItemAmountsCents: [10.5, -200],
    });
    expect(violations).toContainEqual(
      expect.stringContaining("not integer cents"),
    );
    expect(violations).toContainEqual(expect.stringContaining("negative"));
  });

  it("flags a sent quote with no line items", () => {
    expect(
      checkQuoteIntegrity({ ...healthySent, lineItemAmountsCents: [] }),
    ).toContainEqual(expect.stringContaining("no line items"));
  });

  it("flags a quote whose derived total is negative (over-discount / over-credit)", () => {
    // Each field is individually a valid non-negative integer, so the
    // per-field checks pass — but the derived total is below zero, which the
    // write guards forbid and the tripwire must catch as stored corruption.
    expect(
      checkQuoteIntegrity({
        ...healthySent,
        lineItemAmountsCents: [100000],
        discountCents: 150000,
      }),
    ).toContainEqual(expect.stringContaining("total is negative"));
  });
});
