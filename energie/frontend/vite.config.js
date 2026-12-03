import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ base: "/energie/", plugins: [react()], server: { proxy: { "/energie/api": "http://localhost:3000", "/api": "http://localhost:3000" } } });
