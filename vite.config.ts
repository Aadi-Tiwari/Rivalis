import { createReadStream, existsSync, statSync } from 'node:fs'
import { join, normalize } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

/** Serves the plants' language model from voices/packed, which stays out of git and out of the build because it is about a gigabyte. */
function voice(dir: string): Plugin {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const file = normalize(join(dir, decodeURIComponent((req.url ?? '/').split('?')[0])))
    if (!file.startsWith(normalize(dir)) || !existsSync(file) || !statSync(file).isFile()) return next()
    res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream')
    res.setHeader('Content-Length', statSync(file).size)
    createReadStream(file).pipe(res)
  }
  return {
    name: 'voice',
    configureServer: (server) => { server.middlewares.use('/voice', serve) },
    configurePreviewServer: (server) => { server.middlewares.use('/voice', serve) },
  }
}

// https://vite.dev/config/
export default defineConfig({ plugins: [react(), voice(join(import.meta.dirname, 'voices/packed'))] })
