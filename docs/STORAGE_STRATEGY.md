# Armazenamento híbrido — planejamento
Backfill de 2026: arquivo anual oficial medido com 128.906 linhas em 4.802.417 bytes ZIP e 48.101.007 CSV. Staging privado local, sem mover produção. Piloto PostgreSQL isolado cresceu de 16.881.331 para 18.200.243 bytes, incluindo 215 novos registros, snapshots, índices e filas; não extrapolar como densidade universal. Rota de cobertura separa observações parciais de escopos completos. Estratégia e números em BACKFILL_STRATEGY.md/BACKFILL_METRICS.json.
Medição de 26/11/2026: banco remoto 21.124.787 bytes; records 2.433.024 de tabela + 3.244.032 de índices; revisões 2.039.808 + 81.920. Não extrapolar uma taxa diária a partir de um snapshot. A prova local com dados reais, Parquet/Zstandard e DuckDB está em preparação; produção permanece inteiramente no PostgreSQL.

Hoje todos os registros, documentos e revisões residem em PostgreSQL. Antes de arquivar, medir bytes por tipo, crescimento diário, p95 de consultas, WAL, tempo de backup e custo de restauração.
Hot mantém registros consultados e índices no PostgreSQL. Warm preserva PostgreSQL com índices e eventual particionamento baseado em volume e planos EXPLAIN. Cold prevê Parquet comprimido com Zstandard em R2/S3 e consultas DuckDB.
Cada objeto futuro deverá ter manifesto com origem, SHA-256, coletor, período, esquema e contagem. Arquivamento exige conferência antes de retirar dados do hot, procedimento reversível e teste de restauração. Definir retenção por base legal e finalidade, com acesso restrito ao bruto.
A fila persistente e os checkpoints atuais são por página. Coletas repetidas fazem upsert, mas exclusões na origem e identidade de lançamentos corrigidos exigem conciliação. Planejar ETag/Last-Modified, cache e lotes após medir. Monitorar atraso da fila, falhas, bytes, duplicatas, latência e custo por milhão de registros.


Arquivo oficial anual 2025 medido: ZIP 5.998.720 bytes; CSV expandido 62.723.068 bytes, 170.615 linhas. SHA-256 ZIP 9a2a43eb0261b0311c48b1f6ed298c64c20107fa20b82a7375718bbd52bf60df. Bytes mantidos privados; POC local usa projeção sem CPF. Não houve movimentação de produção.

## Prova local executada

`scripts/storage-poc.ts` exige banco local isolado com nome engineering. Lê o ZIP verificado, valida colunas e valores e importa a projeção analítica completa em schema analysis. Instalação privada @duckdb/node-api em .tools/analysis, sem dependência no runtime. Linha + hash de arquivo identificam a observação; não se presume identidade equivalente a um lançamento da API. JSON guarda dinheiro como string e PostgreSQL/Parquet usam DECIMAL/NUMERIC(18,2).

| Formato da mesma projeção | Bytes | Tempo mediano de count/sum, 5 repetições locais |
| --- | ---: | ---: |
| CSV | 13.046.084 | 110,18 ms |
| JSON | 21.408.053 | 315,06 ms |
| PostgreSQL com PK | 20.316.160 | 69,38 ms |
| Parquet/Zstandard | 875.620 | 7,96 ms |

Todos recuperaram 170.615 observações e soma exata 214.501.878,24. Dados de resultado em STORAGE_POC_RESULTS.json. SQLs de análise não incluem CPF, nomes de fornecedores ou documentos brutos. Esta comparação não é benchmark de nuvem: máquina única, caches aquecidos, projection parcial de campos, PostgreSQL com índice e arquivos sem PK. Compressão e scan eficiente demonstram utilidade futura; não demonstram segurança de remoção do hot nem substituem a evidência original. Nenhum registro de produção foi arquivado.

Banco atual mantém registros e histórico em PostgreSQL; não há justificativa de particionamento em 21 MB. Preservar índices existentes até observar carga real: os índices GIN trigram/FTS atendem operadores diferentes. O índice parcial collection_ready é novo somente no schema local e foi observado em EXPLAIN do consumidor. JSONB e relações normalizadas devem evoluir por benefício medido. Backups e recuperação estão em BACKUP_RECOVERY.md; destino externo pendente.


## Diagnóstico R2 — 01/12/2026
O mantenedor informou a criação do bucket privado Standard `observabr-data-lake` e o cadastro dos secrets `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` e variáveis `R2_ENDPOINT`, `R2_BUCKET`, `R2_REGION`. Os valores secretos não foram consultados. Workflow manual `.github/workflows/r2-diagnostic.yml` testa somente um pequeno objeto sintético por execução, restrito à main, com endpoint HTTPS R2 validado, AWS CLI do runner, upload condicional, leitura de metadados, download e comparação SHA-256/bytes. Objeto retido em `_diagnostics/r2/` para inspeção; sem exclusão remota, sem acesso ao banco, sem dependências novas, sem cron. Teste real pendente de merge autorizado e execução manual. Rollback: reverter o workflow; objetos de teste podem ser removidos individualmente pelo mantenedor. Não mover evidências, criar serviços pagos ou alterar a API até a prova de recuperação.


## Piloto de exportação Parquet — 01/12/2026
Diagnóstico R2 run 46634597756 aprovado: upload/download de 65 bytes e SHA-256 a40e001df7e11df76a67024b951446833e9591ebd2980a462ec9c3bbc9b7335d conferidos. Próximo passo: workflow manual `storage-parquet-pilot.yml`, inicialmente dry-run. Recorte mensal de 2025/2026 com limite de 5.000 registros (falha se exceder), máximo 16 MiB de projeção e 5 MiB Parquet. Usa a credencial de leitura já existente, transação read-only repeatable read, projeção explícita sem CPF/fornecedor nem documento bruto, valores DECIMAL(18,2), status financeiro conforme API e ponteiros de evidências (originais continuam no PostgreSQL). DuckDB Python 1.4.5 LTS, wheel CPython 3.12 Linux x64 com SHA-256 fixado, instalado apenas no runner; nenhum novo pacote do runtime. Teste sintético sem credenciais em PR; comparação linha a linha, tipo, contagem, unicidade e totais. `publish` manual na main grava somente dois objetos privados sob `pilot/v1/`, chave de conteúdo SHA-256, PUT condicional e download verificado; manifesto por último. Mesmo conteúdo reutiliza chave, versões alteradas não se sobrescrevem. Não é ainda exportação incremental de todas as fontes nem armazenamento de evidências completas, catálogo ativo, substituição da API, backup restaurável integral ou redução de espaço. Não criar cron, não apagar registros. Rollback: reverter PR; manter objetos privados ou remover exclusivamente o piloto após aprovação; nenhum schema/deploy necessário. Validação real pendente.


## Exportação em lote — 01/12/2026
Piloto abril/2026 aprovado em dry-run 46636523806 e publish 46637092885: 2.303 registros, 39 pendentes, JSON 1.848.353 bytes, Parquet 141.628 bytes (92,34% menor), manifesto 1.237 bytes, SHA-256 Parquet 877cb4c055c82fcfc4db0bfdf5fc644c958166224277844bf7825409fddaed90 conferido após download. Sem exclusão no PostgreSQL. Novo workflow manual `storage-parquet-batch.yml` descobre competências indexadas (all ou ano 2023–2026), exporta todas em um snapshot repeatable read read-only, recusa competências inválidas/fora do escopo, acima de 5.000 linhas/mês, 50.000/lote, 48 competências, 64 MiB JSON ou 40 MiB Parquet. Não há truncamento silencioso; valida todas as partições antes do primeiro PUT. Reutiliza formato v1 e chaves content-addressed do piloto; publicação parcial em caso de erro remoto é recuperável por reexecução, sem sobrescrita e sem catálogo ativo. Relatório agrega contagens e valores DECIMAL; ausência de competência não significa ausência de despesas. Dry-run primeiro, publish só após autorização. Sem cron, migration, mudança de API ou deploy. Limites por execução não garantem franquia global R2; monitorar uso. Rollback: reverter PR, preservar objetos e não remover registros do banco. CI e lote real pendentes.
