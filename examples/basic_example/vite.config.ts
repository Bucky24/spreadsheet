import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  root: path.resolve(__dirname, "src"),
  envDir: path.resolve(__dirname),
  publicDir: path.resolve(__dirname, 'public'),
  resolve: {
    alias: {
      '@bucky24/spreadsheet': path.resolve(__dirname, "..", "..", "src", "frontend", "index.ts"),
    }
  },
  server: {
    port: 8200,
  },
});
