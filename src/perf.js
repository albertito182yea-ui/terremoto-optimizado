// Hardware detection, quality budgets and the adaptive frame governor.
//
// The original game always booted at the top detail level and only stepped
// down after a couple of slow seconds. On an older laptop that meant a first
// impression at single-digit frame rates. Here every expensive switch is
// described once as a budget, the budget is picked from the GPU that is
// actually present, and a governor trades resolution against detail while
// the player drives.
//
// Nothing here changes the simulation, the art direction or the controls:
// it only decides how much of them is drawn and how often.

const sqrt=Math.sqrt,min=Math.min,max=Math.max,round=Math.round
const QUESTION=1000/60
// Defensive: a few embedded browsers still ship without the property.
const dpr=()=>typeof devicePixelRatio==='number'&&devicePixelRatio>0?devicePixelRatio:1

// Every tier is a complete, self-consistent set of budgets. `detail` maps to
// the quality scale the renderers already understand (0 = coarsest LOD,
// 2 = authored detail). The rest is what the original build hard-coded.
export const TIERS={
  potato:{
    detail:0,pixels:460000,scale:.72,minScale:.42,antialias:false,post:false,msaa:0,
    shadows:0,shadowEvery:0,shadowMap:[0,0],probe:64,mirrorRes:.5,mirrorRate:2.6,
    audioExtra:false,normalize:false,catchUp:1/30,anisotropy:1
  },
  low:{
    // Integrated graphics from roughly 2013-2019: the authored look with a
    // cheaper shadow atlas, no multisampling and fewer pixels to shade.
    detail:1,pixels:820000,scale:.88,minScale:.5,antialias:false,post:true,msaa:0,
    shadows:1,shadowEvery:2,shadowMap:[1024,768],probe:96,mirrorRes:.7,mirrorRate:1.7,
    audioExtra:false,normalize:true,catchUp:1/30,anisotropy:2
  },
  balanced:{
    detail:2,pixels:1400000,scale:1,minScale:.6,antialias:false,post:true,msaa:0,
    shadows:1,shadowEvery:1,shadowMap:[1536,1152],probe:128,mirrorRes:.85,mirrorRate:1.25,
    audioExtra:true,normalize:true,catchUp:.12,anisotropy:4
  },
  full:{
    // Exactly the original build.
    detail:2,pixels:2200000,scale:1,minScale:.7,antialias:true,post:true,msaa:4,
    shadows:2,shadowEvery:1,shadowMap:[2048,1536],probe:192,mirrorRes:1,mirrorRate:1,
    audioExtra:true,normalize:true,catchUp:.25,anisotropy:4
  }
}
export const ORDER=['potato','low','balanced','full']

// The four tiers above are new. These three are the original `?quality=`
// ladder, unchanged, because captures, the test scenes and the documentation
// refer to them by number.
export const PRESETS={
  // antialias stays on in every preset, exactly as the original renderer was
  // created, because these levels are what the captures and scenes compare.
  q0:{...TIERS.low,detail:0,pixels:815000,post:false,msaa:0,shadows:2,shadowEvery:1,
    shadowMap:[2048,1536],probe:192,mirrorRes:1,mirrorRate:1,audioExtra:true,normalize:true,
    catchUp:.25,antialias:true},
  q1:{...TIERS.balanced,detail:1,pixels:1380000,post:true,msaa:0,shadows:2,shadowEvery:1,
    shadowMap:[2048,1536],probe:192,mirrorRes:1,mirrorRate:1,audioExtra:true,normalize:true,
    catchUp:.25,antialias:true},
  q2:{...TIERS.full,detail:2,pixels:2180000,post:true,msaa:4,shadows:2,shadowEvery:1,
    shadowMap:[2048,1536],probe:192,mirrorRes:1,mirrorRate:1,audioExtra:true,normalize:true,
    catchUp:.25,antialias:true}
}
const tierOf=name=>PRESETS[name]||TIERS[name]||TIERS.balanced

// Read the unmasked GPU name from a throwaway context, so the real renderer
// can be created once, with the right multisampling and precision.
export function probeGPU(){
  const out={name:'',vendor:'',webgl2:false,maxTexture:0}
  try{
    const canvas=document.createElement('canvas')
    const gl=canvas.getContext('webgl2')||canvas.getContext('webgl')
    if(gl){
      // The VERSION string is the portable test; instanceof fails across
      // frames and in a few embedded browsers.
      out.webgl2=/^WebGL 2/.test(String(gl.getParameter(gl.VERSION)||''))||
        (typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext)
      const info=gl.getExtension('WEBGL_debug_renderer_info')
      if(info){
        out.name=String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)||'')
        out.vendor=String(gl.getParameter(info.UNMASKED_VENDOR_WEBGL)||'')
      }
      out.maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE)||0
      const lose=gl.getExtension('WEBGL_lose_context')
      lose?.loseContext()
    }
  }catch(e){}
  return out
}

// Score the parts, then map the score to a tier. Software rasterisers and
// pre-2013 integrated graphics start at the bottom; a discrete card or a
// recent Apple GPU starts at the top.
export function classify(gpu=probeGPU()){
  const id=(gpu.name+' '+gpu.vendor).toLowerCase()
  const cores=navigator.hardwareConcurrency||4
  // 0 means the browser does not report it, which is not a reason to punish.
  const memory=navigator.deviceMemory||0
  const manyPixels=dpr()>2
  let score=2

  if(/swiftshader|llvmpipe|softpipe|basic render|mesa offscreen|software raster/.test(id))score=0
  else if(/gma |hd graphics (1|2|3|4)\d{3}|mali-?[4t]\d|adreno [23]\d\d|powervr sgx|vivante|tegra [2-4]/.test(id))score=0
  else if(/uhd graphics|hd graphics [5-9]\d\d|iris|radeon r[2-5] m|adreno [5-7]\d\d|mali-[gt][5-9]|apple gpu|videocore/.test(id))score=1
  else if(/geforce|radeon (rx|pro|vega)|apple m\d|quadro|arc ?[ab]/.test(id))score=3
  else if(/intel|mesa|angle|generic/.test(id))score=min(score,1)

  if(cores<=2)score=min(score,1)
  if(memory&&memory<=4)score=min(score,1)
  if(cores>=8&&score<3)score+=1
  if(manyPixels)score=min(score,1)
  if(!gpu.webgl2)score=min(score,1)

  const tier=ORDER[max(0,min(3,score))]
  return {tier,score,gpu,cores,memory}
}

// The governor keeps a median of recent frame intervals, aims at the real
// display period and spends the remaining headroom on resolution first
// (cheapest to give up, hardest to notice) and authored detail second.
export function createPerformance(opts=new URLSearchParams(),hooks={}){
  const asked=(opts.get('perf')||'').toLowerCase()
  const detection=classify()
  let tierName=TIERS[asked]?asked:null
  if(!tierName)tierName=opts.has('quality')?'q'+max(0,min(2,+opts.get('quality')|0)):detection.tier
  const tier=tierOf(tierName)
  // Explicit presets, captures and the test scenes must stay deterministic,
  // exactly like the original `automatic` flag.
  const pinned=opts.has('perf')||opts.has('quality')||opts.has('capture')||opts.has('movie')||opts.has('dev')||opts.has('scene')

  const state={
    tier:tierName,detection,
    fixed:pinned&&opts.get('perf')!=='auto',
    detail:tier.detail,
    scale:opts.has('scale')?max(.25,min(1.5,+opts.get('scale')||1)):tier.scale,
    minScale:tier.minScale,pixels:tier.pixels,antialias:tier.antialias,post:tier.post,msaa:tier.msaa,
    shadows:tier.shadows,shadowEvery:tier.shadowEvery,shadowMap:tier.shadowMap,probe:tier.probe,
    mirrorRes:tier.mirrorRes,mirrorRate:tier.mirrorRate,audioExtra:tier.audioExtra,
    normalize:tier.normalize,catchUp:tier.catchUp,anisotropy:tier.anisotropy,
    target:QUESTION,frameMs:0,intervalMs:0,reason:pinned?'preset':'detected'
  }

  let intervals=[],fastest=Infinity,windows=0
  let bad=0,good=0,lastChange=0,ceiling=1,probeUntil=0,pixelsLocked=false
  let onChange=null
  const now=hooks.now||(()=>performance.now())
  const round2=x=>round(x*100)/100
  const still=1000/60*1.02, half=1000/30*1.04

  // Cadence. A laptop that cannot hold 60 is not made better by stripping the
  // art down to nothing: it is made better by holding a steady 30 with the
  // authored look. The target only ever relaxes, because a rAF interval
  // cannot tell "room to spare" apart from "vsync waiting".
  const period=()=>state.target
  function markChange(){lastChange=now();bad=good=0;onChange?.(state)}

  // Fixed-cost items, in the order a player stops noticing them.
  function shedFixed(){
    if(state.detail>0){
      state.detail--;state.scale=round2(min(1,state.scale*1.22));ceiling=state.scale
      state.reason='framerate';markChange();return true
    }
    // A budget that was earned back must be returned before the look is, and
    // once a larger budget has failed it is not offered again in this session.
    if(state.pixels>tierOf(state.tier).pixels){
      state.pixels=tierOf(state.tier).pixels;pixelsLocked=true
      state.reason='framerate';markChange();return true
    }
    if(state.post){state.post=false;state.reason='framerate';markChange();return true}
    if(state.shadows>0){state.shadows=0;state.reason='framerate';markChange();return true}
    if(state.mirrorRes>.5||state.mirrorRate<2){
      state.mirrorRes=.5;state.mirrorRate=max(state.mirrorRate,2.4)
      state.reason='framerate';markChange();return true
    }
    return false
  }
  function rescue(cost){
    // Shaded pixels are roughly linear in frame time, so one square-root
    // estimate lands close to the resolution that fits. From there only the
    // fixed costs are left to trade, one rung per window.
    const fit=state.scale*sqrt(state.target/cost)*1.03
    if(fit>state.minScale+.02){
      state.scale=round2(min(state.scale-.02,max(state.minScale,fit)))
      // Remember what held, so the climb back starts from a proven value.
      ceiling=state.scale
      state.reason='framerate';markChange();return true
    }
    state.scale=state.minScale
    return shedFixed()
  }
  function improve(){
    // Strictly ordered: spend the proven resolution first, then authored
    // detail, then the fixed costs, then a larger pixel budget. A rung that
    // cannot actually change anything must not fire, or the picture would
    // oscillate for ever against the rescue path.
    const top=tierOf(state.tier),cap=min(1,ceiling)
    if(state.scale<cap-1e-3){
      state.scale=round2(min(cap,state.scale+.06))
      probeUntil=now()+2400;state.reason='headroom';markChange();return true
    }
    // A known ceiling below native means the machine already said no.
    if(cap<1-1e-3)return false
    if(state.detail<2){
      state.detail++;ceiling=1;state.scale=round2(min(1,state.scale+.12))
      probeUntil=now()+2800;state.reason='headroom';markChange();return true
    }
    if(state.scale<1-1e-3){
      state.scale=round2(min(1,state.scale+.08))
      probeUntil=now()+2800;state.reason='headroom';markChange();return true
    }
    if(!state.post&&top.post){state.post=true;state.reason='headroom';markChange();return true}
    if(state.shadows<top.shadows){state.shadows=top.shadows;state.reason='headroom';markChange();return true}
    if(state.mirrorRes<top.mirrorRes){
      state.mirrorRes=top.mirrorRes;state.mirrorRate=top.mirrorRate
      state.reason='headroom';markChange();return true
    }
    // One last rung: a machine that has held every setting at full scale may
    // grow its pixel budget, up to the top tier's.
    const at=ORDER.indexOf(state.tier)
    const next=TIERS[ORDER[min(ORDER.length-1,at+1)]]
    if(!pixelsLocked&&state.pixels<next.pixels){
      state.pixels=round(min(next.pixels,state.pixels*1.35))
      state.scale=max(state.minScale,round2(state.scale-.02))
      state.reason='headroom';markChange();return true
    }
    return false
  }

  function frame(wallMs,blocked=false){
    if(wallMs<=0||wallMs>200)return false
    state.frameMs=state.frameMs?state.frameMs*.9+wallMs*.1:wallMs
    if(blocked||state.fixed)return false
    intervals.push(wallMs)
    if(wallMs<fastest&&windows<4)fastest=wallMs
    // Short windows while the machine is still being measured, longer ones
    // once it has settled, so the image stops changing under the player.
    if(intervals.length<(windows<5?24:42))return false
    const sorted=intervals.slice().sort((a,b)=>a-b)
    const med=sorted[sorted.length>>1],p90=sorted[max(0,sorted.length-9)]
    intervals.length=0;windows++
    state.intervalMs=med
    const cost=med*.6+p90*.4
    const open=windows<6
    // Drop to a 30 Hz target once, when 60 is clearly out of reach.
    if(state.target<20&&cost>26)state.target=half
    else if(state.target>20&&fastest<20&&cost<QUESTION*1.06)state.target=still
    const limit=period()*1.25
    if(cost>limit){bad++;good=0}else if(cost<period()*1.08){good++;bad=0}else{bad=good=0}
    const canChange=now()-lastChange>(open?0:1000)
    if(bad>=(open?1:2)&&canChange){
      // A rejected upgrade is not retried for a while.
      if(now()<probeUntil){ceiling=max(state.minScale,state.scale-.02);probeUntil=now()+9000}
      rescue(cost)
    }else if(good>=(state.target>20?5:7)&&now()-lastChange>(open?900:2400)&&now()>probeUntil){
      if(improve())good=0
    }
    return true
  }

  // Device pixel ratio is a request, not a promise: the pixel budget is what
  // keeps a 4K panel from asking an integrated GPU for eight million pixels.
  function ratio(w,h){
    const budget=sqrt(state.pixels/max(1,w*h))
    return max(.25,min(dpr()*state.scale,budget))
  }
  function setDetail(v){state.detail=max(0,min(2,v|0));state.reason='manual';markChange()}
  function setAuto(on=true){state.fixed=!on;state.reason=on?'auto':'preset';markChange()}
  function describe(){
    return {tier:state.tier,detail:state.detail,scale:state.scale,pixels:state.pixels,post:state.post,shadows:state.shadows,mirrorRes:state.mirrorRes,
      fixed:state.fixed,frameMs:round(state.frameMs*10)/10,target:round(state.target*10)/10,
      gpu:detection.gpu.name,vendor:detection.gpu.vendor,reason:state.reason}
  }

  return {
    state,frame,ratio,setDetail,setAuto,describe,detection,
    onchange(fn){onChange=fn;return this},
    // True on the frames that should re-render the shadow atlas.
    shadowFrame(n){return state.shadowEvery>0&&n%state.shadowEvery===0},
    get tier(){return state.tier},get detail(){return state.detail},get scale(){return state.scale},
    get fixed(){return state.fixed},get post(){return state.post},get shadows(){return state.shadows},
    get shadowEvery(){return state.shadowEvery},get shadowMap(){return state.shadowMap},
    get probe(){return state.probe},get audioExtra(){return state.audioExtra},get normalize(){return state.normalize},
    get catchUp(){return state.catchUp},get mirrorRes(){return state.mirrorRes},get mirrorRate(){return state.mirrorRate},
    get antialias(){return state.antialias},get msaa(){return state.msaa},get anisotropy(){return state.anisotropy},
    get pixels(){return state.pixels},get target(){return state.target},get label(){return state.tier}
  }
}
