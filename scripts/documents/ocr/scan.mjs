import {createHash} from 'node:crypto'
import {createCanvas} from '@napi-rs/canvas'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import tesseract from 'tesseract.js'
import portuguese from '@tesseract.js-data/por'

const maxBytes=2*1024*1024
const deadline=setTimeout(()=>process.exit(2),40000)
const normalize=s=>s.normalize('NFC').replace(/\s+/gu,' ').trim()
const refuse=()=>{throw Error('quarantine')}

async function scan(){
  const term=normalize(process.argv[2]||'')
  if(process.argv.length!==3||term.length<3||term.length>120)refuse()
  let length=0
  const chunks=[]
  for await(const chunk of process.stdin){
    length+=chunk.length
    if(length>maxBytes)refuse()
    chunks.push(chunk)
  }
  const bytes=Buffer.concat(chunks)
  if(bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-1024).includes('%%EOF'))refuse()
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const task=getDocument({data:Uint8Array.from(bytes),verbosity:0,stopAtErrors:true,
    maxImageSize:12_000_000,disableFontFace:true,useSystemFonts:false,useWorkerFetch:false,
    enableXfa:false,useWasm:false,isEvalSupported:false})
  let worker
  try{
    const pdf=await task.promise
    if(pdf.numPages<1||pdf.numPages>5)refuse()
    worker=await tesseract.createWorker('por',tesseract.OEM.LSTM_ONLY,{
      langPath:portuguese.langPath,gzip:true,cacheMethod:'none',errorHandler:refuse})
    const mentions=[],pages=[]
    let size=0
    for(let index=1;index<=pdf.numPages;index++){
      const page=await pdf.getPage(index)
      const {width,height}=page.getViewport({scale:1})
      if(!Number.isFinite(width+height)||Math.min(width,height)<1)refuse()
      const viewport=page.getViewport({scale:Math.min(4,2100/Math.max(width,height))})
      const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height))
      await page.render({canvasContext:canvas.getContext('2d'),viewport,annotationMode:0}).promise
      const {data}=await worker.recognize(canvas.toBuffer('image/png'))
      const text=normalize(data.text)
      size+=text.length
      if(size>200000||!text||!Number.isFinite(data.confidence))refuse()
      pages.push({page:index,characters:text.length,confidence:data.confidence})
      const match=new RegExp(RegExp.escape(term),'giu')
      for(const found of text.matchAll(match)){
        if(mentions.length>=50)refuse()
        mentions.push({page:index,method:'ocr',snippet:text.slice(Math.max(0,found.index-80),found.index+found[0].length+80)})
      }
      page.cleanup()
    }
    return {sha256,version:'scan-por-v1',pages,mentions,status:'review',publish:false}
  }finally{
    await worker?.terminate()
    await task.destroy()
  }
}

try{
  console.log(JSON.stringify(await scan()))
}catch{
  console.log(JSON.stringify({status:'quarantine',publish:false}))
  process.exitCode=1
}finally{clearTimeout(deadline)}
