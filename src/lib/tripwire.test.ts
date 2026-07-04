// Covers MVP spec criterion 8: a stored invariant violation opens a
// `triage`-labelled issue with entity + deployment id — and stays silent
// when unconfigured or already reported.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuoteIntegritySnapshot } from "@/domain/quote";
import { assertQuoteIntegrity } from "./tripwire";

function corruptSnapshot(id: string): QuoteIntegritySnapshot {
  return {
    id,
    status: "draft",
    lineItemAmountsCents: [100000],
    discountCents: 0,
    tradeInCreditCents: 0,
    sentAt: new Date("2026-06-01"), // draft with sentAt = integrity violation
    expiresAt: null,
    decidedAt: null,
  };
}

const healthySnapshot: QuoteIntegritySnapshot = {
  id: "q-healthy",
  status: "draft",
  lineItemAmountsCents: [100000],
  discountCents: 0,
  tradeInCreditCents: 0,
  sentAt: null,
  expiresAt: null,
  decidedAt: null,
};

describe("assertQuoteIntegrity → triage issue wiring (ADR-0004)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("does nothing for a healthy quote", () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "t");
    vi.stubEnv("GITHUB_REPO", "acme/nextlane");
    assertQuoteIntegrity(healthySnapshot);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("logs but opens no issue when the token is unset", () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "");
    vi.stubEnv("GITHUB_REPO", "");
    assertQuoteIntegrity(corruptSnapshot("q-no-token"));
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[tripwire] Quote q-no-token"),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("logs the [tripwire] prefix exactly once, never doubled (issue #3 item A)", () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "");
    vi.stubEnv("GITHUB_REPO", "");
    assertQuoteIntegrity(corruptSnapshot("q-prefix"));
    const logged = (console.error as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as string;
    expect(logged).not.toContain("[tripwire] [tripwire]");
    expect(logged.startsWith("[tripwire] Quote q-prefix")).toBe(true);
  });

  it("opens a triage issue with entity and deployment id when configured", async () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "t");
    vi.stubEnv("GITHUB_REPO", "acme/nextlane");
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_123");
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ total_count: 0 }) }) // search
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }); // create

    assertQuoteIntegrity(corruptSnapshot("q-configured"));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [createUrl, createInit] = fetchMock.mock.calls[1];
    expect(String(createUrl)).toBe("https://api.github.com/repos/acme/nextlane/issues");
    const payload = JSON.parse((createInit as RequestInit).body as string);
    expect(payload.labels).toEqual(["triage"]);
    expect(payload.title).toContain("q-configured");
    expect(payload.body).toContain("dpl_123");
    expect(payload.body).toContain("draft quote has sentAt set");
  });

  it("skips creation when an open tripwire issue for the quote already exists", async () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "t");
    vi.stubEnv("GITHUB_REPO", "acme/nextlane");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ total_count: 1 }) });

    assertQuoteIntegrity(corruptSnapshot("q-already-open"));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0][0])).toContain("search/issues");
  });

  it("reports a given quote at most once per instance", async () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "t");
    vi.stubEnv("GITHUB_REPO", "acme/nextlane");
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ total_count: 0 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    assertQuoteIntegrity(corruptSnapshot("q-dedupe"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    assertQuoteIntegrity(corruptSnapshot("q-dedupe"));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not mark a quote reported when issue creation fails, so a later view retries", async () => {
    vi.stubEnv("GITHUB_ISSUES_TOKEN", "t");
    vi.stubEnv("GITHUB_REPO", "acme/nextlane");
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ total_count: 0 }) }) // search 1
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => "boom" }) // create 1 fails
      .mockResolvedValueOnce({ ok: true, json: async () => ({ total_count: 0 }) }) // search 2
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }); // create 2 succeeds

    assertQuoteIntegrity(corruptSnapshot("q-retry"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    // The first attempt failed, so the id must NOT be marked reported —
    // a subsequent detection re-attempts instead of silently giving up.
    assertQuoteIntegrity(corruptSnapshot("q-retry"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  });
});
