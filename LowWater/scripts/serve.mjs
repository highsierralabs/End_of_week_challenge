import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';

export const prefix = '/End_of_week_challenge/low-water/';
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.png':'image/png', '.jpg':'image/jpeg', '.svg':'image/svg+xml'};
export async function serve(port = 0) {
  const server = createServer(async (request,response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const file = path.slice(prefix.length) || 'index.html';
    if (!path.startsWith(prefix) || !/^[a-z0-9_-]+\.[a-z]+$/i.test(file)) {
      response.writeHead(404).end(); return;
    }
    try {
      const bytes = await readFile(new URL('../dist/' + file, import.meta.url));
      response.writeHead(200, {'Content-Type':(types[extname(file)] || 'application/octet-stream')}).end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(port, '127.0.0.1', resolve); });
  return {url:'http://127.0.0.1:' + server.address().port + prefix, close:() => new Promise(resolve => server.close(resolve))};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log((await serve(Number(process.argv[2] || 0))).url);
}
