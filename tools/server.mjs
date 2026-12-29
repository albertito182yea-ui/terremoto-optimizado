import {createServer} from 'node:http'
import {readFile,stat} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {extname,resolve,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import * as esbuild from 'esbuild'

const root=fileURLToPath(new URL('../',import.meta.url))
const port=Number(process.env.PORT||8230)
const host=process.env.HOST||'0.0.0.0'
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.mjs':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.mp4':'video/mp4','.woff2':'font/woff2','.svg':'image/svg+xml','.wasm':'application/wasm','.bin':'application/octet-stream'}
const compressible=/^(text\/|application\/(javascript|json|wasm)|image\/svg)/

// Assets live in public/ and are served as files. The upstream server inlined
// them into game.js as base64, which made a 29.8 MB script that had to be
// parsed before the first frame. Here the script is ~1.4 MB and the browser
// streams, decodes and caches each texture and sound on its own.
const assets={name:'public-assets',setup(build){
  // A handful of modules read their binary with a synchronous atob() at
  // construction time. Those stay inline as data URLs until they can wait.
  const inline=/(bounce|grip|heads|portraits)\.bin$/
  build.onResolve({filter:/\/public\/.*\.(bin|jpg|jpeg|webp|png|svg|avif|mp3|wav|ogg|m4a|woff2|wasm)$/},args=>{
    if(inline.test(args.path))return null
    return {path:resolve(args.resolveDir,args.path),namespace:'asset'}
  })
  build.onLoad({filter:/.*/,namespace:'asset'},args=>{
    // A plain URL keeps the import contract: a string the loaders already
    // understand, and one the dev server hands out with a long cache life.
    const url='/'+relative(root,args.path).split(sep).join('/')
    return {contents:'export default '+JSON.stringify(url)+';',loader:'js'}
  })
}}

const ctx=await esbuild.context({
  entryPoints:[root+'src/main.js'],bundle:true,write:false,target:'es2022',format:'iife',
  loader:{'.glsl':'text','.bin':'dataurl','.jpg':'dataurl','.webp':'dataurl','.png':'dataurl','.mp3':'dataurl','.wav':'dataurl','.woff2':'dataurl'},
  plugins:[assets],logLevel:'warning'
})
let latest=null,gzipped=null

const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://'+req.headers.host)
    let name=decodeURIComponent(url.pathname).slice(1)||'index.html'
    let path=resolve(root,name)
    if(!path.startsWith(root)||name.startsWith('.')||name.includes('/.'))throw Error()
    if(name==='game.js'){
      const built=await ctx.rebuild()
      latest=built.outputFiles[0].contents
      gzipped=gzipSync(latest)
      res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store','Content-Length':latest.byteLength,'X-Content-Type-Options':'nosniff'})
      res.end(latest);return
    }
    let info=await stat(path)
    if(info.isDirectory()){path+='/index.html';name+='/index.html';info=await stat(path)}
    const type=types[extname(path)]||'application/octet-stream'
    const fresh=name==='index.html'||name.endsWith('.css')
    // Public assets never change during a session: let the browser keep
    // them, and revalidate cheaply instead of re-downloading every reload.
    const cache=fresh?'no-store':'public, max-age=86400, must-revalidate'
    const headers={'Content-Type':type,'Cache-Control':cache,'X-Content-Type-Options':'nosniff','Content-Length':info.size}
    const accepts=/gzip/.test(req.headers['accept-encoding']||'')
    if(accepts&&compressible.test(type)&&info.size>1024){
      const body=gzipSync(await readFile(path))
      headers['Content-Encoding']='gzip';headers['Content-Length']=body.byteLength;headers['Vary']='Accept-Encoding'
      res.writeHead(200,headers);res.end(body);return
    }
    res.writeHead(200,headers)
    createReadStream(path).pipe(res)
  }catch(e){res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found')}
})
server.listen(port,host,()=>console.log('San Francisco • http://127.0.0.1:'+port+'/'))
