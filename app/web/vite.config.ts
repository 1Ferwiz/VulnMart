import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Local-lab dev server. The Docker-served app is at http://127.0.0.1:3000 and uses
// same-origin /api requests through Nginx. For `npm run dev` on :5173 we proxy /api to
// the running Docker stack so the account screens can talk to the real backend.
// This proxy is development-only and loopback-only; never expose it on a public network.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: false,
        // The backend origin guard only accepts the :3000 loopback origins, so present
        // one for dev-server requests coming from :5173. Dev convenience only.
        headers: { Origin: 'http://127.0.0.1:3000' },
      },
    },
  },
})
