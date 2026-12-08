// Mirrors the Vite build features that brand/ code relies on when tests run
// under plain Node + tsx: the `@brand/*` / `@/*` aliases and `?raw` imports
// (brand/prompts/*.md). Loaded by `npm test`.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ALIASES = [
  ["@brand/", path.join(root, "brand") + path.sep],
  ["@/", path.join(root, "src") + path.sep],
];
const RAW = "?raw";

function unalias(specifier) {
  for (const [prefix, target] of ALIASES) {
    if (specifier.startsWith(prefix)) {
      return pathToFileURL(target + specifier.slice(prefix.length)).href;
    }
  }
  return specifier;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(RAW)) {
      const resolved = nextResolve(unalias(specifier.slice(0, -RAW.length)), context);
      return { ...resolved, url: resolved.url + RAW, format: "commonjs", shortCircuit: true };
    }
    return nextResolve(unalias(specifier), context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(RAW)) {
      const text = readFileSync(fileURLToPath(url.slice(0, -RAW.length)), "utf8");
      return { format: "commonjs", source: `module.exports = ${JSON.stringify(text)};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
