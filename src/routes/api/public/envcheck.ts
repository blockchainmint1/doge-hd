import { createFileRoute } from "@tanstack/react-router";

// Temporary diagnostic: reports only presence/length of env vars, never values.
export const Route = createFileRoute("/api/public/envcheck")({
  server: {
    handlers: {
      GET: async () => {
        const names = [
          "NOWNODES_API_KEY",
          "LOVABLE_PROJECT_ID",
          "LIFI_API_KEY",
          "LIFI_INTEGRATOR",
        ];
        const out: Record<string, string> = {
          processDefined: String(typeof process !== "undefined"),
        };
        for (const n of names) {
          const v = process.env?.[n];
          out[n] = typeof v === "string" ? `len:${v.length}` : "missing";
        }
        return Response.json(out);
      },
    },
  },
});
