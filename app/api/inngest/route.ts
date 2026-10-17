import { serve } from "inngest/next";
import { inngest } from "../../../src/inngest/client";
import { dailyDigest, weeklyDigest } from "../../../src/inngest/digest";
import { previewDigest } from "../../../src/inngest/preview";

// Pro's Fluid ceiling, not the 300s default: each step is its own invocation,
// and the weekly select+write (items + diagram SVG + quiz + task in one
// generation) proved longer than 300s — the first cron weekly 504'd three
// attempts running at exactly that limit (run 01M2Z7J3W0G0QBMVT9JYEHYZEE).
export const maxDuration = 800;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [dailyDigest, weeklyDigest, previewDigest],
});
