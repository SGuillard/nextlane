import Link from "next/link";
import { notFound } from "next/navigation";
import { formatCents, formatCentsPlain } from "@/domain/money";
import { isEditable } from "@/domain/quote";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import {
  quoteEffectiveStatus,
  quoteExpiryNotice,
  quoteSubtotalCents,
  quoteTotalCents,
  toIntegritySnapshot,
} from "@/lib/quote-view";
import { assertQuoteIntegrity } from "@/lib/tripwire";
import { SubmitButton } from "../../submit-button";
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

  const now = new Date();
  const status = quoteEffectiveStatus(quote, now);
  const expiryNotice = quoteExpiryNotice(quote, now);
  const editable = isEditable(quote.status);
  const decidable = status === "sent";

  const sendQuoteWithId = sendQuote.bind(null, quote.id);
  const acceptWithId = decideQuote.bind(null, quote.id, "accepted");
  const declineWithId = decideQuote.bind(null, quote.id, "declined");

  return (
    <>
      <p className="reveal m-0">
        <Link
          href="/quotes"
          className="font-mono text-xs uppercase tracking-[0.14em] text-chrome-500 hover:text-gauge-300"
        >
          ← All quotes
        </Link>
      </p>

      <div className="reveal [animation-delay:60ms]">
        <p className="m-0 mt-4 font-mono text-[11px] uppercase tracking-[0.22em] text-gauge-400">
          Quote
        </p>
        <h1 className="mb-1 flex flex-wrap items-center gap-3">
          {quote.customer.name} <span className={`badge ${status}`}>{status}</span>
        </h1>
        <p className="muted m-0">
          {quote.vehicle.make} {quote.vehicle.model} ({quote.vehicle.year})
          {quote.expiresAt &&
            ` · ${status === "expired" ? "expired" : "valid until"} ${quote.expiresAt.toLocaleDateString("en-GB")}`}
          {expiryNotice && ` · ${expiryNotice}`}
        </p>
      </div>

      {error && <p className="error reveal">{error}</p>}
      {status === "expired" && quote.status === "sent" && (
        <p className="card muted reveal">
          This quote passed its expiry date — it is expired and can no longer be
          accepted or declined.
        </p>
      )}

      <div className="reveal [animation-delay:120ms]">
        <h2>Line items</h2>
        <div className="overflow-x-auto">
          <table>
          <thead>
            <tr>
              <th>Label</th>
              <th className="text-right">Amount</th>
              {editable && <th />}
            </tr>
          </thead>
          <tbody>
            {quote.lineItems.map((item) => {
              const removeWithIds = removeLineItem.bind(null, quote.id, item.id);
              return (
                <tr key={item.id}>
                  <td>{item.label}</td>
                  <td className="whitespace-nowrap text-right font-mono text-[13px]">
                    {formatCents(item.amountCents)}
                  </td>
                  {editable && (
                    <td className="text-right">
                      <form action={removeWithIds}>
                        <SubmitButton className="linklike">Remove</SubmitButton>
                      </form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          </table>
        </div>

        {editable && (
          <form action={addLineItem.bind(null, quote.id)} className="card row mt-4 items-end">
            <span className="grow">
              <label htmlFor="label">New line item</label>
              <input id="label" name="label" placeholder="Extended warranty" required className="w-full" />
            </span>
            <span>
              <label htmlFor="amount">Amount (€)</label>
              <input id="amount" name="amount" placeholder="1 234,56" required />
            </span>
            <SubmitButton>Add</SubmitButton>
          </form>
        )}
      </div>

      <div className="reveal [animation-delay:180ms]">
        <h2>Discount</h2>
        {editable ? (
          <form action={setDiscount.bind(null, quote.id)} className="card row items-end">
            <span>
              <label htmlFor="discount">Discount (€)</label>
              <input
                id="discount"
                name="amount"
                defaultValue={quote.discountCents ? formatCentsPlain(quote.discountCents) : ""}
                placeholder="0,00"
              />
            </span>
            <SubmitButton>Set discount</SubmitButton>
          </form>
        ) : (
          <p className="font-mono">{formatCents(quote.discountCents)}</p>
        )}
      </div>

      <div className="reveal [animation-delay:240ms]">
        <h2>Trade-in</h2>
        {quote.tradeIn ? (
          <div className="card row justify-between">
            <span>
              {quote.tradeIn.description} — credit{" "}
              <span className="font-mono text-[13px]">{formatCents(quote.tradeIn.creditCents)}</span>
            </span>
            {editable && (
              <form action={removeTradeIn.bind(null, quote.id)}>
                <SubmitButton className="danger">Remove</SubmitButton>
              </form>
            )}
          </div>
        ) : editable ? (
          <form action={setTradeIn.bind(null, quote.id)} className="card row items-end">
            <span className="grow-[2] basis-52">
              <label htmlFor="description">Vehicle given back</label>
              <input
                id="description"
                name="description"
                placeholder="2019 Renault Zoe, 60 000 km"
                required
                className="w-full"
              />
            </span>
            <span>
              <label htmlFor="credit">Credit (€)</label>
              <input id="credit" name="credit" placeholder="8 500,00" required />
            </span>
            <SubmitButton>Add trade-in</SubmitButton>
          </form>
        ) : (
          <p className="muted">None</p>
        )}
      </div>

      <div className="reveal [animation-delay:300ms]">
        <h2>Total</h2>
        <div className="card mb-4 border-gauge-600/40 bg-gradient-to-br from-gauge-500/10 to-transparent">
          <dl className="m-0 font-mono text-[13px]">
            <div className="flex justify-between py-1">
              <dt className="muted">Line items</dt>
              <dd className="m-0">{formatCents(quoteSubtotalCents(quote))}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="muted">Discount</dt>
              <dd className="m-0">−{formatCents(quote.discountCents)}</dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="muted">Trade-in credit</dt>
              <dd className="m-0">−{formatCents(quote.tradeIn?.creditCents ?? 0)}</dd>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-gauge-600/30 pt-3">
              <dt className="font-display text-lg font-semibold uppercase tracking-wide text-chrome-100">
                Total
              </dt>
              <dd className="m-0 text-xl font-semibold text-gauge-300">
                {formatCents(quoteTotalCents(quote))}
              </dd>
            </div>
          </dl>
        </div>

        <div className="row">
          {editable && (
            <form action={sendQuoteWithId}>
              <SubmitButton className="primary">Send to customer</SubmitButton>
            </form>
          )}
          {decidable && (
            <>
              <form action={acceptWithId}>
                <SubmitButton className="primary">Customer accepted</SubmitButton>
              </form>
              <form action={declineWithId}>
                <SubmitButton className="danger">Customer declined</SubmitButton>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
