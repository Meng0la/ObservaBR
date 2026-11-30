# Engenharia de dados — validação em andamento

## Automação proposta — 30/11/2026

O workflow geral recebeu contrato testável para quatro disparos por hora, gate desativado por padrão, anos 2026/2025/2023/2024, dez tarefas, doze requisições e 180 segundos. O horário foi separado do Scout complementar e ambos conservam `scout-production`; o lock PostgreSQL permanece a defesa final. O resumo operacional foi ampliado sem schema novo para separar inserções, atualizações, evidências, falhas permanentes e cobertura temporal. Testes direcionados validam schedule, limites, gate, concorrência e não repetição de dead-letter. Nenhuma execução remota ou ativação faz parte desta mudança.

## P2 — refresh após a primeira página (27/11/2026)
O modo agora é persistido e imutável por ciclo, preservando a reserva de sincronização em todas as páginas, falhas e reinicializações. A auditoria das transições relacionadas e o plano de rollback estão em REFRESH_CYCLE_AUDIT.md. Migration nova exclusivamente local; nenhum merge/deploy ou alteração de dados de produção. A sincronização de collection_requests do P2 anterior permanece coberta pelos testes.

Suíte local: 40 testes aprovados, dois contratos externos opcionais ignorados; typecheck/build passaram. Testes incluem restart em backend PostgreSQL distinto, múltiplas páginas, backoff, reserva 1/5 sob backfill recente contínuo, justiça entre refreshes, falha no claim, concorrência, complemento sem ciclo e isolamento de checkpoint incompatível. Migration validada com legado, RLS e reader/writer em banco descartável. Nenhuma coleta real ou migração remota nesta correção.

## P2 — sincronização do pedido após falha (27/11/2026)
Corrigido o achado do PR #1 em general-batch.ts: o pedido da interface deixava de acompanhar o resultado do consumidor geral. A sincronização agora ocorre junto da atualização de falha, dentro da mesma transação. dead/quarantined são publicados como failed; failed da tarefa, enquanto houver tentativa automática pendente, mantém o pedido running. Ao iniciar uma nova tentativa, pedidos failed voltam a running; persist continua concluindo em done. A vinculação de um segundo pedido a uma tarefa em backoff usa a mesma regra, sem encaminhar erro terminal indevido. Pedidos já concluídos não são reabertos pela sincronização.

Regressão no PostgreSQL e pontos HTTP POST /api/requests e GET /api/requests/:id: erro 503/Retry-After, segundo pedido durante espera, proibição de retry antecipado, reabertura e sucesso. O teste de validação/dead-letter também verifica status failed na quarentena, running na nova tentativa e failed ao esgotar as tentativas. Seis testes focados passaram; suíte completa com 34 aprovados e dois contratos externos opcionais ignorados, typecheck/build aprovados. Mantidos avisos conhecidos de chunks e depreciações. Análise de segurança local: SQL parametrizado, status limitado a valores estáticos e nenhuma mudança de privilégios ou exposição de dados; CI executará CodeQL e scanner de segredos.

Sem migration nova. A ordem de publicação da fase permanece schema validado antes do runtime; esta correção adiciona somente código ao PR em Draft, sem merge/deploy automático. Rollback por revert do commit em PR autorizado preserva schema, evidências e checkpoints, mas restaura o defeito de status; não usar reset ou alteração em massa de pedidos como rollback. Nenhuma reparação de pedidos ou coleta foi executada em produção.

Commit a3f9870 enviado ao PR #1. CI aprovada em https://github.com/Meng0la/ObservaBR/actions/runs/45978864664 (verify, secrets e CodeQL); o apontamento P2 foi marcado como resolvido após essa validação. O checkpoint documental posterior não altera o código testado.

Extensão de Backfill e atualização contínua implementada após a auditoria independente: consulte BACKFILL_STRATEGY.md e BACKFILL_METRICS.json. Há política anual ordenada, seed limitado com plano por hash, consumidor multi-ano, reserva persistente de revalidação e API de cobertura com datas separadas. Baseline remoto confirmado e preservado. Piloto isolado passou de 100 para 200 despesas, 160 para 173 proposições e 1.585 para 1.685 votações, incluindo recortes de 2026. Cadastro histórico incluiu duas identidades, sem substituir filiações atuais; as 109 proposições antigas sem data continuam explicitamente pendentes. Arquivo anual 2026 avaliado em staging (128.906 linhas, 4,8 MB ZIP), sem promoção ao índice.

Etapa iniciada em 26/11/2026 na branch data-engineering-controlled-ingestion. Produção preservada; não houve conciliação remota, deploy desta branch ou ativação de coleta geral. Este relatório é incremental e não declara a etapa inteira concluída.

## Conciliação de despesas: validada em isolamento
O erro histórico da fila é `Chaves ambíguas na página da Câmara`, página 2, deputado 204379/2025. Os bytes atuais da página 1 coincidem com a evidência arquivada (SHA-256 45e6d8b1c8211648e853db40171eb4a3b0231717bc6d5a45ad0b1b95f5a5fcc5). A página 2 tem SHA-256 782311775ed762bc3d254f4faca0f85b4a61594ae0c562a41847183b9a133d1e. Ambas possuem 100 linhas e hoje passam no parser versionado; não foi atribuída ao parser atual uma falha que ele não reproduz.

Foi reproduzida a falha operacional: os 100 IDs já publicados diferem dos calculados pelo parser atual para os mesmos ponteiros e bytes. Retomar sem conciliar produziu 200 registros para apenas 100 posições de evidência e duplicou o total de -68.934,10 para -137.868,20. Essa reprodução ocorreu somente numa cópia descartável, observabr_engineering, preservada para inspeção.

Na página 2 há três grupos de códigos documentais repetidos, incluindo registros sem código. Entre os atributos variáveis estão competência, número documental, fornecedor, data e valores. Coincidência de código não é duplicidade comprovada. O algoritmo composto atual já distingue esses casos; a correção é migrar o acervo antigo com evidência e impedir publicação silenciosa de identidades incompatíveis.

O novo script é dry-run por padrão e gera plano imutável por hash. Valida SHA-256, ponteiro, título, competência, data, fornecedor publicável, documento e componentes NUMERIC. Aplicação exige --apply e --expected-plan; destinos já ocupados abortam sem excluir linhas. O plano de 100 mudanças tem SHA-256 57d97ffbb63c1f966e821407a342325679cf3b8fdaf50beb7248327691ace4cf. Aplicação remota também exige --allow-remote e autorização operacional do mantenedor.

Na cópia limpa observabr_engineering_validated: 100 registros e total -68.934,10 preservados; criados 100 aliases; histórico anterior mantido sem reescrever seu JSON. O novo ID recebe evento de conciliação com o snapshot anterior. Após coletar as duas páginas: 200 registros, total -106.778,23. Repetir as duas páginas preservou ambos os valores. Dry-run posterior mostrou zero mudanças. API resolve URLs antigas pelos aliases; novo schema ainda não foi aplicado em produção.

Dois testes de regressão aprovados inicialmente: atributos que distinguem lançamentos com código repetido; dry-run, plano obrigatório, preservação de valor/histórico, alias pelo ponto de entrada HTTP e bloqueio de republicação incompatível. Resultados finais da suíte serão registrados após a auditoria das filas.

## Auditoria inicial da fila
Snapshot remoto somente de leitura: 2.616 tarefas; 1.581 nominais aguardando com prioridade 15, 513 despesas e 513 proposições com prioridade 20. A ordenação fixa permite que os nominais atrasem os demais tipos. Há uma despesa falha na página 2 e atualizações gerais vencidas. O worker contínuo drena todas as páginas de uma tarefa, sem orçamento por página, e não tem dead-letter. O agendamento complementar existente permanece separado e inalterado.

## Medição inicial remota
Banco: 21.124.787 bytes; 14 conexões observadas incluindo serviços internos/inspeção, sem atribuir todas à aplicação. records: 2.433.024 bytes de tabela e 3.244.032 de índices. data_revisions: 2.039.808 + 81.920 bytes. collection_jobs: 540.672 + 212.992 bytes. source_documents: 286.720 + 16.384 bytes físicos. Essas medições não são uma taxa de crescimento; falta janela temporal para isso.

## Piloto da fila geral — isolamento
Cinco páginas e 448 registros; total API -199.256,02, preservado sem alteração. Ciclo completo observou/validou/publicou 448 posições; ciclo iniciado no antigo checkpoint foi marcado partial (248 posições), sem afirmar cobertura integral. Dois lotes do ciclo completo: três páginas/143.898 bytes/3,790516 s e duas páginas/72.716 bytes/2,313503 s. Workflow apenas manual; fairness, retomada, limite de tarefas, quarentena, Retry-After e dead-letter têm testes. Um diagnóstico inicial comparou fornecedor bruto com versão suprimida e interrompeu o piloto; corrigido para comparar publicResponse e retomado apenas na cópia isolada. Mensagens de diagnóstico passaram a apresentar apenas nomes de campos, preservando a supressão de identificadores pessoais.

Arquivo anual oficial 2025: 170.615 linhas, 5.998.720 bytes ZIP e 62.723.068 CSV; CRC e SHA verificados. No recorte 204379/2025 há 314 linhas e 384.353,42, sem negativos. API coletada tem 448 linhas, 322 negativas, -199.256,02. Dos lançamentos API, 282 possuem código documental encontrado nesse recorte anual. Não equivale a match unívoco de lançamento. A documentação confirma ideCadastro como o ID da API e avisa que documento pode se repetir. Divergência preservada: nenhum sinal invertido nem registro excluído. Referências oficiais em DATA_SOURCES.md.

Conferência aritmética adicional dos mesmos bytes, usando centavos BigInt: 134 linhas satisfazem líquido = documento - glosa; outras 314 satisfazem líquido = glosa - documento e não a primeira igualdade; zero fora desses grupos. É uma inconsistência observada em relação à fórmula descrita pela documentação CEAP, sem comprovar sua causa ou autorizar corrigir sinais. Nem igualdade da contagem 314 nem coincidência de código documental demonstram identidade entre as duas bases. Diagnóstico privado contém somente contagens.

## Lotes, cobertura e limites

Novo consumidor processa uma página por claim, com justiça persistente por tipo; testes demonstram despesa e proposição atendidas mesmo com backlog nominal de prioridade superior. Recupera jobs running após obter o mesmo advisory lock 6211501; Session pooler 5432 mantém a sessão, Transaction pooler 6543 é recusado. Workflow collection.yml é manual e compartilha concurrency scout-production, sem modificar scout.yml. Limites validados antes de seed ou conexão; pedidos de busca são preparados em até cinco por lote quando há capacidade. Fanout dos produtores reserva até 200 posições por página. Timeout externo encerra o processo; SIGTERM termina após a página atômica corrente. Uma interrupção forçada mantém recibos e permite recuperar o checkpoint.

Retry exponencial com jitter e Retry-After, até max_attempts; erro de normalização preserva bytes em quarentena. Não há retorno automático de dead/quarantined à fila. O ponto de entrada contínuo geral usa o mesmo consumidor limitado e justo da CLI, em vez de drenar páginas sem orçamento. Os modos complementares seguem separados; nenhum consumidor contínuo geral foi iniciado em produção. A atualização incremental é revalidação periódica por upsert e recibo, sem afirmar ETag/CDC não implementado. Mudança de chave externa permanece sujeita à conciliação. Ausência em ciclo completo vira observação de ausência, não exclusão ou acusação; teste preserva o registro. Ciclo parcial não atesta remoção. Não há rotina de purge de evidências/revisões.

OpenAPI atual confirma paginação nos quatro recursos de listagem; votos nominais não têm pagina/itens. Próximo link nominal inesperado exige revisão do contrato, sem fabricar parâmetros. Resposta vazia conserva o significado institucional; não significa ausência de atividade. Páginas finais contíguas provam apenas fim da listagem recebida, não total independente da instituição. Retotalizações e páginas mutáveis entre chamadas continuam riscos de snapshot da fonte.

## Armazenamento, backup e migrations

POC executada sobre 170.615 linhas do arquivo oficial: igualdade de count e soma exata 214.501.878,24 nos quatro formatos. CSV projetado 13.046.084 B, JSON 21.408.053 B, PostgreSQL com PK 20.316.160 B, Parquet/Zstandard 875.620 B. Scans medianos locais 110,18/315,06/69,38/7,96 ms. Limites da comparação e reproducibilidade em STORAGE_STRATEGY.md e STORAGE_POC_RESULTS.json. Nenhum arquivamento frio remoto.

Backup AES-GCM com login dedicado: round-trip autenticado e restauração em outro banco PostgreSQL passaram; 3.110 registros, 2.094 revisões, 100 aliases, zero hashes brutos inválidos. Chave errada e corrupção são rejeitadas nos testes. Procedimento em BACKUP_RECOVERY.md. Destino privado externo e agendamento permanecem pendentes; não chamar o ensaio local de backup externo ativo.

Schema histórico local/remoto: sete componentes do catálogo iguais, incluindo permissões e RLS. Registradas somente duas entradas ausentes de baseline; cinco versões históricas alinhadas, sem reset/reaplicação. Migration nova validada em banco vazio com 17 tabelas RLS; reader sem bruto, writer com aliases e backup com leitura própria. Detalhes em MIGRATION_RECONCILIATION.md. Novo schema não aplicado em produção.

## Métricas e consultas

data-metrics.ts exporta snapshots privados com tamanho de tabelas/índices, média de JSONB, conexões, fila por tipo/estado, idade por tipo, ciclos completos/parciais, quarentena e taxas dos lotes em 24 h. Alertas configuráveis em 70/85/95; limite padrão de banco 500 milhões de bytes e fila 10 mil. Crescimento só é calculado entre snapshots datados e não deve ser projetado mensalmente a partir de minutos. Métricas de requests/bytes de run interrompido podem ser incompletas; recibos persistentes continuam a evidência da publicação. Egress faturado e quota de conexões precisam do painel do provedor, sem inferir tráfego a partir de tamanho de tabela.

EXPLAIN remoto anterior: filtro de despesas por owner usa records_owner e top-N sort, execução 2,85 ms; FTS usa records_fts, execução 0,673 ms com planejamento frio 51,449 ms. São amostras, não p95. Consulta local do novo consumidor usou collection_ready em Bitmap Index Scan; amostra de filtro sem elegíveis mediu 2,235 ms sem índice/1,327 ms com índice. Não atribuir causalidade/performance sustentada a essa única comparação aquecida. Não foram removidos índices nem introduzido particionamento. Normalizar entidades/relações progressivamente após comprovar benefício.

## Qualidade e produção

Preservado caso 2520670-66: 286 Sim + 116 Não = 402 no placar; mais uma Obstrução e um Artigo 17 = 404 IDs nominais distintos. Não houve exclusão de duplicatas para forçar igualdade. Ausência de duplicata por ID não exclui retificação fora do snapshot; mantenha horários, revisão e fonte. VOTE_AUDIT.md registra fontes por campo. Frequência e Atividade está somente no ROADMAP, sem horas ou ausências inferidas.

Smoke HTTPS público aprovado nesta etapa para /api/health, resumo, filtros reais, CSV, placar 402/404, evidências e entradas inválidas. Sem deploy desta branch. Render permanece com healthcheck TCP; render.yaml já recomenda /api/health, cujo retorno HTTPS foi verificado. Não foi alterado o serviço nem criado recurso duplicado; adoção do healthcheck no serviço existente exige configuração operacional, não novo Blueprint. Não foram criados pings de manutenção de atividade.

Inspeção com a skill Render Monitor confirmou plano Free, not_suspended e deploy anterior live no commit 8124696; healthCheckPath vazio. Consulta de logs com nível error não retornou entradas. Isso é um snapshot de monitoramento, não garantia de disponibilidade ou ausência de erro fora da janela.

## Validação e pendências operacionais

Suíte local: 26 testes aprovados, dois contratos externos ignorados no comando padrão, nenhuma falha após serializar os arquivos que compartilham banco/lock. Contratos externos executados separadamente: nove testes aprovados, sem ignorados. A primeira execução paralela teve uma disputa legítima de lock entre testes, corrigida na configuração do runner; o teste de exclusão mútua permanece. Typecheck inclui scripts e passou; build passou, preservando aviso anterior de chunks maiores que 500 kB e depreciações Fastify/pg. Verificação final de branch será registrada no próximo checkpoint.

Após unificar o consumidor contínuo geral com a CLI, sete testes de fila e worker passaram novamente e typecheck passou. Build repetido com segredo sentinela: ausente nos 20 arquivos publicados. Nenhuma alteração visual, biblioteca de produção ou tecnologia de runtime adicionada. DuckDB Node API 2.0.1-r.1 instalado apenas na pasta privada da POC. Auditoria das quatro referências e decisões de licença em REFERENCE_ARCHITECTURES.md.

Ainda não concluídos: importação anual publicável (divergência API/CSV); aprovação e aplicação do novo schema/conciliação remota; autorização para agendamento geral. Backup externo ativo e restauração periódica foram adiados explicitamente pelo mantenedor, que escolheu manter apenas o procedimento preparado. Não declarar esses serviços ativos nem a importação anual concluída. Os demais recursos estão implementados e validados em isolamento conforme as evidências acima.

Entrega de revisão: commits c3ebee2 e 9cbfc55 enviados, PR #1 em rascunho, sem merge ou deploy. CI final de código aprovada: https://github.com/Meng0la/ObservaBR/actions/runs/45863370970; a inicial também passou. Jobs secrets, CodeQL e verify passaram, incluindo banco isolado, testes de navegador, Docker, migrations e API reader. O ajuste de métricas acrescenta razões explícitas de falhas e registros/segundo, sem alterar o consumidor ou os contratos HTTP. O último commit somente documental registra a divergência aritmética e esses resultados, sem repetir a suíte para prosa.

Publicação futura deve ser coordenada, após autorização: aplicar o novo schema validado, publicar o runtime que resolve aliases, repetir o dry-run remoto e só então conciliar os 100 IDs sob lock, preservando valores e revisões e testando URLs antigas. Não executar a troca de IDs antes de a API publicada resolver os aliases. Essa aprovação não deve ser confundida com autorização para cron geral, coleta financeira ampliada ou substituição pelos valores do arquivo anual.
# Hardening AppSec do PR nº 1 — 27/11/2026

Migration local `20261127123000_security_hardening.sql` restringe o reader ao contrato público e torna bytes/recibos/observações/ausências/quarentena append-only para o writer. Contadores de ciclo são derivados dos recibos e ciclos encerrados não podem ser reabertos. O endpoint de cobertura recebeu orçamento próprio; banco remoto exige TLS com autenticação do servidor; imagens e Actions estão imutáveis; chave de backup não alcança `pg_dump`.

Validação: 22 testes direcionados aprovados; suite completa com 43 aprovados e dois contratos externos ignorados; typecheck/build, Gitleaks e npm audit aprovados. CI Linux do commit `5397a0b` aprovou Semgrep OWASP, Trivy da imagem, verify, secrets e CodeQL. Nenhuma operação remota. A ordem de publicação exige as três migrations funcionais, novo runtime e somente então o hardening, conforme SECURITY_REVIEW_PR01.md.

## Marco remoto autorizado — 27/11/2026

Baseline imediatamente anterior: 2.764 records, 62 source_documents, 1.995 data_revisions, 2.616 collection_jobs, 62 api_snapshots, cinco enrichment_jobs, cinco entity_contexts e 44 enrichment_documents. O backup cifrado real reproduziu integralmente essas métricas em PostgreSQL isolado e verificou zero hashes inválidos. A sequência de revisões restaurou `last_value=1995` e `is_called=true`.

As migrations funcionais `20261126160503`, `20261126171500` e `20261127110000` foram aplicadas em produção na ordem definida. O resultado pós-migration preservou todas as métricas do baseline, elevou o schema de 9 para 17 tabelas, todas com RLS, criou cinco linhas de justiça por categoria e não produziu ciclos ou coleta. A migration `20261127123000_security_hardening` não foi aplicada. O teste público existente passou sem deploy do runtime.

Os consumidores ficaram suspensos durante backup, restauração e migrations. Após a prova, apenas o Scout complementar foi restaurado ao estado anterior; a coleta geral permanece manual. Os registros criados pelo conector Supabase usam versões operacionais geradas no momento da aplicação e nomes contendo os prefixos canônicos. Antes de qualquer `db push`, reconciliar o histórico mediante autorização específica para impedir tentativa de reaplicação.

Tentativa de reconciliação em 27/11/2026 interrompida antes de qualquer escrita. Os SQLs executados de `20261126160503` e `20261126171500` correspondem exatamente aos arquivos após normalizar somente finais de linha e whitespace terminal. `20261127110000` diverge na codificação da mensagem de exceção da função `keep_cycle_identity()`: o banco contém mojibake e o arquivo contém UTF-8 correto. Por condição expressa do mantenedor, nenhum `migration repair` foi executado e o histórico remoto continua inalterado.

Após autorização específica, `20261127155134_fix_keep_cycle_identity_encoding.sql` corrigiu apenas a mensagem e preservou todos os metadados e o comportamento da função. O repair oficial alinhou os três identificadores canônicos e registrou a correção. `migration list` confirma correspondência; `db push --dry-run` indicou exclusivamente a migration de hardening, que permanece não aplicada. Validação remota: 2.764 records, 2.616 jobs, 63 source_documents, 1.996 revisões, zero hashes inválidos, 17/17 tabelas RLS e smoke HTTPS aprovado. Privilégios temporários de repair foram revogados.

## Regressão da ordem de migrations — 30/11/2026

Foi identificada localmente a sobreposição do hardening pela migration posterior de encoding em uma instalação vazia. Sem modificar arquivos aplicados, `20261130104943_secure_keep_cycle_identity_utf8.sql` fixa como estado final o corpo endurecido e as mensagens UTF-8 de `keep_cycle_identity()`.

`tests/migration-order.test.ts` validou exclusivamente os dois caminhos autorizados em bancos PostgreSQL descartáveis: todas as migrations na ordem cronológica; e estado de produção atual com o hardening pendente, seguido pelo hardening e pela nova correção. Os catálogos finais foram idênticos e os invariantes de segurança passaram. Resultado: 1 teste aprovado, zero falhas; typecheck aprovado. Não houve consulta ou escrita remota, `db push`, merge ou deploy.
# Automação contínua do Scout — 30/11/2026

Baseline de produção antes da sessão autônoma: 4.131 registros, 93 evidências, 2.508 revisões e fila com 3.195 queued, uma failed, 22 done e nenhuma tarefa terminal. A validação operacional desta mudança exige uma única execução do workflow da branch que produza pelo menos dois eventos `batch` consecutivos e métricas posteriores consultadas diretamente no PostgreSQL. Não há alteração de schema.

Resultado do run 46482341335: dois eventos BACKFILL consecutivos, 99+100 tarefas, 100+100 requisições, 5.848+4.968 linhas observadas, 9.185 registros novos e 182 documentos novos em 713.056 ms. A diferença de 1.631 linhas representa itens já presentes/deduplicados no índice, não novos registros. Houve zero atualização e uma falha de conciliação preservada em quarentena. Contagens posteriores: 13.316 records, 275 source_documents, 2.508 revisões, 135 jobs done, 4.343 queued, uma failed, uma quarantined, zero running e 54.408.883 bytes. Por tipo: 514 representantes, 5.417 despesas, 3.111 proposições, 3.447 votações e 827 votos nominais. O aumento da fila corresponde à descoberta de páginas subsequentes e preserva checkpoints.
