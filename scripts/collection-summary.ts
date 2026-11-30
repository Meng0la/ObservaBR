type Summary={mode?:string;status?:string;batches?:number;tasks?:number;requests?:number;records?:number;newRecords?:number;updatedRecords?:number;evidenceDocuments?:number;failures?:number;permanentFailures?:number;durationMs?:number;temporalCoverage?:{kind:string;from:string|null;to:string|null;records:number}[]}
export function renderCollectionSummary(raw:string){
 if(!raw.trim())throw Error('Resumo estruturado vazio')
 const r=JSON.parse(raw) as Summary
 const coverage=(r.temporalCoverage??[]).map(x=>`${x.kind}: ${x.from??'sem data'} → ${x.to??'sem data'} (${x.records})`).join('; ')||'sem alteração'
 return `## Coleta geral autônoma\n\n- Modo final: ${r.mode??'indisponível'}\n- Estado: ${r.status??'indisponível'}\n- Lotes consecutivos: ${r.batches??0}\n- Tarefas: ${r.tasks??0}\n- Requisições oficiais: ${r.requests??0}\n- Registros observados: ${r.records??0}\n- Novos: ${r.newRecords??0}\n- Atualizados: ${r.updatedRecords??0}\n- Evidências: ${r.evidenceDocuments??0}\n- Falhas: ${r.failures??0}\n- Falhas permanentes: ${r.permanentFailures??0}\n- Cobertura temporal: ${coverage}\n- Duração: ${r.durationMs??0} ms\n`
}
if(process.argv[1]?.endsWith('collection-summary.ts'))process.stdout.write(renderCollectionSummary(process.env.OBSERVABR_SUMMARY_JSON??''))
