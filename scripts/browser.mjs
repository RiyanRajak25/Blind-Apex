import {createServer} from 'node:http'
import {readFile, stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {chromium} from 'playwright'

export const root = fileURLToPath(new URL('../', import.meta.url))
export async function openBuild() {
  const dist = path.resolve(root, 'dist')
  const prefix = '/embedded/rally/'
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (url.pathname === '/favicon.ico') {
        response.writeHead(204).end()
        return
      }
      if (url.pathname === '/frame') {
        response.setHeader('Content-Type','text/html')
        response.end('<style>*{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe src="/embedded/rally/"></iframe>')
        return
      }
      if (!url.pathname.startsWith(prefix)) throw Error()
      const file = path.resolve(dist, decodeURIComponent(url.pathname.slice(prefix.length) || 'index.html'))
      if (!file.startsWith(dist + path.sep) || !(await stat(file)).isFile()) throw Error()
      const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml'}
      response.setHeader('Content-Type',types[path.extname(file)] ?? 'application/octet-stream')
      response.end(await readFile(file))
    } catch { response.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  try {
    const browser = await chromium.launch({
      channel: process.env.RALLY_BROWSER ?? 'chrome', headless: true,
      args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']
    })
    return {browser, origin:'http://127.0.0.1:' + server.address().port,
      close:async () => {await browser.close(); server.close()}}
  } catch (error) { server.close(); throw error }
}
