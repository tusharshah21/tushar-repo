export const AGENT_VERSION: string = "v1";

// v1 returns contact data unfiltered (including a phone number), so it stays off
// production. This matters because Vercel makes a new project's first deployment
// a production one, whatever the branch. Moving to v2 lifts the block.
export const agentEnabled =
  AGENT_VERSION !== "v1" || process.env.VERCEL_ENV !== "production";
