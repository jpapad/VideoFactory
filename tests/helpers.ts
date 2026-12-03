import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, vi } from "vitest";

export const ORIGIN = "http://127.0.0.1:3000";
export const FIXTURES = path.join(import.meta.dirname, "fixtures");

/**
 * Προσωρινός φάκελος project για τα tests, με αντίγραφο του αρχικού λεξικού. Ο server
 * κώδικας τον βρίσκει μέσω VIDEOFACTORY_ROOT, οπότε τα πραγματικά αρχεία δεν αγγίζονται.
 */
export function setupTempProject(): { root: () => string } {
  let root = "";
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "videofactory-test-"));
    await cp(
      path.join(import.meta.dirname, "..", "data", "pronunciations.json"),
      path.join(root, "data", "pronunciations.json"),
    );
    process.env.VIDEOFACTORY_ROOT = root;
  });
  afterAll(async () => {
    delete process.env.VIDEOFACTORY_ROOT;
    await rm(root, { recursive: true, force: true });
  });
  return { root: () => root };
}

/** Αίτημα όπως το στέλνει η ίδια η σελίδα του Studio. */
export function localRequest(
  pathname: string,
  init: RequestInit & { json?: unknown } = {},
): Request {
  const { json, headers, ...rest } = init;
  const finalHeaders = new Headers(headers);
  finalHeaders.set("host", "127.0.0.1:3000");
  if (json !== undefined) finalHeaders.set("content-type", "application/json");
  return new Request(ORIGIN + pathname, {
    ...rest,
    headers: finalHeaders,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
}

/** Το ίδιο αίτημα αλλά από ξένο site (CSRF) ή μέσω άλλου hostname (DNS rebinding). */
export function foreignRequests(
  pathname: string,
  init: RequestInit & { json?: unknown } = {},
): [label: string, request: () => Request][] {
  return [
    [
      "άλλο origin",
      () => {
        const request = localRequest(pathname, init);
        request.headers.set("origin", "https://evil.example");
        return request;
      },
    ],
    [
      "ξένο Host",
      () => {
        const request = localRequest(pathname, init);
        request.headers.set("host", "evil.example:3000");
        return request;
      },
    ],
  ];
}

// --- Ψεύτικα εξωτερικά APIs

export interface CapturedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown>;
  redirect: RequestRedirect;
}

/**
 * Ψεύτικο fetch για τα εξωτερικά APIs (LLM, Free To Use). Το respond μπορεί να πετάξει
 * σφάλμα για να προσομοιώσει διακοπή δικτύου.
 */
export function stubFetch(
  respond: (request: CapturedRequest) => Response | Promise<Response>,
) {
  const calls: CapturedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const text = await request.text();
      let body: Record<string, unknown> = {};
      try {
        body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
      const captured = {
        url: request.url,
        method: request.method,
        headers: request.headers,
        body,
        redirect: request.redirect,
      };
      calls.push(captured);
      return respond(captured);
    },
  );
  return calls;
}

/** Ροή SSE όπως τη στέλνει το Messages API, με ένα text block που περιέχει το JSON. */
export function claudeStream(text: string, stopReason = "end_turn"): Response {
  const events: [string, unknown][] = [
    [
      "message_start",
      {
        type: "message_start",
        message: {
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 1 },
        },
      },
    ],
    [
      "content_block_start",
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
    ],
    [
      "content_block_delta",
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text },
      },
    ],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    [
      "message_delta",
      {
        type: "message_delta",
        delta: { stop_reason: stopReason, stop_sequence: null },
        usage: { output_tokens: 50 },
      },
    ],
    ["message_stop", { type: "message_stop" }],
  ];
  const body = events
    .map(
      ([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
    )
    .join("");
  return new Response(body, {
    headers: { "content-type": "text/event-stream" },
  });
}
