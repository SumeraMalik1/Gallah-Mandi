import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the same build loads from Electron (file://), Capacitor and any web host.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: { port: 5173 },
});
