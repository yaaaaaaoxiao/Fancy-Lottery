import { defineConfig } from 'vite';

// Relative base so the built files also work when opened from a folder
// or wrapped in a desktop shell later.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
});
