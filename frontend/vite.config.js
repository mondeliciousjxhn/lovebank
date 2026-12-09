import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import netlifyHeaders from './netlifyHeaders.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), netlifyHeaders()],
  // Local testing: listen on every network address, so other devices can open
  // http://<this PC's IP>:5173 (the IP itself is set in the .env files: npm run set-ip).
  // strictPort: stop with a clear message if 5173 is busy, instead of moving to another
  // port that the API would not accept. Netlify and Render ignore these settings.
  server: { port: 5173, host: true, strictPort: true },
});
