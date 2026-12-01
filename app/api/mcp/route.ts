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
// Auth: a bearer token in DIFF_MCP_TOKEN, separate from the reader passphrase
// so it can be revoked on its own. Claude Code sends it as a header.
// claude.ai connectors need OAuth instead, which isn't built yet.

function authorized(req: Request): boolean {
  const expected = process.env.DIFF_MCP_TOKEN;
  if (!expected || expected.length < 24) return false;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  // hash both sides so the comparison is constant-time regardless of length
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(got), h(expected));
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
