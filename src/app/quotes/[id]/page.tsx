import Link from "next/link";
import { notFound } from "next/navigation";
import { formatCents, formatCentsPlain } from "@/domain/money";
import { isEditable } from "@/domain/quote";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import {
  quoteEffectiveStatus,
  quoteSubtotalCents,
  quoteTotalCents,
  toIntegritySnapshot,
} from "@/lib/quote-view";
import { assertQuoteIntegrity } from "@/lib/tripwire";
import {
  addLineItem,
  decideQuote,
  removeLineItem,
  removeTradeIn,
  sendQuote,
  setDiscount,
  setTradeIn,
} from "../actions";

export const dynamic = "force-dynamic";

export default async function QuoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireSession();
  const { id } = await params;
  const { error } = await searchParams;

  const quote = await prisma.quote.findUnique({
    where: { id },
    include: { customer: true, vehicle: true, tradeIn: true, lineItems: { orderBy: { sortOrder: "asc" } } },
  });
  if (!quote) notFound();

  // Tripwire on read: silent corruption in stored data becomes a triage issue.
  assertQuoteIntegrity(toIntegritySnapshot(quote));

  const status = quoteEffectiveStatus(quote);
  const editable = isEditable(quote.status);
  const decidable = status === "sent";

  const sendQuoteWithId = sendQuote.bind(null, quote.id);
  const acceptWithId = decideQuote.bind(null, quote.id, "accepted");
  const declineWithId = decideQuote.bind(null, quote.id, "declined");

  return (
    <>
      <p>
        <Link href="/quotes">← All quotes</Link>
      </p>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>
          Quote for {quote.customer.name} <span className={`badge ${status}`}>{status}</span>
        </h1>
      </div>
      <p className="muted">
        {quote.vehicle.make} {quote.vehicle.model} ({quote.vehicle.year})
        {quote.expiresAt &&
          ` · ${status === "expired" ? "expired" : "valid until"} ${quote.expiresAt.toLocaleDateString("en-GB")}`}
      </p>

      {error && <p className="error">{error}</p>}
      {status === "expired" && quote.status === "sent" && (
        <p className="card muted">
          This quote passed its expiry date — it is expired and can no longer be
          accepted or declined.
        </p>
      )}

      <h2>Line items</h2>
      <table>
        <thead>
          <tr>
            <th>Label</th>
            <th>Amount</th>
            {editable && <th />}
          </tr>
        </thead>
        <tbody>
          {quote.lineItems.map((item) => {
            const removeWithIds = removeLineItem.bind(null, quote.id, item.id);
            return (
              <tr key={item.id}>
                <td>{item.label}</td>
                <td>{formatCents(item.amountCents)}</td>
                {editable && (
                  <td>
                    <form action={removeWithIds}>
                      <button className="linklike" type="submit">
                        Remove
                      </button>
                    </form>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {editable && (
        <form action={addLineItem.bind(null, quote.id)} className="card row">
          <span>
            <label htmlFor="label">New line item</label>
            <input id="label" name="label" placeholder="Extended warranty" required />
          </span>
          <span>
            <label htmlFor="amount">Amount (€)</label>
            <input id="amount" name="amount" placeholder="1 234,56" required />
          </span>
          <button type="submit">Add</button>
        </form>
      )}

      <h2>Discount</h2>
      {editable ? (
        <form action={setDiscount.bind(null, quote.id)} className="card row">
          <span>
            <label htmlFor="discount">Discount (€)</label>
            <input
              id="discount"
              name="amount"
              defaultValue={quote.discountCents ? formatCentsPlain(quote.discountCents) : ""}
              placeholder="0,00"
            />
          </span>
          <button type="submit">Set discount</button>
        </form>
      ) : (
        <p>{formatCents(quote.discountCents)}</p>
      )}

      <h2>Trade-in</h2>
      {quote.tradeIn ? (
        <div className="card row" style={{ justifyContent: "space-between" }}>
          <span>
            {quote.tradeIn.description} — credit {formatCents(quote.tradeIn.creditCents)}
          </span>
          {editable && (
            <form action={removeTradeIn.bind(null, quote.id)}>
              <button className="danger" type="submit">
                Remove
              </button>
            </form>
          )}
        </div>
      ) : editable ? (
        <form action={setTradeIn.bind(null, quote.id)} className="card row">
          <span style={{ flex: 2 }}>
            <label htmlFor="description">Vehicle given back</label>
            <input id="description" name="description" placeholder="2019 Renault Zoe, 60 000 km" required />
          </span>
          <span>
            <label htmlFor="credit">Credit (€)</label>
            <input id="credit" name="credit" placeholder="8 500,00" required />
          </span>
          <button type="submit">Add trade-in</button>
        </form>
      ) : (
        <p className="muted">None</p>
      )}

      <h2>Total</h2>
      <div className="card totals">
        <p>Line items: {formatCents(quoteSubtotalCents(quote))}</p>
        <p>Discount: −{formatCents(quote.discountCents)}</p>
        <p>Trade-in credit: −{formatCents(quote.tradeIn?.creditCents ?? 0)}</p>
        <p className="total">Total: {formatCents(quoteTotalCents(quote))}</p>
      </div>

      <div className="row">
        {editable && (
          <form action={sendQuoteWithId}>
            <button className="primary" type="submit">
              Send to customer
            </button>
          </form>
        )}
        {decidable && (
          <>
            <form action={acceptWithId}>
              <button className="primary" type="submit">
                Customer accepted
              </button>
            </form>
            <form action={declineWithId}>
              <button className="danger" type="submit">
                Customer declined
              </button>
            </form>
          </>
        )}
      </div>
    </>
  );
}
