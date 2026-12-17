import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "./resend";

const msg = { to: "a@example.test", subject: "Hi", html: "<p>Hi</p>", text: "Hi", idempotencyKey: "notification-1", replyTo: "team@example.test" };

describe("sendEmail (Resend)", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Art I Do <bookings@example.test>");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("posts to Resend with the key, idempotency key and reply-to", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    expect(await sendEmail(msg, f)).toEqual({ ok: true, id: "msg_1" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ Authorization: "Bearer re_test", "Idempotency-Key": "notification-1" });
    expect(JSON.parse(init.body)).toMatchObject({ from: "Art I Do <bookings@example.test>", to: ["a@example.test"], reply_to: "team@example.test" });
  });

  it("retries rate limits, server errors and network failures, not bad requests", async () => {
    const at = (status: number) => vi.fn().mockResolvedValue(new Response("nope", { status }));
    expect(await sendEmail(msg, at(429))).toMatchObject({ ok: false, retryable: true });
    expect(await sendEmail(msg, at(503))).toMatchObject({ ok: false, retryable: true });
    expect(await sendEmail(msg, at(422))).toMatchObject({ ok: false, retryable: false });
    expect(await sendEmail(msg, vi.fn().mockRejectedValue(new Error("ECONNRESET")))).toMatchObject({ ok: false, retryable: true });
  });

  it("sends nothing when not connected", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const f = vi.fn();
    expect(await sendEmail(msg, f)).toMatchObject({ ok: false, retryable: false });
    expect(f).not.toHaveBeenCalled();
  });
});
