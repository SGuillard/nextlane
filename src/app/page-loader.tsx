/**
 * Route-level loading UI shared by the quotes pages' loading.tsx files, so
 * every navigation shows feedback while the server renders.
 */
export function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-label="Loading">
      <span className="spinner" aria-hidden />
      <span className="muted">Loading…</span>
    </div>
  );
}
