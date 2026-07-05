"use client";

import { useFormStatus } from "react-dom";

/**
 * Submit button for server-action forms: disables itself and shows a spinner
 * while the surrounding form's action is pending, so every click gives
 * immediate feedback.
 */
export function SubmitButton({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();

  return (
    <button className={className} type="submit" disabled={pending}>
      {pending && <span className="spinner" aria-hidden />}
      {children}
    </button>
  );
}
