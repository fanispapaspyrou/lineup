import { useState } from "react";
import { api, ApiFailure } from "../lib/api.ts";
import type { DigestResponse } from "../shared/api.ts";
import { Button } from "./ui.tsx";

function messageFor(result: DigestResponse, email: string | null): string {
  const events = result.count === 1 ? "1 event" : `${String(result.count)} events`;
  switch (result.status) {
    case "sent":
      return `Sent ${events} to ${email ?? "your inbox"}.`;
    case "logged":
      return `Your digest has ${events}. Email delivery is limited to the owner for now, so it wasn't mailed.`;
    case "empty":
      return "No new 8+ matches since your last digest.";
    case "no_email":
      return "Your account has no email address to send to.";
    case "not_onboarded":
      return "Save your profile first.";
    case "failed":
      return "The email service didn't take it. Try again in a minute.";
  }
}

/** Settings: mail the digest right away (SPEC "Email digests": "Send digest now" for the demo). */
export function SendDigestNow({ email }: { email: string | null }) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const send = async () => {
    setSending(true);
    setMessage(null);
    try {
      const result = await api<DigestResponse>("/digest/send-now", { method: "POST" });
      setMessage({ text: messageFor(result, email), error: result.status === "failed" });
    } catch (caught) {
      const code = caught instanceof ApiFailure ? caught.body.error : "";
      setMessage({
        error: true,
        text:
          code === "rate_limited"
            ? "That's 3 digests this hour. Try again later."
            : code === "busy"
              ? "Your digest is already on its way."
              : code === "mail_unavailable"
                ? "Email isn't set up on this server yet."
                : "Couldn't send. Check your connection and try again.",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant="ghost"
        disabled={sending}
        onClick={() => {
          void send();
        }}
      >
        {sending ? "Sending…" : "Send digest now"}
      </Button>
      <p
        role="status"
        className={`min-h-6 ${message?.error === true ? "text-danger" : "text-muted"}`}
      >
        {message?.text ?? ""}
      </p>
    </div>
  );
}
