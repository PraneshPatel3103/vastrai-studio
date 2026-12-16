import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Pre-rendered pages (landing, legal pages, the app shells) are served straight from
// Workers Static Assets. With cache interception the worker answers them without
// booting the Next.js server, which is what made even /terms take ~1 s.
// Pages that read user data are dynamic and are not affected.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
