-- Synthetic private rehearsal database; never run against production.
\set ON_ERROR_STOP on
SET search_path=observabr,public,extensions;
INSERT INTO source_documents(sha256,raw)
SELECT encode(pg_catalog.sha256(convert_to('{"dados":[{"fixture":true}]}','UTF8')),'hex'),convert_to('{"dados":[{"fixture":true}]}','UTF8');
INSERT INTO records(kind,id,owner,title,date,amount,data,source_url,api_url,field,sha256,search_text)
SELECT 'expense',repeat('a',64),'123','Synthetic expense','2026-04-01',-10.25,
'{"year":2026,"month":4,"gross":"10.25","withheld":"0.00","fixture":true}'::jsonb,
'https://www.camara.leg.br/','https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas','/dados/0',sha256,'synthetic expense'
FROM source_documents;
UPDATE records SET title='Synthetic revised expense',amount=10.25 WHERE kind='expense';
INSERT INTO record_aliases(kind,alias_id,record_id,sha256,field,plan_sha256)
SELECT 'expense',repeat('b',64),repeat('a',64),sha256,'/dados/0',repeat('c',64) FROM source_documents;
INSERT INTO collection_jobs(key,kind,task) VALUES('fixture-job','expense','{"owner":"123","year":2026,"month":4}'::jsonb);
INSERT INTO collection_cycles(id,job_key,scope_from,scope_to,mode) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','fixture-job','2026-04-01','2026-04-30','backfill');
INSERT INTO collection_observations(cycle_id,kind,id,sha256,field)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','expense',repeat('a',64),sha256,'/dados/0' FROM source_documents;
INSERT INTO collection_receipts(cycle_id,page,sha256,source_rows,published_rows)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,sha256,1,1 FROM source_documents;
INSERT INTO api_snapshots(id,resource,external_id,api_url,sha256,payload,original)
SELECT 'fixture-snapshot','expense','123','https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas',sha256,'{"fixture":true}'::jsonb,true FROM source_documents;
