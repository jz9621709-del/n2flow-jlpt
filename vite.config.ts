import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const isNetlify = process.env.NETLIFY === "true" || process.env.NETLIFY_BUILD === "true";

export default defineConfig({
  base: isGitHubPages ? "./" : "/",
  plugins: isGitHubPages || isNetlify ? [react()] : [react(), cloudflare()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vocab: ["./src/data/vocabByLesson.json"],
          vendor: ["react", "react-dom", "zustand", "lucide-react"],
        },
      },
    },
  },
});
