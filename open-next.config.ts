import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache binding is needed: every page that reads user data is
// dynamic, and static pages are served from Workers Static Assets.
export default defineCloudflareConfig({});
