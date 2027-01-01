// Lets plain Node load the site's own route files: "@/..." paths, imports without an ending, and packages
// that only resolve inside Next.js.
import { existsSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../../", import.meta.url);
const require = createRequire(import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context);

    if (specifier === "next/server" || specifier === "@clerk/nextjs/server") {
      return nextResolve(pathToFileURL(require.resolve(specifier)).href, context);
    }

    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const url = specifier.startsWith("@/")
        ? new URL(`src/${specifier.slice(2)}`, root)
        : new URL(specifier, context.parentURL);
      const ending = ["", ".ts", ".js"].find((end) => /\.\w+$/.test(url.href + end) && existsSync(fileURLToPath(url.href + end)));

      if (ending) return nextResolve(url.href + ending, context);
    }

    return nextResolve(specifier, context);
  },
});
