import { describe, expect, it } from "vitest";
import { quoteExpiryCountdown } from "./quote-view";

// Spec: days-until-expiry. The countdown is a derived read (ADR-0007) — only a
// sent quote shows it; every other effective status shows nothing.
const DAY = 24 * 60 * 60 * 1000;

function quote(overrides: Partial<Parameters<typeof quoteExpiryCountdown>[0]> = {}) {
  return {
    id: "q1",
    status: "sent" as const,
    discountCents: 0,
    sentAt: new Date("2026-06-01T00:00:00Z"),
    expiresAt: new Date("2026-06-15T00:00:00Z"),
    decidedAt: null,
    lineItems: [],
    tradeIn: null,
    ...overrides,
  };
}

describe("quoteExpiryCountdown (spec: days-until-expiry)", () => {
  const now = new Date("2026-06-01T00:00:00Z");

  it("shows 'N days left' for a sent quote (criterion 2)", () => {
    expect(quoteExpiryCountdown(quote(), now)).toBe("14 days left");
  });

  it("uses the singular 'day' when exactly 1 day remains (criterion 2)", () => {
    const q = quote({ expiresAt: new Date(now.getTime() + 0.5 * DAY) });
    expect(quoteExpiryCountdown(q, now)).toBe("1 day left");
  });

  it("shows nothing for an expired quote (criterion 3)", () => {
    const q = quote({ expiresAt: new Date(now.getTime() - 1 * DAY) });
    expect(quoteExpiryCountdown(q, now)).toBeNull();
  });

  it("shows nothing for a draft quote (criterion 4)", () => {
    const q = quote({ status: "draft", sentAt: null, expiresAt: null });
    expect(quoteExpiryCountdown(q, now)).toBeNull();
  });

  it("shows nothing for accepted/declined quotes (criterion 4)", () => {
    const accepted = quote({ status: "accepted", decidedAt: now });
    const declined = quote({ status: "declined", decidedAt: now });
    expect(quoteExpiryCountdown(accepted, now)).toBeNull();
    expect(quoteExpiryCountdown(declined, now)).toBeNull();
  });
});
