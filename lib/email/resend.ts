/**
 * Minimal Resend client over HTTPS (no SDK). Server only: the API key must
 * never reach the browser.
 */

export type SendResult =
  | { ok: true; id: string }
  | { ok: false; error: string; retryable: boolean };

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  /** Resend de-duplicates sends with the same key for 24 hours. */
  idempotencyKey?: string;
};

export function emailConfigured() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

export async function sendEmail(email: Email, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { ok: false, error: "Email is not connected (RESEND_API_KEY / EMAIL_FROM missing).", retryable: false };

  let res: Response;
  try {
    // RESEND_API_URL exists only to point local end-to-end tests at a stand-in server.
    res = await fetchImpl(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(email.idempotencyKey ? { "Idempotency-Key": email.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    return { ok: false, error: `Network error: ${(e as Error).message}`, retryable: true };
  }

  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: body.id ?? "" };
  }
  const body = (await res.text().catch(() => "")).slice(0, 300);
  // 429 and 5xx are worth retrying; other 4xx (bad address, unverified domain) are not.
  return { ok: false, error: `Resend ${res.status}: ${body}`, retryable: res.status === 429 || res.status >= 500 };
}
