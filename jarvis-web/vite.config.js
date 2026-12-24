import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Lista o que compõe esta versão do site, para o service worker
// (public/OneSignalSDKWorker.js) guardar tudo no aparelho de uma vez.
function listarArquivos() {
  return {
    name: 'jarvis-arquivos',
    apply: 'build',
    writeBundle({ dir }) {
      const arquivos = readdirSync(join(dir, 'assets')).sort().map(a => `/assets/${a}`)
      const versao = createHash('sha256').update(readFileSync(join(dir, 'index.html'))).update(arquivos.join()).digest('hex').slice(0, 12)
      writeFileSync(join(dir, 'arquivos.json'), JSON.stringify({ versao, arquivos }))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), listarArquivos()],
})
