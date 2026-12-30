import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// base "./" damit die App unter https://<user>.github.io/<repo>/ läuft.
export default defineConfig({
  base: "./",
  plugins: [preact()],
  build: { target: "es2020", sourcemap: false },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // Ab Node 25 hat Node einen eigenen localStorage, der ohne Speicherdatei leer bleibt und den von jsdom verdeckt.
    poolOptions: { forks: { execArgv: process.allowedNodeEnvironmentFlags.has("--no-experimental-webstorage") ? ["--no-experimental-webstorage"] : [] } },
  },
} as never);
