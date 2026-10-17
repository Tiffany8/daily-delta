import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const nextConfig: NextConfig = {
  // there is a stray package-lock.json in $HOME; keep tracing rooted here
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  // /admin compares the live pipeline_docs against the repo's copies, so the
  // markdown has to ship with that function
  outputFileTracingIncludes: { "/admin": ["./prompts/*.md", "./PRD.md"] },
};

export default nextConfig;
