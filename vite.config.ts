import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { apiLocal } from "./server/dev-api.js";

export default defineConfig({
  plugins: [react(), apiLocal()],
  server: { port: 3003 },
  preview: { port: 3004 },
});
