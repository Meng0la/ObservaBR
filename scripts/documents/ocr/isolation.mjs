import {readFileSync, readdirSync} from 'node:fs'

const read=path=>readFileSync(path,'utf8').trim()
const cgroup=name=>read('/sys/fs/cgroup/'+name)

export function linuxLimits(){
  return {
    status:read('/proc/self/status'),
    interfaces:readdirSync('/sys/class/net'),
    mounts:read('/proc/self/mountinfo'),
    memory:cgroup('memory.max'),swap:cgroup('memory.swap.max'),
    pids:cgroup('pids.max'),cpu:cgroup('cpu.max')
  }
}

function bounded(value,max){
  return /^[1-9]\d*$/.test(value)&&Number(value)<=max
}

export function isolationVerified({status,interfaces,mounts,memory,swap,pids,cpu}){
  const fields=new Map(status.split('\n').map(line=>line.split(/:\s+/)))
  const uid=fields.get('Uid')?.split(/\s+/)??[]
  if(uid.length!==4||!uid.every(id=>bounded(id,4294967294)))return false
  if(fields.get('NoNewPrivs')!=='1'||fields.get('Seccomp')!=='2')return false
  for(const name of ['CapInh','CapPrm','CapEff','CapBnd','CapAmb']){
    if(!/^0+$/.test(fields.get(name)))return false
  }
  if(interfaces.length!==1||interfaces[0]!=='lo')return false
  if(!bounded(memory,768*1024*1024)||swap!=='0'||!bounded(pids,48))return false
  const quota=cpu.match(/^([1-9]\d*) ([1-9]\d*)$/)
  if(!quota||!bounded(quota[2],Number.MAX_SAFE_INTEGER)||Number(quota[1])>Number(quota[2]))return false

  const rows=mounts.split('\n').map(line=>line.split(' '))
  const roots=rows.filter(row=>row[4]==='/')
  const temps=rows.filter(row=>row[4]==='/tmp')
  if(roots.length!==1||temps.length!==1||!roots[0][5]?.split(',').includes('ro'))return false
  const tmp=temps[0]
  const flags=tmp[5]?.split(',')??[]
  const separator=tmp.indexOf('-')
  if(separator<6||tmp[separator+1]!=='tmpfs'||!['rw','noexec','nosuid','nodev'].every(f=>flags.includes(f)))return false
  const size=tmp[separator+3]?.match(/(?:^|,)size=([1-9]\d*)k(?:,|$)/)
  return Boolean(size&&bounded(size[1],16*1024))
}
