import { z } from "zod";

/** One outgoing email (SPEC "Email digests via Resend"). */
export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe for one-click unsubscribe. */
  headers: Record<string, string>;
}

/** Sends email; Resend in live mode, an in-memory outbox in replay (AGENTS.md: every external call has a fake). */
export interface Mailer {
  /**
   * Resolves once the provider accepted the mail, with its message id (null if it sent none);
   * throws when the provider refuses or is down.
   */
  send(message: MailMessage): Promise<string | null>;
}

const RESEND_TIMEOUT_MS = 15_000;

/** Resend's REST API through fetch (no SDK dependency). */
export class ResendMailer implements Mailer {
  private readonly apiKey: string;
  private readonly from: string;

  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from = from;
  }

  async send(message: MailMessage): Promise<string | null> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: message.headers,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      // The error's name and message only: never the recipient or the body.
      const parsed = z.object({ name: z.string(), message: z.string() }).safeParse(body);
      const detail = parsed.success ? `${parsed.data.name}: ${parsed.data.message}` : "";
      throw new Error(`resend ${String(response.status)} ${detail}`.trim());
    }
    // Accepted is accepted: a missing id must not turn a delivered mail into a "failed" retry.
    const parsed = z.object({ id: z.string() }).safeParse(body);
    return parsed.success ? parsed.data.id : null;
  }
}

/** Replay mode: keeps every message so E2E can read it from /api/__test/outbox. */
export class OutboxMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  private next = 1;

  send(message: MailMessage): Promise<string | null> {
    this.sent.push(structuredClone(message));
    return Promise.resolve(`outbox-${String(this.next++)}`);
  }
}
