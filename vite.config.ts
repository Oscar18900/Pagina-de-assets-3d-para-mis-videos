import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { diskApiPlugin } from './vite/diskApiPlugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), diskApiPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
  optimizeDeps: {
    include: ['three', 'jszip', '@theatre/core', '@theatre/studio'],
  },
});
