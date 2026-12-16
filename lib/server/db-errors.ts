import "server-only";

/** Error codes the booking functions raise (MESSAGE) with a friendly HINT. */
export type AppError = { code: string; message: string; detail?: string };

const FALLBACK = "Something went wrong on our side. Please try again, or message us on WhatsApp.";

export function toAppError(error: unknown): AppError {
  const e = error as { message?: string; hint?: string; details?: string; code?: string } | null;
  if (e?.message && /^[A-Z_]+$/.test(e.message)) {
    return { code: e.message, message: e.hint ?? FALLBACK, detail: e.details };
  }
  console.error("[db] unexpected error", error);
  return { code: "UNEXPECTED", message: FALLBACK };
}
