import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import netlifyHeaders from './netlifyHeaders.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), netlifyHeaders()],
  server: { port: 5173 },
});
