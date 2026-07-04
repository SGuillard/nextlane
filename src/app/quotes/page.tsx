import Link from "next/link";
import { formatCents } from "@/domain/money";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { quoteEffectiveStatus, quoteTotalCents } from "@/lib/quote-view";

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
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Quotes</h1>
        <Link href="/quotes/new">
          <button className="primary">New quote</button>
        </Link>
      </div>

      {quotes.length === 0 ? (
        <p className="muted">No quotes yet — create the first one.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Vehicle</th>
              <th>Status</th>
              <th>Total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => {
              const status = quoteEffectiveStatus(q, now);
              return (
                <tr key={q.id}>
                  <td>{q.customer.name}</td>
                  <td>
                    {q.vehicle.make} {q.vehicle.model} ({q.vehicle.year})
                  </td>
                  <td>
                    <span className={`badge ${status}`}>{status}</span>
                  </td>
                  <td>{formatCents(quoteTotalCents(q))}</td>
                  <td>
                    <Link href={`/quotes/${q.id}`}>Open</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
