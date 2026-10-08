// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

const browserBufferPath = fileURLToPath(new URL("./node_modules/buffer/index.js", import.meta.url));
const browserEventsPath = fileURLToPath(new URL("./node_modules/events/events.js", import.meta.url));

// Force browser-safe Node polyfills used by Ledger packages to resolve to
// real npm implementations instead of Vite's empty browser stubs.
const forcedNodeAliases = [
  { find: /^buffer\/?$/, replacement: browserBufferPath },
  { find: /^events\/?$/, replacement: browserEventsPath },
];

// Force `buffer` / `events` to resolve to browser npm packages
// instead of being treated as a Node built-in (which Vite replaces with an
// empty `__vite-browser-external` stub, leaving constructors undefined).
// We register the alias via the `config` hook so it lands in the merged
// resolve.alias as an array entry (highest priority) AND still flows through
// the dep optimizer, which converts buffer's CommonJS to ESM. Returning the
// path directly from resolveId would skip the optimizer and serve raw CJS,
// triggering "require is not defined" in the browser.
function forceBrowserNodePolyfills(): Plugin {
  return {
    name: "force-browser-node-polyfills",
    enforce: "pre",
    config(cfg) {
      cfg.resolve ??= {};
      const existing = cfg.resolve.alias;
      if (Array.isArray(existing)) {
        existing.unshift(...forcedNodeAliases);
      } else if (existing && typeof existing === "object") {
        cfg.resolve.alias = [
          ...forcedNodeAliases,
          ...Object.entries(existing).map(([find, replacement]) => ({
            find,
            replacement: replacement as string,
          })),
        ];
      } else {
        cfg.resolve.alias = forcedNodeAliases;
      }
    },
  };
}

// Node polyfills belong in the browser only. Applied to the server environment
// as well, they swap Node's real `process` for a browser stand-in whose `env`
// object is empty — which blinds server route handlers to every project secret
// (they read `process.env` for keys like NOWNODES_API_KEY).
function clientOnly(plugins: Plugin | Plugin[]): Plugin[] {
  const list = (Array.isArray(plugins) ? plugins : [plugins]) as Plugin[];
  return list.map((p) => {
    if (typeof p === "function") return p;
    return {
      ...p,
      applyToEnvironment: (env: { name: string }) => env.name === "client",
    } as Plugin;
  });
}

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      forceBrowserNodePolyfills(),
      ...clientOnly(
        nodePolyfills({
          include: ["buffer", "events", "process"],
          globals: {
            Buffer: true,
            global: true,
            process: true,
          },
          protocolImports: true,
        }),
      ),
    ],
    optimizeDeps: {
      include: ["buffer", "events", "vite-plugin-node-polyfills/shims/buffer"],
    },
    ssr: {
      noExternal: ["buffer", "events"],
    },
  },
});
