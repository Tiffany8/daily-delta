import { createHash, timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildServer } from "@/mcp/server";

export const dynamic = "force-dynamic";

// The MCP endpoint: Streamable HTTP, the transport for remote servers. Every
// MCP message is a JSON-RPC POST to this one URL.
//
// Stateless: a fresh server + transport per request, no session id. Every
// tool here is a self-contained read, so there's nothing to remember between
// calls, and stateless survives serverless instances coming and going.
//
// Auth: bearer tokens, separate from the reader passphrase so they can be
// revoked on their own. One per device: DIFF_MCP_TOKEN, plus any
// DIFF_MCP_TOKEN_<NAME> (e.g. _WORK). Deleting one env var and redeploying
// cuts off that device alone. Claude Code and Codex send it as a header;
// claude.ai connectors need OAuth instead, which isn't built yet.

function tokens(): string[] {
  return Object.entries(process.env)
    .filter(([k, v]) => /^DIFF_MCP_TOKEN(_[A-Z0-9]+)?$/.test(k) && !!v && v.length >= 24)
    .map(([, v]) => v as string);
}

function authorized(req: Request): boolean {
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  // hash both sides so the comparison is constant-time regardless of length;
  // check every token rather than stopping at a match
  const h = (s: string) => createHash("sha256").update(s).digest();
  return tokens().reduce((ok, t) => timingSafeEqual(h(got), h(t)) || ok, false);
}

async function handle(req: Request): Promise<Response> {
  if (!authorized(req)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
    });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true, // plain JSON replies; nothing here streams
  });
  const server = buildServer();
  await server.connect(transport);
  return transport.handleRequest(req);
}

export { handle as GET, handle as POST, handle as DELETE };
