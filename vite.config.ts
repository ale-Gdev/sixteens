import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The app only ever talks to its own address. Say so to the browser, in the built page.
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; media-src blob:; base-uri 'none'; form-action 'none'"
const policy: Plugin = {
  name: 'policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
}

export default defineConfig({
  plugins: [react(), policy],
  build: { target: 'es2022' },
})
