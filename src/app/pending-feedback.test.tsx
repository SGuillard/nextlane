import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SubmitButton } from "./submit-button";
import QuotesLoading from "./quotes/loading";
import NewQuoteLoading from "./quotes/new/loading";
import QuoteDetailLoading from "./quotes/[id]/loading";

describe("pending feedback", () => {
  it("submit button renders its label enabled when no action is pending", () => {
    const html = renderToStaticMarkup(
      <SubmitButton className="primary">Send to customer</SubmitButton>,
    );
    expect(html).toContain("Send to customer");
    expect(html).not.toContain('disabled=""');
  });

  it("submit button keeps the caller's className", () => {
    const html = renderToStaticMarkup(
      <SubmitButton className="danger">Remove</SubmitButton>,
    );
    expect(html).toContain('class="danger"');
  });

  it("every quotes route provides route-level loading UI with a spinner", () => {
    for (const Loading of [QuotesLoading, NewQuoteLoading, QuoteDetailLoading]) {
      const html = renderToStaticMarkup(<Loading />);
      expect(html).toContain('role="status"');
      expect(html).toContain("spinner");
    }
  });
});
