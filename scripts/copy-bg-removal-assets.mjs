// Copies the @imgly/background-removal model + ONNX WASM assets into
// /public/bg-removal so the app never depends on a third-party CDN.
// Only the "small" model and the non-JSEP WASM runtimes are copied to keep
// the deploy (and the offline cache) lean. Every file is < 25 MiB, which is
// the Cloudflare Workers static-asset per-file limit.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
let dataDir;
try {
  dataDir = join(dirname(require.resolve("@imgly/background-removal-data/package.json")), "dist");
} catch {
  console.warn("[bg-removal] @imgly/background-removal-data not installed; skipping asset copy.");
  process.exit(0);
}

const KEEP = new Set([
  "/models/small",
  "/onnxruntime-web/ort-wasm.wasm",
  "/onnxruntime-web/ort-wasm-simd.wasm",
  "/onnxruntime-web/ort-wasm-threaded.wasm",
  "/onnxruntime-web/ort-wasm-simd-threaded.wasm",
]);

const outDir = join(process.cwd(), "public", "bg-removal");
mkdirSync(outDir, { recursive: true });

const resources = JSON.parse(readFileSync(join(dataDir, "resources.json"), "utf8"));
const filtered = {};
const files = [];
for (const [key, entry] of Object.entries(resources)) {
  if (!KEEP.has(key)) continue;
  filtered[key] = entry;
  for (const chunk of entry.chunks) {
    const src = join(dataDir, chunk.hash);
    const dst = join(outDir, chunk.hash);
    if (!existsSync(dst)) copyFileSync(src, dst);
    files.push(`/bg-removal/${chunk.hash}`);
  }
}
writeFileSync(join(outDir, "resources.json"), JSON.stringify(filtered));
// Manifest used by the service worker to precache the model for offline Mode B.
writeFileSync(
  join(outDir, "manifest.json"),
  JSON.stringify({ files: ["/bg-removal/resources.json", ...files] }, null, 0)
);
console.log(`[bg-removal] copied ${files.length} chunks to public/bg-removal`);
