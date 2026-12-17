// Sentry v11 collects all of this by default. Keep visitors anonymous: no IPs,
// cookies or bodies. Prompts, outputs and tool data are still recorded.
const deny = ["forwarded", "-ip", "remote-", "via", "-user"];

export const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { deny }, response: { deny } },
  httpBodies: [],
};
