import { describe, expect, it } from "vitest";
import { assertIntegerCents, formatCents, parseEuroToCents } from "./money";

describe("parseEuroToCents", () => {
  it("parses whole euros", () => {
    expect(parseEuroToCents("12345")).toBe(1234500);
  });

  it("parses dot decimals", () => {
    expect(parseEuroToCents("12345.67")).toBe(1234567);
  });

  it("parses comma decimals", () => {
    expect(parseEuroToCents("12345,67")).toBe(1234567);
  });

  it("parses a single decimal digit as tens of cents", () => {
    expect(parseEuroToCents("1,5")).toBe(150);
  });

  it("parses values that are classic float traps exactly", () => {
    // 0.29 * 100 === 28.999999999999996 in float math
    expect(parseEuroToCents("0.29")).toBe(29);
    expect(parseEuroToCents("4.02")).toBe(402);
    expect(parseEuroToCents("0.1")).toBe(10);
  });

  it("accepts spaces as thousands separators", () => {
    expect(parseEuroToCents("12 345,67")).toBe(1234567);
  });

  it("rejects garbage, negatives, and >2 decimals", () => {
    expect(parseEuroToCents("abc")).toBeNull();
    expect(parseEuroToCents("-5")).toBeNull();
    expect(parseEuroToCents("1.234")).toBeNull();
    expect(parseEuroToCents("")).toBeNull();
    expect(parseEuroToCents("1.2.3")).toBeNull();
  });
});

describe("formatCents", () => {
  it("formats with French-style grouping and EUR", () => {
    expect(formatCents(1234567)).toBe("12 345,67 €");
  });

  it("formats zero", () => {
    expect(formatCents(0)).toBe("0,00 €");
  });

  it("formats negatives (a trade-in larger than the subtotal)", () => {
    expect(formatCents(-500)).toBe("-5,00 €");
  });

  it("throws on non-integer input", () => {
    expect(() => formatCents(10.5)).toThrow(/integer cents/);
  });
});

describe("assertIntegerCents", () => {
  it("accepts safe integers", () => {
    expect(() => assertIntegerCents(0, "x")).not.toThrow();
    expect(() => assertIntegerCents(-100, "x")).not.toThrow();
  });

  it("rejects floats and unsafe values", () => {
    expect(() => assertIntegerCents(1.01, "x")).toThrow();
    expect(() => assertIntegerCents(Number.MAX_SAFE_INTEGER + 1, "x")).toThrow();
    expect(() => assertIntegerCents(NaN, "x")).toThrow();
  });
});
