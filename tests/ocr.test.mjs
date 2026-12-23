import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {deflateSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const entry=new URL('../scripts/documents/ocr/scan.mjs',import.meta.url)
const {createCanvas}=createRequire(entry)('@napi-rs/canvas')

// Documento sintético com uma única imagem sem camada de texto.
function imageOnly(){
  const canvas=createCanvas(1200,480)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,1200,480)
  ctx.fillStyle='black'
  ctx.font='bold 64px sans-serif'
  ctx.fillText('DOCUMENTO OFICIAL',95,170)
  ctx.fillText('EDUCAÇÃO PÚBLICA',95,300)
  const rgba=ctx.getImageData(0,0,1200,480).data
  const raster=deflateSync(Buffer.from(rgba.filter((_,i)=>i%4===0)))
  const stream='q 600 0 0 240 0 0 cm /Im0 Do Q'
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 240] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /XObject /Subtype /Image /Width 1200 /Height 480 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length '+raster.length+' >>\nstream\n'+raster.toString('latin1')+'\nendstream',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream']
  let pdf='%PDF-1.4\n'
  const offsets=[]
  for(const [i,obj] of objects.entries()){
    offsets.push(pdf.length)
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  }
  const start=pdf.length
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')
  return Buffer.from(pdf+'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n'+start+'\n%%EOF\n','latin1')
}
function run(input){
  if(process.env.OBSERVABR_OCR_CONTAINER==='1'){
    return spawnSync('sh',[fileURLToPath(new URL('isolated.sh',entry)),'documento oficial'],
      {input,encoding:'utf8',timeout:55000,maxBuffer:100000})
  }
  return spawnSync(process.execPath,['--max-old-space-size=384',fileURLToPath(entry),'documento oficial'],
    {input,encoding:'utf8',timeout:45000,maxBuffer:100000})
}
test('OCR português reconhece imagem em PDF sem texto original',()=>{
  const bytes=imageOnly()
  assert.equal(bytes.includes('DOCUMENTO'),false)
  const result=run(bytes)
  assert.equal(result.status,0,result.stderr)
  const out=JSON.parse(result.stdout)
  assert.equal(out.sha256,createHash('sha256').update(bytes).digest('hex'))
  assert.equal(out.publish,false)
  assert.equal(out.mentions[0].page,1)
  assert.match(out.mentions[0].snippet,/EDUCAÇÃO PÚBLICA/i)
  assert.ok(out.pages[0].confidence>0)
})
test('rejeita PDF corrompido e entrada acima da cota',()=>{
  for(const input of [Buffer.from('%PDF-1.4\n%%EOF'),Buffer.alloc(2097153)]){
    const result=run(input)
    assert.equal(result.status,1)
    assert.deepEqual(JSON.parse(result.stdout),{status:'quarantine',publish:false})
  }
})
