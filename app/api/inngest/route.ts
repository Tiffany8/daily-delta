import { serve } from "inngest/next";
import { inngest } from "../../../src/inngest/client";
import { dailyDigest, weeklyDigest } from "../../../src/inngest/digest";

export const maxDuration = 300; // Fluid compute default; each step is its own invocation

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [dailyDigest, weeklyDigest],
});
