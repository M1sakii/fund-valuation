import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const watch = process.argv.includes("--watch");

// 静态资源以 ../design 为唯一来源，构建时同步到 media/
const SHARED = ["index.html", "styles.css", "mock.js", "host-bridge.js", "app.js"];

function syncMedia() {
  mkdirSync(join(root, "media"), { recursive: true });
  for (const name of SHARED) {
    copyFileSync(join(root, "..", "design", name), join(root, "media", basename(name)));
  }
}

const options = {
  entryPoints: [join(root, "src", "extension.ts")],
  outfile: join(root, "dist", "extension.js"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["vscode"],
  sourcemap: true,
  minify: !watch,
  logLevel: "info"
};

if (watch) {
  syncMedia();
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  syncMedia();
  await esbuild.build(options);
}
