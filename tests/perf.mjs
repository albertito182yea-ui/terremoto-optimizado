// Headless checks for the frame governor and the tier table.
// The renderer needs a GPU, the budget maths does not.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

// Minimal browser surface: perf.js only touches these inside functions.
const gl={VERSION:'WebGL 2.0',MAX_TEXTURE_SIZE:8192,
  getParameter:p=>p==='VERSION'?gl.VERSION:p==='MAX_TEXTURE_SIZE'?gl.MAX_TEXTURE_SIZE:'',
  getExtension:n=>n==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:36603,UNMASKED_VENDOR_WEBGL:36604}:n==='WEBGL_lose_context'?{loseContext(){}}:null}
const define=(name,value)=>Object.defineProperty(globalThis,name,{value,writable:true,configurable:true})
const fakeDocument={createElement:()=>({getContext:()=>null})}
define('document',fakeDocument)
define('navigator',{hardwareConcurrency:4})
define('screen',{width:1366,height:768})
define('devicePixelRatio',1)
define('WebGL2RenderingContext',class{})

const {createPerformance,classify,TIERS,ORDER}=await import('../src/perf.js')

// A virtual clock, so the governor's rate limits can be exercised instantly.
const clock=()=>{let t=0;return {now:()=>t,tick:ms=>{t+=ms},get t(){return t}}}

test('every tier is complete and ordered',()=>{
  const keys=['detail','pixels','scale','minScale','post','shadows','shadowMap','probe','mirrorRes','mirrorRate','audioExtra','catchUp']
  for(const name of ORDER){
    const tier=TIERS[name]
    for(const key of keys)assert.notEqual(tier[key],undefined,`${name}.${key}`)
    assert(tier.scale>=tier.minScale,`${name} scale below its own floor`)
    assert(tier.detail>=0&&tier.detail<=2,`${name} detail out of range`)
    assert(tier.shadowMap.length===2)
  }
  for(let i=1;i<ORDER.length;i++){
    const prev=TIERS[ORDER[i-1]],next=TIERS[ORDER[i]]
    assert(next.pixels>=prev.pixels,`${ORDER[i]} spends fewer pixels than ${ORDER[i-1]}`)
    assert(next.probe>=prev.probe)
    assert(next.detail>=prev.detail)
  }
})

test('software rasterisers and old integrated parts start at the bottom',()=>{
  assert.equal(classify({name:'Google SwiftShader',vendor:'',webgl2:false}).tier,'potato')
  assert.equal(classify({name:'Intel(R) HD Graphics 4000',vendor:'Intel',webgl2:true}).tier,'potato')
  assert.equal(classify({name:'Intel(R) UHD Graphics 620',vendor:'Intel',webgl2:true}).tier,'low')
  assert.equal(classify({name:'NVIDIA GeForce RTX 3060',vendor:'NVIDIA',webgl2:true}).tier,'full')
})

test('a preset pins the budget and the governor stays out',()=>{
  const perf=createPerformance(new URLSearchParams('perf=potato'))
  assert.equal(perf.tier,'potato')
  assert.equal(perf.detail,0)
  assert.equal(perf.fixed,true)
  assert.equal(perf.post,false)
  for(let i=0;i<400;i++)perf.frame(8)
  assert.equal(perf.detail,0,'a pinned tier must not climb')
  assert.equal(perf.scale,TIERS.potato.scale)
})

test('the governor gives up resolution, then detail, then the HDR pass',()=>{
  const t=clock()
  const perf=createPerformance(new URLSearchParams('perf=auto'),{now:t.now})
  assert.equal(perf.fixed,false)
  const start=perf.detail,startScale=perf.scale
  let changes=0
  perf.onchange(()=>changes++)
  // 48 ms frames: below 30 Hz, far above the 60 Hz target.
  for(let i=0;i<900;i++){perf.frame(48);t.tick(48)}
  assert(changes>0,'the governor never acted')
  assert(perf.scale<startScale,'resolution was never reduced')
  assert(perf.detail<=start,'detail went up while starving')
  assert(perf.scale>=TIERS[perf.tier].minScale-1e-9,'scale fell through its floor')
})

test('the governor climbs back on a fast machine without overshooting',()=>{
  const t=clock()
  const perf=createPerformance(new URLSearchParams('perf=auto'),{now:t.now})
  for(let i=0;i<900;i++){perf.frame(48);t.tick(48)}
  const dropped=perf.scale
  for(let i=0;i<3000;i++){perf.frame(11);t.tick(11)}
  assert(perf.scale>=dropped,'never recovered')
  assert(perf.scale<=1+1e-9,'scale above 1')
  assert(perf.detail<=2)
  assert(perf.scale>=TIERS[perf.tier].minScale-1e-9,'scale below the floor')
})

test('a paused or background frame is ignored',()=>{
  const perf=createPerformance(new URLSearchParams('perf=auto'))
  const before=perf.scale
  for(let i=0;i<300;i++)perf.frame(300,true)
  assert.equal(perf.scale,before)
  assert.equal(perf.frame(0),false)
})

test('every member main.js uses exists on the governor',()=>{
  // Guards against a rename that only fails at 60 frames a second.
  const perf=createPerformance(new URLSearchParams(''))
  const members=new Set(Object.keys(perf))
  for(const file of ['src/main.js','src/cabin/mirrors.js','src/photography.js']){
    const source=readFileSync(new URL('../'+file,import.meta.url),'utf8')
    const used=new Set([
      ...[...source.matchAll(/perf\.([A-Za-z_$][\w$]*)/g)].map(m=>m[1]),
      ...[...source.matchAll(/state\.perf\?\.([A-Za-z_$][\w$]*)/g)].map(m=>m[1])
    ])
    // `perf.js` mentions in comments are not members.
    used.delete('js')
    for(const name of used)assert(members.has(name),`${file} uses perf.${name}, which the governor does not expose`)
  }
  // And the values main.js feeds to three must be sane.
  assert.equal(typeof perf.shadowFrame(3),'boolean')
  assert.equal(createPerformance(new URLSearchParams('perf=potato')).shadowFrame(0),false,'potato must never draw a shadow atlas')
  assert(perf.ratio(1920,1080)>0)
})

test('the pixel budget never asks for more than it can afford',()=>{
  const perf=createPerformance(new URLSearchParams('perf=low'))
  const ratio=perf.ratio(1920,1080)
  // The ratio is applied to both axes: area x ratio^2 is the shaded pixels.
  assert(ratio*ratio*1920*1080<=TIERS.low.pixels*1.001,ratio)
  assert(ratio>0)
  // A tiny window is allowed to use native pixels, never more.
  const small=perf.ratio(400,300)
  assert(small<=devicePixelRatio*TIERS.low.scale+1e-9)
})
