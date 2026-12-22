import { describe, expect, it } from "vitest";
import { FetchHttp, HttpError } from "./http.js";

function serving(body: BodyInit, headers: Record<string, string> = {}, status = 200): FetchHttp {
  const fetchFn = (() => Promise.resolve(new Response(body, { status, headers }))) as typeof fetch;
  return new FetchHttp(fetchFn);
}

describe("FetchHttp.getText", () => {
  it("reads HTML pages", async () => {
    const http = serving("<p>Hi</p>", { "content-type": "text/html; charset=utf-8" });
    expect(await http.getText("https://a.example/")).toBe("<p>Hi</p>");
  });

  it("decodes Greek pages in the charset the header, the page or its XML declaration names", async () => {
    // "Αθήνα" in windows-1253 / ISO-8859-7.
    const athens = [0xc1, 0xe8, 0xde, 0xed, 0xe1];
    const page = (before: string): Uint8Array<ArrayBuffer> =>
      new Uint8Array([...new TextEncoder().encode(before), ...athens]);
    const cases: [Uint8Array<ArrayBuffer>, string][] = [
      [page("<p>"), "text/html; charset=windows-1253"],
      [page('<meta charset="iso-8859-7"><p>'), "text/html"],
      [
        page('<meta http-equiv="Content-Type" content="text/html; charset=windows-1253">'),
        "text/html",
      ],
      [page('<?xml version="1.0" encoding="windows-1253"?><title>'), "application/rss+xml"],
    ];
    for (const [body, type] of cases) {
      expect(await serving(body, { "content-type": type }).getText("https://a.example/")).toContain(
        "Αθήνα",
      );
    }
    const utf16 = serving('<meta charset="utf-16"><p>Αθήνα', { "content-type": "text/html" });
    expect(await utf16.getText("https://a.example/")).toContain("Αθήνα");
    const unknown = serving("<p>Αθήνα", { "content-type": "text/html; charset=nonsense" });
    expect(await unknown.getText("https://a.example/")).toBe("<p>Αθήνα");
  });

  it("refuses binaries such as PDFs", async () => {
    const http = serving("%PDF-1.7", { "content-type": "application/pdf" });
    await expect(http.getText("https://a.example/x.pdf")).rejects.toThrow(/not a web page/);
  });

  it("stops reading a chunked body past 5 MB", async () => {
    const chunk = new Uint8Array(1_000_000).fill(97);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        if (sent > 20) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const http = serving(stream, { "content-type": "text/html" });
    await expect(http.getText("https://a.example/")).rejects.toThrow(/too large/);
    expect(sent).toBeLessThan(10);
  });

  it("reports the HTTP status of a failed page", async () => {
    const http = serving("gone", {}, 410);
    const error: unknown = await http.getText("https://a.example/").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error instanceof HttpError ? error.status : 0).toBe(410);
  });
});
