import {linuxLimits,isolationVerified} from './isolation.mjs'

// Do not initialize PDF.js, Tesseract or stdin before checking the effective limits.
try{
  if(!isolationVerified(linuxLimits()))throw Error('isolation')
  await import('./scan.mjs')
}catch{
  console.log(JSON.stringify({status:'quarantine',publish:false}))
  process.exitCode=1
}
