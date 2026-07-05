import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { createQuote } from "../actions";
import { SubmitButton } from "../../submit-button";

export const dynamic = "force-dynamic";

export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireSession();
  const { error } = await searchParams;

  const [customers, vehicles] = await Promise.all([
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.vehicle.findMany({ orderBy: [{ make: "asc" }, { model: "asc" }] }),
  ]);

  return (
    <>
      <h1>New quote</h1>
      <p className="muted">
        A quote prices one vehicle for one customer. It starts as a draft with
        the vehicle as its first line item.
      </p>
      {error && <p className="error">{error}</p>}
      <form action={createQuote} className="card">
        <p>
          <label htmlFor="customerId">Customer</label>
          <select id="customerId" name="customerId" required defaultValue="">
            <option value="" disabled>
              Select a customer…
            </option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.email})
              </option>
            ))}
          </select>
        </p>
        <p>
          <label htmlFor="vehicleId">Vehicle</label>
          <select id="vehicleId" name="vehicleId" required defaultValue="">
            <option value="" disabled>
              Select a vehicle…
            </option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.make} {v.model} ({v.year})
              </option>
            ))}
          </select>
        </p>
        <SubmitButton className="primary">Create draft</SubmitButton>
      </form>
    </>
  );
}
