import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
const prefix='/End_of_week_challenge/keylight/'
export async function serve(){
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname
    const name=path.slice(prefix.length)||'index.html'
    try{
      if(!path.startsWith(prefix)||!/^[-a-zA-Z0-9_]+\.(js|css|html|woff2?)$/.test(name))throw Error()
      const data=await readFile(fileURLToPath(new URL('../dist/'+name,import.meta.url)))
      res.setHeader('content-type',{'js':'text/javascript','html':'text/html','css':'text/css','woff2':'font/woff2','woff':'font/woff'}[name.split('.').at(-1)])
      res.end(data)
    }catch{res.writeHead(404);res.end()}
  })
  await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve))
  return {url:'http://127.0.0.1:'+server.address().port+prefix,close(){server.close();server.closeAllConnections()}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log((await serve()).url)
