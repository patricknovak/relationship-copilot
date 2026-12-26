// The browsers our tests drive must never reach Google Analytics. The builds
// under test carry the real public tag id (.env.production) and some tests
// say yes to analytics on purpose, so without this every CI run was counted
// as a visitor who landed on /login?next=/connections. Names that don't
// resolve still show up as requests, which is what those tests look at;
// page.route() stubs still work.
const HOSTS = [
  "*.googletagmanager.com",
  "*.google-analytics.com",
  "analytics.google.com",
  "*.analytics.google.com",
];

export const BLOCK_ANALYTICS_ARGS = [
  `--host-resolver-rules=${HOSTS.map((h) => `MAP ${h} ~NOTFOUND`).join(", ")}`,
];
