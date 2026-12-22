// Desenho vetorial decorativo do Congresso Nacional. Sem dados ou recursos externos.
export function congress(){
  const node=(tag,attrs)=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [name,value] of Object.entries(attrs))element.setAttribute(name,value)
    return element
  }
  const svg=node('svg',{viewBox:'0 0 480 244','aria-hidden':'true',fill:'none',
    stroke:'currentColor','stroke-width':1.5,'stroke-linejoin':'round'})
  const path=(d,attrs={})=>svg.append(node('path',{d,...attrs}))
  const paper={fill:'var(--bg)'},shade={fill:'var(--accent-bg)'}
  svg.append(node('circle',{cx:310,cy:103,r:76,fill:'var(--brand)',stroke:'none',opacity:.13}))
  path('M13 132h81m-54-7h82M330 67h107m-89 7h63M112 65h53m-80 7h64',{opacity:.4})
  path('M0 188h480M10 192h457M29 200h114m201 0h103')
  path('M196 93h59v9h-59zM196 125h59v8h-59z',shade)
  for(const x of [175,234]){
    path(`M${x} 171V22l29-6v155Z`,paper)
    path(`M${x+29} 16l13 6v149h-13Z`,shade)
    for(let y=28;y<168;y+=5)path(`M${x+1} ${y}l27 -5M${x+30} ${y-5}l11 5`,{'stroke-width':.75})
  }
  path('M46 169C56 116 145 116 158 169Z',paper)
  path('M55 169Q64 136 102 130M65 169Q72 138 102 130M76 169Q82 139 102 130M88 169Q92 140 102 130')
  path('M277 112H446Q426 164 362 166Q299 164 277 112Z',paper)
  path('M280 118H443M285 126Q311 164 362 166Q325 162 303 126Z',shade)
  path('M20 168H460V174H20ZM38 174H442V188H38Z',paper)
  for(let x=44;x<440;x+=8)path(`M${x} 175v12`,{'stroke-width':3})
  path('M108 216L251 169H266L186 216ZM251 169L153 216',paper)
  path('M25 216H455M42 224H207m18 0h108m15 0h81M88 231h44m37 0h92m31 0h90',{opacity:.6})
  return svg
}
