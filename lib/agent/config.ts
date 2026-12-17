export const AGENT_VERSION: string = "v2";

// The agent stays off production until Tushar says otherwise. This matters because
// Vercel makes a new project's first deployment a production one, whatever the branch.
export const agentEnabled = process.env.VERCEL_ENV !== "production";
