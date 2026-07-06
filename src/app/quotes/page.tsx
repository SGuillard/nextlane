import Link from "next/link";
import { formatCents } from "@/domain/money";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { quoteEffectiveStatus, quoteExpiryCountdown, quoteTotalCents } from "@/lib/quote-view";

export const dynamic = "force-dynamic";

export default async function QuotesPage() {
  await requireSession();

  const quotes = await prisma.quote.findMany({
    include: { customer: true, vehicle: true, lineItems: true, tradeIn: true },
    orderBy: { createdAt: "desc" },
  });
  const now = new Date();

  return (
    <>
      <div className="reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="m-0 font-mono text-[11px] uppercase tracking-[0.22em] text-gauge-400">
            {quotes.length} {quotes.length === 1 ? "quote" : "quotes"} on file
          </p>
          <h1 className="mb-0">Quotes</h1>
        </div>
        <Link href="/quotes/new" className="btn primary">
          New quote
        </Link>
      </div>

      {quotes.length === 0 ? (
        <div className="reveal mt-8 rounded-xl border border-dashed border-asphalt-600 p-12 text-center [animation-delay:120ms]">
          <p className="muted m-0">No quotes yet — create the first one.</p>
        </div>
      ) : (
        <div className="reveal mt-6 overflow-x-auto [animation-delay:100ms]">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Vehicle</th>
                <th>Status</th>
                <th className="text-right">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {quotes.map((q, i) => {
                const status = quoteEffectiveStatus(q, now);
                const countdown = quoteExpiryCountdown(q, now);
                return (
                  <tr
                    key={q.id}
                    className="reveal-fade"
                    style={{ animationDelay: `${150 + Math.min(i, 12) * 45}ms` }}
                  >
                    <td className="font-medium">{q.customer.name}</td>
                    <td className="text-chrome-300">
                      {q.vehicle.make} {q.vehicle.model}{" "}
                      <span className="muted">({q.vehicle.year})</span>
                    </td>
                    <td>
                      <span className={`badge ${status}`}>{status}</span>
                      {countdown && (
                        <span className="muted ml-2 whitespace-nowrap text-xs">{countdown}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-right font-mono text-[13px]">
                      {formatCents(quoteTotalCents(q))}
                    </td>
                    <td className="text-right">
                      <Link href={`/quotes/${q.id}`} className="font-mono text-xs uppercase tracking-[0.1em]">
                        Open →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
