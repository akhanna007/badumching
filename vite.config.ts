import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { handleAi } from './netlify/functions/ai.ts'

/** Development only: serve /api/ai with the same handler Netlify runs when deployed. */
function aiProxyDev(): Plugin {
  return {
    name: 'ai-proxy-dev',
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res) => {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const headers = new Headers()
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
        const request = new Request('http://localhost/api/ai', {
          method: req.method,
          headers,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        })
        const response = await handleAi(request)
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(Buffer.from(await response.arrayBuffer()))
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Stamped into the bundle so a device can say which build it runs (Settings shows it).
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  plugins: [react(), aiProxyDev()],
  build: {
    // Old enough that a two-year-old iPhone still parses the bundle: newer syntax is lowered
    // by esbuild, and regex features WebKit gained later are deferred to runtime.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari15'],
  },
})
