import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  // Development uses native ES modules. Production stays portable over file://.
  plugins: [viteSingleFile()],
  server: { host: "127.0.0.1", port: 8080, strictPort: true },
  preview: { host: "127.0.0.1" },
  build: { target: "es2022" },
});
