# Engenharia de dados — validação em andamento

## Diagnóstico do painel em revisão — 01/01/2027

Testes sintéticos em tests/expense-dashboard.test.ts verificam sucesso, cache, cancelamento compartilhado, falha de conexão, limite de duas consultas, respostas e campos permitidos. Chromium em tests/dashboard-month.mjs simula 57014 com acervo carregando. Os tempos monotônicos medem a operação compartilhada até a falha e sua etapa final. Falha no rollback identifica a própria limpeza. Estado do acervo e cache são da entrada da requisição. Respostas com cópia datada e recusa direta por concorrência continuam silenciosas. Sem amostra de produção ou estimativa de p95.

## Virada de competência em UTC — revisão de 31/12/2026

Com relógio simulado, o processo aberto em 2026 recusava 2027 após a virada e o navegador em Brasília ainda pedia 2026 às 00h01 UTC. Regressões em expense-dashboard, storage-ingest e Chromium verificam a troca sem reinício, rejeição de ano futuro, competência distinta da data do documento e acesso ao ano anterior. Em storage-r2-only, a lista de 2026 termina antes da primeira página de 2027 e conserva os contadores. O cursor institucional salvo mantém sua lista até o fim do ciclo. Uma lista nova em 2027 prioriza 2027, 2026, 2023 e 2024. Isso não garante revisita automática a 2025. Ensaio sintético sem validação remota.

## Painel por competência em revisão

Ensaio apenas sintético em PostgreSQL descartável. Executar `node tests/dashboard-plan.mjs --local-test` e `node tests/dashboard-scale.mjs --local-test` contra a instância local prevista pelos scripts. Com 17.567 candidatos, janeiro enviou 1.581 ao SQL. Em uma medição local, ano e janeiro consumiram respectivamente 178 e 50 ms, com 553 e zero blocos temporários lidos e escritos. Os 12 meses foram comparados à série anual na fixture. A varredura da base pode continuar cara em produção. Não extrapolar tempos locais para o Supabase.

Após build, executar `node tests/dashboard-month.mjs` com CHROME_BIN apontando ao Chromium. A simulação passa por 503 anual, teclado em tela estreita, subtotal parcial, recuperação do acervo e retorno ao ano. Ver também `tests/dashboard-loading.mjs`.

## 30/12/2026 — P0 do painel após recuperação (proposta)

Na main ef89af6, houve dois cancelamentos 57014 com acervo pronto. O plano estimado mantém a varredura do índice público e as exclusões de IDs e aliases. A proposta calcula quatro conjuntos de agrupamento em uma passagem e reutiliza somente os resumos. [Ensaio e limites](R2_EXPENSE_API.md). Mediana local de 297 para 262 ms, sem reprodução dos 12 s. Nenhuma mudança remota. Após aprovação, conferir cancelamentos e equivalência no Render antes de considerar resolvido.

Suíte local com 153 aprovados e 27 ignorados. Os quatro testes do painel também passaram com PostgreSQL, incluindo o teste optativo. Chromium com SQL simulado, escala, typecheck e build passaram (aviso de tamanho). Auditoria de produção sem alerta alto ou crítico, com alerta moderado existente em minimatch. Sem migration. Reverter o commit e republicar o artefato anterior se houver regressão.

## Revisão do PR #66 — recuperação do painel

A recuperação observada levou de 85 a 117 segundos após a base. Mantivemos as páginas verificadas disponíveis, com aviso de subtotal parcial e espera limitada no painel. Chromium com build real, rotas Fastify e SQL simulado validou recuperação, limite de quatro consultas de estado e atualização manual após falha. Novo ensaio local com negativos, nulos, zero e divergências confirmou equivalência nos casos testados. Três pares com 80 mil registros e 30 mil candidatos, medianas anteriores e novas de 828 e 341 ms. Pico mediano do processo Node de 137.748 e 151.088 KiB, respectivamente, antes da segunda consulta. Inclui a massa sintética e não estima a memória total do Render. Conferir sob concorrência após aprovação.

Suíte revisada com 153 aprovados e 27 ignorados. Typecheck e build passaram. Auditoria de produção apontou um alerta moderado em minimatch 11.0.10 via glob e @fastify/static (GHSA-p9q2-3w37-w9wr). Tratar em atualização isolada. Nenhuma migration ou publicação em produção.

## 29/12/2026 — Painel de despesas (em revisão)

[Contrato e ensaio](R2_EXPENSE_API.md). Na base 303edd6, coletas agendadas institucional #27 e geral #101 passaram. Render indicava 549e0cb. Uma leitura pública de 2026 esgotou 20 s sem resposta. O serviço negou acesso a pg_indexes. As migrations definem chaves (kind,id) e (kind,alias_id). Sem confirmação do plano remoto ou reprodução local de 57014.

PostgreSQL 19 local, 80 mil registros e 30 mil candidatos sintéticos, três pares via Fastify inject sem cache. Tempos anteriores de 1206, 873 e 862 ms e novos de 515, 515 e 422 ms. HTTP 200, 109.998 registros, uma pendência, soma de 1.099.970,00 e queda de 10,00 após novo alias em consulta filtrada. Ensaio sem rede externa, RLS ou concorrência representativa. Suíte com 152 aprovados, 27 ignorados, nenhuma falha. Typecheck, build com aviso de tamanho e auditoria de produção passaram. Sem migration ou deploy. Próximo passo é conferir latência e integridade após revisão.

## 25/12/2026 — Cadastro institucional por período (em revisão)

Rodadas #10 e #11 confirmaram quatro páginas cada, com falha parcial na fila 1. Os resumos antigos omitem a página. Na consulta oficial de 2026, página 6, HTTP 200, reproduzimos a colisão de nomes com ID e URI idênticos. Na mesma resposta, a projeção privada corrigida conservou 100 posições e 79 IDs, com próxima página 7. Só admite variação de nome com URI canônica correspondente ao ID e demais campos iguais, exceto sigla partidária. O primeiro nome projetado é referência à primeira posição, sem presunção de atualidade. Bytes e posições permanecem privados. O resumo inclui ano, página, etapa e status HTTP de falha quando disponível.

Validação local: 151 testes passaram, 27 ignorados, zero falhas. Typecheck e build passaram (aviso de tamanho de chunk), auditoria de produção sem vulnerabilidades. Sem migration, deploy ou escrita remota de dados. Após revisão, acompanhar a próxima rodada agendada e validar avanço da fila pelo checkpoint condicional. Para reverter, desfazer o commit mantendo objetos e cursor.

## 23/12/2026 — Coleta institucional privada no R2

[Contrato da etapa](R2_INSTITUTIONAL_COLLECTION.md). Quatro tipos institucionais, bytes oficiais e projeção em objetos privados, manifesto com confirmação condicional, orçamento e checkpoint separados do financeiro. Testes simulados de retomada/falhas e segregação aprovados; consulta à fonte real não confirmada por EAI_AGAIN no ambiente local. Sem escrita remota, deploy, alteração de agenda ou publicação de registros.

## 23/12/2026 — Ensaio nacional restrito ao cadastro

[Conferência dos IDs e carga local](INTELLIGENCE_ROSTER.md). 513 registros do diretório oficial voltaram pela API em 21 páginas após processamento pelo Scout e gravação em base isolada. Em produção foram observados 515 IDs, com 512 em comum, um apenas no censo e três apenas no índice. Conferir datas e origem antes de eventual atualização. Não alterar filiação por inferência. [Fontes](INTELLIGENCE_SOURCES.md) e [discursos](INTELLIGENCE_MONITOR.md) ficaram em revisão privada. [Relatório conjunto](INTELLIGENCE_VALIDATION_2.md). Sem conciliação financeira, alteração remota, agendamento ou coleta massiva.

## 22/12/2026 — Intelligence 2.0, testes locais e leitura limitada

[Protocolo e medições](INTELLIGENCE_PILOT.md). Uma página do diretório e duas por pessoa no índice já publicado. Foram 21 GET, 236.302 bytes, 163 associações de proposição e 114 registros nominais. A identidade é a do índice, sem verificação independente dos originais. Não houve gravação do catálogo real nem expansão do histórico. O catálogo temporário de teste separa documento, vínculo e revisão. O ensaio local cobre colisões, quarentena, versão concorrente, revisão repetida e divergência de partido por período.

A suíte com doze migrations em PostgreSQL 17 isolado passou de 120 para 137 testes aprovados, com os mesmos dois contratos oficiais ignorados. O novo filtro distingue o objeto oficial de uma votação, uma correspondência temática e a proposição principal. A resposta financeira usa competências de 2023 a 2026, centavos com sinal e exclusão das pendências. Sem substituição de valores CEAP, aplicação remota, cron ou reprocessamento. [Resultados, riscos e checkpoint](INTELLIGENCE_TEST_REPORT.md).


## 22/12/2026 — Competência, emissão e comprovantes

Na amostra pública de /api/records?kind=expense&year=2026, 4 dos 25 registros apontavam a PDFs da Câmara e 21 à API. Havia 21 pendências financeiras e 4 registros verificados. Essas duas classificações são independentes. A interface aceita como PDF apenas URLs HTTPS de www.camara.leg.br em /cota-parlamentar/ com extensão PDF e sem credenciais, parâmetros ou fragmentos. Os quatro links foram reconhecidos sem abrir arquivos. A ausência de link reconhecido não prova falta de comprovante.

No Chrome, o teste com dados simulados cruzou dezembro de 2025 como emissão com janeiro de 2026 como competência. A segunda página, o detalhe e o retorno, CSV e JSON preservaram o recorte. O teste também verificou o valor negativo sem inversão, a supressão do valor pendente na lista, a exclusão de um endereço de outro domínio e a remoção isolada da data. Nenhuma alteração da API ou da política de conciliação.

## 22/12/2026 — Contagens por ano no perfil

Na API pública /api/records, owner=73579, from=2025-01-01 e to=2025-12-31, a leitura de 22/12 retornou total 0 para expense, 1 para ballot e 21 para proposal. Todos os itens retornados tinham o tipo, o identificador do representante e o ano consultados. Essa amostra não estabelece completude ou ausência de gastos. Nenhum registro novo foi coletado.

A contagem vem de total, sem somar a página ou calcular valores. Despesas usam a data do documento, proposições usam a apresentação e votos usam a data indexada. A competência da despesa pode divergir. O histórico mensal sem filtro fica em link separado quando há datas. Testes cobrem resposta inválida, nova tentativa por categoria, cópia de contingência com data, ausência de registro e CSV com o mesmo recorte. A réplica foi simulada no teste. O perfil sem período não solicita contagens.

## 22/12/2026 — Diretório e exportação por página

Consulta pública de leitura a /api/records?kind=politician&uf=DF&sort=name-desc retornou oito itens, todos do DF, com rosterMode current. O formato JSON retornou oito itens e o CSV respondeu HTTP 200 com 2.778 bytes. A amostra não atesta cobertura integral. No navegador local, dados de teste exercitaram o cadastro histórico de 2023, as URLs de exportação da página 2 e a preservação da ordenação ao remover filtros. Não houve coleta ou escrita no índice.

## 22/12/2026 — Diagnóstico local do piloto

A [execução 51061125928](https://github.com/Meng0la/ObservaBR/actions/runs/51061125928) parou em `source_budget` após 65 segundos. A duração sozinha não permite determinar o motivo. Os dois passos de escrita foram ignorados. O novo diagnóstico foi validado localmente sem consultar Câmara ou R2. A CLI real foi executada em subprocessos com transporte simulado, cobrindo excesso de bytes, HTTP 429 com espera superior ao prazo restante, timeout, DNS e código desconhecido. Os testes exigem saída exata e ausência de mensagens privadas.

Em Node 24, `node --test tests/storage-manifest-pilot.test.ts tests/storage-ingest-manifest.test.ts tests/storage-r2-only.test.ts tests/camara.test.ts tests/general-batch.test.ts` teve 30 aprovações e zero falhas. Ficaram desativados o contrato ao vivo e seis testes de banco sem TEST_DATABASE_URL. Typecheck e build passaram com aviso do Vite sobre tamanho dos pacotes. A auditoria npm passou sem vulnerabilidades conhecidas usando as autoridades certificadoras do sistema após falha de acesso e de cadeia TLS. Nenhuma migration, publicação ou execução remota nesta validação.

## 21/12/2026 — Piloto manual de uma página e três objetos privados

Branch feat/manifesto-privado-r2. [Procedimento e reversão](R2_INGEST_MANIFEST.md#piloto-isolado-em-revisão). O piloto tem workflow manual próprio, sem agendamento. A simulação na Câmara com TLS e proxy do ambiente retornou 100 linhas, 100 registros projetados e 24.392 bytes simulados. A primeira tentativa sem o proxy não concluiu. Nenhuma gravação no R2. Somente uma execução manual na main após revisão pode usar os segredos, com confirmação do bucket e hash revisado. A escrita usa prefixo por execução, checkpoint isolado e no máximo três objetos. Não houve alteração de collection.yml, migration, deploy ou publicação no índice.

Validação local com Node 24 e PostgreSQL de teste encerrado. 116 testes passaram, dois contratos externos ignorados, 27 testes direcionados aprovados. Typecheck, build, auditoria npm e sentinela de segredos em 25 arquivos passaram. O alerta de tamanho do Vite permanece. Próximo checkpoint é revisão pelo mantenedor e piloto no GitHub Actions após disponibilização do workflow na branch padrão. Não disparar a coleta geral nem realizar merge automático.

## 21/12/2026 — Manifesto privado por revisão, implementação local

Branch feat/manifesto-privado-r2 a partir de cf3ccff. [Contrato, riscos e reversão](R2_INGEST_MANIFEST.md). Opção OBSERVABR_R2_MANIFEST_ENABLED desligada por padrão e ausente do workflow operacional. Confirmação das páginas, manifesto privado imutável por revisão com releitura, depois checkpoint v1 condicional. Os bytes das páginas permanecem compatíveis. O limite de armazenamento inclui os bytes do manifesto quando ativado. O resumo distingue linhas da fonte de linhas projetadas e não indica publicação. Somente o teste de PR foi ampliado em Actions.

Validação final em Node 24 com PostgreSQL isolado encerrado após o uso. npm test teve 111 aprovações, zero falhas e dois contratos oficiais ao vivo ignorados. Oito casos do manifesto incluem execução do comando com transportes simulados, falhas, concorrência por ETag e retomada após perda de confirmação. Typecheck passou após correção dos tipos de Buffer e da asserção do teste. Build passou com aviso de tamanho, sentinela ausente em 25 arquivos e npm audit sem vulnerabilidades conhecidas. Sem acesso ao R2 real, coleta, mudança de cron, migration ou deploy.

Próximo checkpoint proposto é revisão e autorização de piloto isolado com verificação de privacidade, orçamento e hash independente. O novo manifesto não recupera a rodada 66, não gera as projeções mensais do índice e não substitui o pacote revisado do ensaio Parquet. Não habilitar o modo na operação geral a partir deste marco.

## 22/12/2026 — Filtros do início

O teste de navegador com API interceptada confirmou que a escolha do DF envia kind=politician e uf=DF ao diretório e que a seleção vazia não dispara consultas. A busca por São Paulo preservou o filtro SP. Não houve alteração do índice, da cobertura ou da coleta. A consulta com API real permanece pendente.

## 21/12/2026 — Rechecagem de disponibilidade e rastreabilidade

[Diagnóstico com horários e amostras](ACESSO_CIDADAO.md#rechecagem-operacional-em-produção-21122026). Na repetição, 503 com hibernate-pending-wake seguido de 200 em / e /api/health após 34 s. O 502 anterior não foi isolado. Render live em 09a5c7d, coleta GitHub em cf3ccff. Confirmados ID e hash em duas despesas públicas no Chrome. O piloto de 08/12 apresentou indicadores de paridade R2 no detalhe e no histórico. Réplica de contingência indisponível nos seis inícios observados, com causa ainda não discriminada. A página privada da rodada 66 não tem promoção comprovada ao índice ou ao catálogo. O contrato mensal exige campos ausentes no arquivo minimizado. Próximo checkpoint proposto é um diagnóstico separado da réplica e um ensaio de rastreabilidade com manifesto privado sob autorização. 21 testes locais direcionados passaram. Nenhuma alteração remota, coleta, publicação ou mudança de configuração.

## 21/12/2026 — Auditoria em leitura e validação local

Conferidas as 12 versões de migrations remotas com os nomes locais. As 12 foram aplicadas apenas em PostgreSQL descartável de teste em loopback. npm test passou em 105 casos, dois contratos oficiais ao vivo ignorados, zero falhas. Processo encerrado. A execução anterior sem banco passou em 80 casos e ignorou 27. São execuções da mesma suíte.

O log da coleta privada #66 em cf3ccff confirma avanço de 196 para 204 páginas, com 697 linhas recebidas nesta rodada. A [auditoria](ACESSO_CIDADAO.md) detalha #64 a #66, consumo informado e limites de evidência. Saúde pública inconclusiva, publicação de registros novos não demonstrada. Sem alteração operacional. Próximo passo sob autorização própria é rastrear amostra do catálogo privado na API e interface e ensaiar recuperação e reversão antes de qualquer mudança no armazenamento.

## 21/12/2026 — Resiliência da coleta direta R2

As execuções #59, #60, #62 e #64 registraram `source_page/ABORT_ERR` sem escrita no Supabase. A execução #65, ainda no código anterior, retomou a coleta: oito páginas, 637 linhas da fonte e 196 páginas cumulativas. Isso não confirma publicação nem representa despesas únicas.

A coleta temporária R2 mantém até três tentativas por página, mas passa de 30/30/30 para 30/40/50 segundos, dentro do orçamento existente de 22 chamadas e 6 MiB. O orçamento da fonte termina um minuto antes do prazo interno. Se uma falha transitória de leitura persistir após pelo menos uma página gravada e relida, informa `source_deferred` com um aviso e salva só o progresso confirmado. Sem progresso, ou diante de falha de validação, de escrita/leitura de confirmação ou de checkpoint, a falha continua visível. Nenhuma página sem confirmação é pulada.

Validação local: 78 testes passaram, 27 integrações condicionais ignoradas, zero falhas; typecheck, build e auditoria das dependências de produção passaram. Uma página oficial (HTTP 200, 100 linhas) foi processada em memória, sem escrita. A execução ponta a ponta do novo código com R2 real ainda depende da revisão e publicação.

Sem migration, alteração de agenda, gravação no Supabase ou troca do acesso ao R2. Antes de publicar, revisar CI e obter autorização do mantenedor. Depois, conferir a primeira rodada automática e o checkpoint; o rollback é reverter o PR, sem apagar objetos ou editar o checkpoint.

## Piloto: coleta de despesas no R2 antes da indexação — 08/12/2026

Amostra independente da API oficial: 100 despesas em uma página; o JSON minimizado foi enviado ao R2 privado e relido byte a byte, sem passar pelo banco. Não representa o acervo integral nem a rotina em produção.

O piloto integrado é manual na main, no workflow de coleta geral, com até 10 requisições e confirmação prévia de visibilidade e franquia. O R2 recebe uma projeção sem CPF, fornecedor ou URL de documento; o hash da resposta original e a referência de campo ligam o objeto à evidência completa que o Scout preserva de forma restrita na transação existente do Supabase. A etapa de validação em PR não grava em R2. Falha no R2 mantém o checkpoint da página e interrompe o piloto. A coleta programada permanece inalterada. Não há migração SQL nem deploy separado; não há exclusão nem liberação de espaço nesta etapa.

Validação local desta revisão: typecheck, build e 12 testes direcionados aprovados. Antes de publicar, revisar CI, autorização do mantenedor, limite financeiro acumulado e o primeiro lote real. Rollback: deixar o modo R2 desligado e continuar a coleta padrão; se necessário, reverter o PR, sem apagar objetos nem reexecutar migrações.

## Painel de despesas rastreáveis — 08/12/2026

O agregado e a listagem compartilham a normalização de categoria e filtram ano e mês sobre a competência informada pela fonte. CSV e JSON usam o mesmo recorte da página. O teste de integração compara `/api/expenses/dashboard` e `/api/records` com comprovante emitido no ano anterior, valor pendente, categorias com espaços, categorias ausentes e representantes distintos. As datas máximas de coleta e verificação são calculadas separadamente para o recorte e os meses observados não equivalem a cobertura integral. A publicação dispensa migrations e o rollback consiste em reverter a alteração.

## Verificação pós-atualização — 02/12/2026

O estado remoto foi revalidado somente por leitura. As 11 migrations do Supabase correspondem aos arquivos canônicos, as 17 tabelas de aplicação permanecem sob RLS e os advisors de segurança e saúde não registram achados. A base contém 52.994 registros, 27.288 despesas e 1.056 documentos-fonte, sem jobs running; tamanho total 208.484.019 bytes. A classificação financeira efetivamente usada pela API resulta em 13.864 despesas `verified`, 6.002 `source_consistent` e 7.422 `pending`, preservando `raw_amount` e retirando valores pendentes dos totais publicados.

Os dez avisos informativos de FKs sem índice e quatro índices sem uso não foram convertidos automaticamente em migration: índices adicionais aumentariam o armazenamento e remoções exigem carga e planos de execução representativos. Próximo checkpoint de banco, caso necessário, é medir consultas e contenção antes de uma proposta isolada, reversível e revisada. Nenhuma alteração de schema, dados, RLS, privilégios, workflows ou serviços foi executada nesta verificação.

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


## Conciliação financeira CEAP — proposta de hotfix (01/12/2026)
Mantém `records.amount`, `data.net`, IDs e documentos de origem intactos. A projeção pública expõe `amount` conciliado ou coerente com a fórmula, `raw_amount` e `financial_status`; divergências não conciliadas ficam nulas e não entram nos totais. A rotina compara chaves e componentes com o CSV anual oficial, recusa correspondências ambíguas e restituições sem regra validada, registra hash e ponteiro do arquivo e preserva revisões. Sem migration ou novas dependências. Testes de regras financeiras adicionados. Pendente: CI, piloto isolado, dry-run dos arquivos oficiais e autorização explícita antes de aplicar. Não ativar `OBSERVABR_CEAP_ENABLED` antes da aprovação. Rollback de código: reverter o PR e desabilitar o agendamento; os metadados e evidências permanecem preservados, não apagar revisões. A projeção anterior voltaria a expor valores brutos, portanto não usar seus totais como verificados.

Primeiro CI do PR #5: typecheck, CodeQL, AppSec e segredos aprovados; dois testes de integração falharam porque as fixtures antigas não continham valor bruto/glosa, agora exigidos para publicar valores coerentes. Fixtures completas e regressões de ordenação, estorno legítimo, inversão confirmada, pendência e histórico foram adicionadas. Pin de setup-node alinhado ao workflow de coleta. Nova execução CI pendente; nenhuma escrita em produção.


## Piloto de exportação Parquet — 01/12/2026
Diagnóstico R2 run 46634597756 aprovado: upload/download de 65 bytes e SHA-256 a40e001df7e11df76a67024b951446833e9591ebd2980a462ec9c3bbc9b7335d conferidos. Próximo passo: workflow manual `storage-parquet-pilot.yml`, inicialmente dry-run. Recorte mensal de 2025/2026 com limite de 5.000 registros (falha se exceder), máximo 16 MiB de projeção e 5 MiB Parquet. Usa a credencial de leitura já existente, transação read-only repeatable read, projeção explícita sem CPF/fornecedor nem documento bruto, valores DECIMAL(18,2), status financeiro conforme API e ponteiros de evidências (originais continuam no PostgreSQL). DuckDB Python 1.4.5 LTS, wheel CPython 3.12 Linux x64 com SHA-256 fixado, instalado apenas no runner; nenhum novo pacote do runtime. Teste sintético sem credenciais em PR; comparação linha a linha, tipo, contagem, unicidade e totais. `publish` manual na main grava somente dois objetos privados sob `pilot/v1/`, chave de conteúdo SHA-256, PUT condicional e download verificado; manifesto por último. Mesmo conteúdo reutiliza chave, versões alteradas não se sobrescrevem. Não é ainda exportação incremental de todas as fontes nem armazenamento de evidências completas, catálogo ativo, substituição da API, backup restaurável integral ou redução de espaço. Não criar cron, não apagar registros. Rollback: reverter PR; manter objetos privados ou remover exclusivamente o piloto após aprovação; nenhum schema/deploy necessário. Validação real pendente.


## Exportação em lote — 01/12/2026
Piloto abril/2026 aprovado em dry-run 46636523806 e publish 46637092885: 2.303 registros, 39 pendentes, JSON 1.848.353 bytes, Parquet 141.628 bytes (92,34% menor), manifesto 1.237 bytes, SHA-256 Parquet 877cb4c055c82fcfc4db0bfdf5fc644c958166224277844bf7825409fddaed90 conferido após download. Sem exclusão no PostgreSQL. Novo workflow manual `storage-parquet-batch.yml` descobre competências indexadas (all ou ano 2023–2026), exporta todas em um snapshot repeatable read read-only, recusa competências inválidas/fora do escopo, acima de 5.000 linhas/mês, 50.000/lote, 48 competências, 64 MiB JSON ou 40 MiB Parquet. Não há truncamento silencioso; valida todas as partições antes do primeiro PUT. Reutiliza formato v1 e chaves content-addressed do piloto; publicação parcial em caso de erro remoto é recuperável por reexecução, sem sobrescrita e sem catálogo ativo. Relatório agrega contagens e valores DECIMAL; ausência de competência não significa ausência de despesas. Dry-run primeiro, publish só após autorização. Sem cron, migration, mudança de API ou deploy. Limites por execução não garantem franquia global R2; monitorar uso. Rollback: reverter PR, preservar objetos e não remover registros do banco. CI e lote real pendentes.


## Catálogo candidato de despesas R2 — 01/12/2026
Dry-run em lote 46638240974 e publish 46638701251 confirmados: 14 competências, 18.542 despesas, 308 pendentes, JSON 14.954.428 bytes, Parquet 1.158.798 bytes (92,25% menor), 14 manifestos 17.266 bytes, 28 objetos recuperados e verificados. Abril/2026 reutilizado após PUT condicional rejeitar sobrescrita. Nenhuma exclusão. Novo workflow manual `storage-expense-catalog.yml`: `verify` (default) reexporta uma fotografia integral do índice de despesas (mesmos limites/credencial read-only), valida localmente e recupera exatamente as versões correspondentes já publicadas; se a coleta tiver mudado, falha sem selecionar versão antiga: publicar lote atualizado e repetir. DuckDB verifica schema, contagem e unicidade global dos IDs entre competências, pendências e totais DECIMAL por competência e globais nos arquivos recuperados. Catálogo determinístico contém uma versão explícita por competência, hashes e tamanhos de Parquet e manifesto, totais e cobertura parcial. `publish` manual adiciona somente catálogo imutável em `catalogs/v1/camara/expense/sha256=<hash>/catalog.json`, PUT condicional e leitura de confirmação. Nenhum ponteiro ativo ou escolha por data de upload; API permanece PostgreSQL. CI e execução real pendentes. Rollback: reverter PR, manter objetos imutáveis; nenhuma migration, exclusão, cron ou alteração de runtime. Não é backup integral nem liberação de espaço; testes reais de API, restauração de evidências e política de ativação ainda pendentes.


## Integração shadow de leitura R2 — 01/12/2026
Catálogo verificado em 46640661003 e publicado em 46641258143, SHA-256 6ae8a6d2f8d848a9dea097c06bc7fde665e3ecc5677112c1985cc0838630cb30, 10.491 bytes; 14 competências, 18.542 IDs únicos, 308 pendentes. Mantenedor informou token somente leitura restrito ao bucket, expiração 01/06/2027, e configuração R2 no Render; credenciais não consultadas. Proposta: diagnóstico de leitura paralela acionado uma vez por inicialização apenas quando R2_SHADOW_ENABLED=true (default desligado). Não há rota pública nova nem mudança de resposta; PostgreSQL continua autoridade. Snapshot read-only limitado por exportador existente; subprocesso Python/DuckDB 1.4.5 com wheel fixado por SHA-256 para CPython 3.11, curl SigV4 GET com endpoint/chaves restritos, sem redirecionamento, credencial via stdin, limites de bytes/timeout e segregação de env. Confere hash de catálogo, arquivos e manifestos, todos os campos do snapshot, totais e unicidade global; divergência de snapshot falha sem fallback para dados antigos. Mede consulta agrupada owner/competência, duração e RSS do processo Python e Node (não mede p95 nem pico total da instância). Não altera consulta Fastify nem substitui teste de paridade de rotas. Build Docker inclui Python/curl e DuckDB, novas dependências de imagem sujeitas a CI/Trivy; teste offline dentro da imagem com fixture e rejeição de catálogo desatualizado. CI, merge e deploy autorizado pendentes. Após autorização operacional, ativar variável somente para teste e desativar depois para evitar novas execuções em cold starts do Render Free. Rollback: desligar R2_SHADOW_ENABLED e reverter PR/deploy; sem migration, cron, exclusão, publicação R2 ou alteração na fonte pública. Não garante redução de espaço; evidências originais e catálogo de leitura ativa ainda pendentes.


## Diagnóstico operacional shadow — 01/12/2026
PR #10 merged c6d4ec0 após seis checks aprovados. Render Free deploy dep-dc7btaetlv9c73e0krj0 live em 52,4 s; log R2_SHADOW_FAILED às 09:34:45 BRT, sem etapa específica. Nenhuma alteração das consultas públicas. R2_SHADOW_ENABLED=false aplicado via API e deploy dep-dc7bug3rjlhs739i0djg live às 09:36:35 BRT. Causa ainda indeterminada. Correção proposta: códigos estáticos permitidos por etapa, HTTP status classificados (401/403,404,429,5xx), DNS/TLS/timeout, limites, hashes/contagens e paridade; Node descarta stderr bruto e aceita apenas allowlist de códigos, registra duração de snapshot e falhas de subprocessos. Não expõe URLs, tokens, dados nem corpos de resposta. Testes offline com curl simulado e parser restrito. Sem nova dependência, mudança de permissões, migration, exclusão ou ativação. CI pendente; somente após revisão e merge autorizado repetir o teste real com flag temporária, desligá-la ao final e diagnosticar causa. Rollback: flag false e reverter PR; PostgreSQL continua fonte pública. Não prova que falha tenha sido corrigida, apenas melhora observabilidade.


## Transporte SDK S3 e isolamento de CI — 01/12/2026
PR #11 merged 4fb9d48, seis workflows aprovados; deploy dep-dc7c2acipgvc73fuuth0 live 44,3 s. Snapshot PostgreSQL OK 8.305 ms; catalog_fetch CURL_OTHER 9.713 ms. Flag desativada via API, deploy dep-dc7c32jm8hqs73foqleg iniciado. Falha específica não determinada; problemas conhecidos de canonicalização SigV4 do curl motivam substituição pelo SDK boto3/botocore do Debian Bookworm, com atualizações de segurança APT (sem nova dependência pip), TLS CA explícita, região auto, path-style, credenciais explícitas, config ambiente desabilitada, sem proxy, uma tentativa e limite de tempo. Guard before-send permite exclusivamente GET e URL exata esperada, inclusive em tentativa de redirecionamento. ContentLength, leitura limitada, hash e escopo preservados; erros SDK/S3 classificados sem payloads nem segredos. Stubber offline testa 403, assinatura, 400, 404, conteúdo/hashes; teste intercepta assinatura real sem rede e verifica URL codificada. Separados os grupos de concorrência dos três workflows por nome/branch em PR, preservado grupo compartilhado para dispatch produtivo; corrige cancelamento cruzado observado. CI/build/Trivy pendentes. Não afirma causa raiz nem paridade real até novo deploy autorizado. Rollback flag false e revert; API PostgreSQL, nenhum objeto modificado, nenhuma migration, exclusão, coleta ou serviço pago.


## Cache local efêmero por catálogo — 01/12/2026
PR #12 merged 6cbe43f, seis workflows aprovados sem cancelamento. Render deploy dep-dc7crljm8hqs73fr136g live; R2_SHADOW_OK confirmado nos logs às 10:39:35 BRT: 18.542 registros, 14 competências, 308 pendentes, 558 grupos, DuckDB history 222,13 ms, 1.186.555 bytes transferidos, snapshot 7.703 ms, fase Python 15.298 ms, total 25.042 ms; RSS pico Python 115.720 KiB, Node 96.124.928 bytes em outro instante (não somar como pico real). Boto3 resolveu falha operacional; causa exata do curl não demonstrada. Flag Shadow desligada e deploy dep-dc7csvmk1f9s73dd4j7g confirmado live. Novo cache opt-in R2_CACHE_ENABLED=true, desligado por padrão e mutuamente exclusivo com Shadow. Recuperação reaproveita SDK e validadores; máximo 40 MiB Parquet + 48 manifestos de 16 KiB + catálogo 128 KiB, 50 mil linhas, 48 competências; verificação por bytes, hashes, schema, totais e unicidade. Diretório privado de staging publicado por rename somente após validação; uma versão por instância, sem atualização automática, sem volume persistente e sem ponteiro remoto mutável. Novo hash exige novo deploy e diretório limpo. Benchmark separado sem segredos R2/PG, revalida bytes e executa três agregações locais e consulta parametrizada por representante; mede hash-check, consultas e RSS, não latência HTTP ou p95. Node mantém cache até encerramento normal; falha limpa cache, aborta diagnóstico no shutdown; cold start exige recuperação. Não há rota nova, leitura pública do cache, comparação atual com PostgreSQL nem liberação de espaço. Fixture offline: troca de versão em nova instância, hash incorreto, publicação parcial, corrupção, query local, gates e métricas. CI e validação real pendentes. Rollback: flag false e revert/deploy autorizado, sem migration, exclusão, alteração de cron ou serviço pago. Próxima fase: paridade por rota, política de frescor e consultas hot/cold sem dupla contagem antes de ativação pública.


## Piloto de histórico híbrido — 01/12/2026
PR #13 merged c5ccad8; cache real R2_CACHE_READY e R2_CACHE_BENCHMARK_OK em dep-dc7d396q1p3s73enntl0, às 10:55 BRT: 18.542 linhas/14 competências/308 pendentes/558 grupos, 1.186.555 bytes, inicialização 6.492 ms, hash-check 88,33 ms, primeira consulta 15,44 ms, máximo de duas repetições 97,02 ms, representante 96,63 ms, benchmark 494 ms, Python pico 78.680 KiB e Node 98.570.240 bytes não simultâneos. Flag false e deploy dep-dc7d43sipgvc7381pqu0 confirmado live. Próximo piloto opt-in R2_CACHE_ENABLED=true + R2_HYBRID_HISTORY_ENABLED=true, Shadow false. Reutiliza cache validado e SQL de /api/history/:owner; exporta projeção mínima e referência agregada de todos os representantes na mesma transação read-only repeatable read (50 mil linhas, 16 MiB, statement_timeout 15s). Compara por ID global, campos efetivos owner/ano/mês/amount, com DECIMAL e NULL; unchanged vem do cache, novos/corrigidos do PG, cache-only suprimidos enquanto PG é autoridade de pertencimento (não assumir exclusão nem arquivamento). Confere contagem e unicidade e igualdade exata de cada grupo owner/competência com referência PostgreSQL. Subprocesso local sem segredos, limites de memória e tempo; logs somente métricas/códigos, limpeza de snapshot. Fixture cobre mudança de valor/sinal, NULL versus zero, mudança de proprietário/competência, novos/ausentes e divergência. Não é consulta HTTP híbrida ativa, não valida demais rotas/paginação/ordenação, ainda lê todos os IDs atuais do PG e não reduz uso de banco; membership de arquivo e tombstones/revisões exigem projeto separado. Nenhuma mudança no corpo da resposta pública; referência usa mesma expressão SQL. CI e execução real pendentes. Rollback flags false e reverter PR; sem migration, exclusão, alteração de cron, deploy ou recurso pago.


## Carga híbrida em lote e teste de escala — 01/12/2026
PR #14 merged 11d535d, seis workflows aprovados. Deploy dep-dc7e06e8bjmc73ft2seg live: cache 18.542 registros, 14 competências, 1.186.555 bytes, 5.499 ms de preparação, benchmark 602 ms; consultas 110,66 / 97,46 / 106,62 ms. R2_HYBRID_HISTORY_FAILED stage=hybrid_compare reason=STAGE_FAILED às 11:58:53 BRT, cerca de 91,5 s após benchmark. Compatível com timeout de subprocesso de 90 s, sem confirmação de causa específica. Flags cache e híbrido desativadas; dep-dc7e1mu7bikc73c7qqe0 confirmado live. Correção: elimina executemany por linha da carga hot; CSV temporário privado de dados já validados, leitura única DuckDB com schema explícito, decimal exato, NULL vazio, sem inferência de tipos, limite 16 MiB, remoção automática e contagem/IDs únicos. Mantém SQL de merge, regras de precedência e supressão cache-only, comparação financeira integral. Métrica bulkLoadMs, snapshot concluído e diagnóstico diferenciado timeout/killed/sigkill/exit/output; nenhum stderr bruto ou segredo. Teste de escala real da mesma função com 50.000 IDs, valor exato e deduplicação, limite de 60 s, container offline 512 MiB RAM sem swap e 1 CPU (não simula toda a instância Render). CI e resultado real pendentes; mantém timeout de produção 90 s. Agrupar entregas relacionadas e aprovações, evitando repetir benchmarks quando não alterados; não pular integridade, restauração ou autorização de publicação. Rollback: flags false e revert autorizado. Sem migrations, exclusão, armazenamento pago ou mudança de fonte pública.


## Publicação de catálogo em snapshot único e referência de rotas — 01/12/2026
PR #15 merged fff367a, seis workflows aprovados (duas repetições por timeout de dependência Chromium); fixture 50.000 IDs em 236 ms, carga 82,9 ms. Render dep-dc7e75rrjlhs739oiol0 live: R2_HYBRID_HISTORY_OK às 12:12:20 BRT, 18.542 atuais/cache/iguais/consolidados/únicos, zero novos/atualizados/cache-only, 558 grupos exatos, snapshot 3.801 ms, preparo 1.093,72 ms, bulk 298,03 ms, query 91,29 ms, total 7.201 ms; pico Python 112.808 KiB, Node 116.875.264 bytes não simultâneos. Teste real não exercitou mudanças de IDs/valor; fixtures sim. Flags false e deploy dep-dc7e84dg1s2s73bav6tg live. Nova entrega agrupa atualização de objetos e catálogo numa única captura PG read-only repeatable read, evitando corrida entre exportações batch e catalog. Reutiliza objetos idênticos por HEAD, publica somente ausentes via PUT condicional, exige HEAD+GET+cmp de todos os objetos, reconstrói catálogo e exige igualdade byte a byte antes de publicar hash. Modo dry-run gera catálogo e compara histórico e parcela expense de /api/summary com referência SQL das rotas na mesma transação, sem acesso R2; verify exige objetos já existentes; publish cria objetos faltantes e catálogo; nenhum ponteiro ativo, nenhuma exclusão. Referência privada temporária, logs agregados; timestamp normalizado para milissegundos da resposta JS, valores Decimal/NULL. Objetos incrementais por hash, mas extração ainda integral e limitada a 50 mil registros/48 competências/2023–26. Não é CDC nem agendamento automático. API continua PG: /api/records e detalhe exigem JSON data, source_url, aliases, busca_texto, filtros partido/UF e collation; /api/coverage exige ciclos/jobs, categoria e distinct_entities da expressão real, não equivalentes garantidos pela projeção v1. Não substituir contratos com projeções incompletas. Próxima entrega: inventário de arquivo completo, referência de membership/revisões e restauração isolada antes de reduzir PG; avaliar v2 de projeção por contrato, sem duplicar dados sensíveis públicos. CI pendente, dry-run e publish reais somente após autorização; rollback manter digest anterior e flags false/revert. Sem migration, cron novo, ativação pública, deploy ou exclusão.


## Inventário de arquivamento e restauração isolada — 01/12/2026
PR #16 merged a6d2284, seis workflows aprovados no commit final c389838; correção inicial separou validação offline da dependência boto3. Dry-run do catálogo ainda não executado (dispatch indisponível pelo conector). Inventário somente leitura no Supabase: PostgreSQL 17.12, banco 179.361.459 bytes; schema real observabr (não public), 17 tabelas, 19 FKs. records 102.113.280 B (51.101.696 tabela + 51.011.584 índices), data_revisions 21.757.952, collection_observations 18.522.112, source_documents 16.375.808, api_snapshots 5.095.424; tamanhos físicos não equivalem a economia recuperável. observabr_api não pode ler source_documents; observabr_backup é NOLOGIN com leitura de evidências. Não ampliar reader, não usar writer como backup nem provisionar login sem autorização. FKs para records e source_documents em aliases, observações, receipts, quarentena, snapshots/enrichment; não apagar dados históricos ou bytes. Novo ensaio em container PostgreSQL 17.12 pinado, network none, banco fixture separado, dump custom de todo schema como role backup com RLS, criptografia AES-256-GCM existente e hash round-trip, restauração em segunda base isolada com extensões provisionadas explicitamente. Fingerprints SHA-256 por tabela (linhas JSONB canônicas ordenadas por hash, duplicidades preservadas), hash de bytes originais, FKs, RLS/políticas, ACL de tabelas/colunas e sequências comparados; fixture contém revisão, alias, observação, receipt, snapshot e evidência sintética, não preenche necessariamente todas as tabelas. Chave efêmera, sem upload/artifact, limpeza local. CI pendente; não é backup produtivo ou política de retenção, nem comprova que credenciais/roles remotas e todos os dados reais foram restaurados. Próximo: ensaio real com dump cifrado privado e login dedicado autorizado, envelope de arquivo com membership e referências, teste dos contratos completos e plano de exclusão revisável. Fonte pública permanece PostgreSQL. Nenhuma migration, deploy, cron, escrita remota de dados ou exclusão. Rollback revert PR; teste isolado sem efeito operacional.

Correção de CI: execução 46686239238 falhou antes do dump, na fixture de collection_cycles, pois mode é NOT NULL desde a migration 20261127110000. Fixture informa explicitamente backfill, sem alterar constraint ou migrations. Restauração ainda não validada.


## Ensaio real de arquivo preparado — 01/12/2026
PR #17 merged ceea210, seis workflows aprovados no e5b65d3. ARCHIVE_RESTORE_OK tables=17 evidenceHash=true rowHashes=true foreignKeys=true rls=true acl=true sequences=true; dump fixture 76.297 B. Dry-run catálogo PR #16 run 46686466267 success, STORAGE_ROUTE_REFERENCE_OK rows=18542 historyGroups=558 summaryExpense=true, mesmo catálogo SHA256; nenhuma republicação necessária. Novo workflow manual Ensaio de arquivamento real exige main + confirm=restore-readonly + ambiente archive-restore e login dedicado ainda não provisionado. Captura do dump e fingerprints no mesmo snapshot PG read-only repeatable read, login e TLS/project/session port verificados, role backup, limites de tamanho/tempo, restauração Docker sem rede, 17 tabelas e evidências/FKs/RLS/ACL de tabelas e colunas; sequência não MVCC, verificar próximo valor maior que max(revision). Fixture executa mesmo caminho capture/restore com login local; CI pendente. Chave efêmera e nenhum upload: ensaio real, não arquivo durável. Credencial e ambiente protegido requerem autorização/configuração; procedimento docs/ARCHIVE_REAL_RUNBOOK.md. Sem criação de login, alteração de privilégios, migration, cron, deploy, R2 ou exclusão remota. Rollback revert PR/revogar futuro login; manter fonte pública PostgreSQL. Próximo: prova real e destino persistente segregado; somente depois projeto de membership/rehidratação e liberação de espaço.


## Arquivo cifrado persistente — 01/12/2026
PR #18 merged c2455bb, sete workflows aprovados; execução real 46693132752 attempt 1 falha genérica connection com direct, attempt 2 via Session Pooler aws-1-us-west-2 porta 5432 aprovada às 13:53:13 BRT: 17 tabelas, 93.476 linhas, dump 25.983.773 bytes, evidências/hashes/FKs/RLS/ACL/sequenceSafe true. Não há arquivo persistente desse ensaio. Ambiente archive-restore protegido e restrito a main, role observabr_archive_login verificada 17 tabelas read, zero write, connection limit 2, depois NOLOGIN PASSWORD NULL e sessão residual encerrada, zero sessões. Novo PR prepara archive-publish e archive-recover manuais; bucket separado observabr-archive-private, endpoint da conta homologado, token exclusivo, nenhuma credencial do data lake. Arquivo e referência (hashes por tabela, FKs, RLS, ACL, hash do dump) cifrados AES-GCM com chave independente mantida externamente; SHA256 de cada ciphertext, PUT condicional, HEAD tamanho/metadata, GET If-Match, hash e GCM; restauração apenas de bytes baixados. Recuperação independente usa dois digests e chave, não conecta ao PG. Fixture local exercita mesmo caminho de publicação/recuperação e restore, testes de chave incorreta/corrupção; transporte R2 real pendente. Objetos só considerados validados após ARCHIVE_VAULT_VERIFIED; candidatos de execução falha podem permanecer, sem exclusão automática. Não há ponteiro, schedule, retenção automática ou WORM; token R2 read/write pode excluir, manter chave/digests e cópia independente. Limites dump 256 MiB/reference 1 MiB. Bucket, credenciais, chave persistente, configuração protegida e teste real ainda pendentes. Sem migrations, alterações de role, deploy ou exclusão. Após arquivo durável + recuperação independente, projetar membership e retirada de payloads sem romper contratos. Rollback revert PR, preservar objetos e chave; PG permanece autoridade.

## Validação de escala mensal — 06/12/2026

- Novembro/2026 real: [simulação aprovada](https://github.com/Meng0la/ObservaBR/actions/runs/47648986192). O mesmo recorte read-only no PostgreSQL confirmou 1.695 IDs, 392 pendências, valores publicáveis de 1.366.617,56 e valores brutos de -1.850.850,48. O ensaio conferiu a igualdade do conteúdo integral da projeção (incluindo evidências), unicidade, DECIMAL e NULL; a projeção não equivale à cobertura oficial integral nem ao dump.
- A simulação densa de até 10.000 linhas vale apenas para uma competência, não para publish ou para agregar o catálogo. O teste sintético passa por TS e Python nos respectivos limites; o teste Python grava e relê o Parquet. O teto de 16 MiB de JSON e 5 MiB de Parquet continua. Maio/2026 (8.006 linhas) é o próximo teste real, pendente de revisão; a API publicada não muda com este PR.
- Gate para uma futura leitura híbrida: comparar por ID/competência os valores exatos, origem e pendências, testar correções tardias e ausência/duplicidades, e medir desempenho por rota antes de mudar a fonte pública. A projeção v1 não substitui o backup, não cobre todos os contratos da API e não autoriza remover linhas. Não há migração ou deploy. Rollback da mudança: reverter o PR; preservar backup e objetos existentes.
- Verificação local desta branch: typecheck, build e 55 testes aprovados (25 integrações condicionais não executadas); self-test DuckDB aprovado; `git diff --check` limpo. O npm audit de produção apontou um aviso baixo preexistente em minimatch (lockfile inalterado), não corrigido neste PR.

### 08/12/2026 — Histórico e detalhe híbridos; contingência da listagem em validação
- Histórico mensal #30 integrado e piloto ativo no Render Free: abril/junho verificados via R2 privado, mesmos valores e pendências no perfil de teste, health OK. O piloto anterior depende da autoridade do PostgreSQL para selecionar grupos.
- Detalhe #31 integrado com flag desligada por padrão. Ensaios locais com uma despesa real de maio em PGlite: remoção direta bloqueada por vínculo; remoção controlada em cópia isolada manteve detalhe 200 com corpo idêntico via objeto de teste; listagem e gráfico não incluíram a linha. SQL restaurou linha, vínculo e as três respostas. Ativação e objeto real do detalhe dependem da verificação operacional, não inferir pela integração da branch.
- Novo piloto de contingência: réplica privada de um perfil, listagem exata por datas/ordem decrescente, detalhe por ID e gráfico. O Supabase segue como fonte principal. A réplica congelada entra apenas em indisponibilidade e informa sua data; idade máxima de 24h. Sem merge de linhas excluídas, cobertura global, cron, deploy ou limpeza assumidos. Próximo checkpoint: revisar PR, validar exportação, cobertura, franquia e simular alternância/retorno por pontos de entrada em ambiente isolado. Runbook: [R2_OWNER_REPLICA.md](R2_OWNER_REPLICA.md).

## Coleta temporária de despesas só no R2

A configuração padrão não muda. Só com a variável de repositório
`OBSERVABR_R2_ONLY_ENABLED=true` a coleta principal usa exclusivamente o
R2 privado e os coletores legados que escrevem no Supabase (geral, Scout e
CEAP) ficam pausados. Cadastro, proposições e votações não são migrados por
esse fluxo. A API continua servindo o acervo antigo: os novos arquivos não
entram automaticamente no painel público, nem constituem backup integral.

A cada rodada do Actions, o coletor percorre até oito páginas das despesas
do ano corrente do cadastro oficial, retomando no checkpoint privado. Cada
objeto minimizado é endereçado pelo conteúdo, gravado condicionalmente e
relido. Só páginas confirmadas avançam o checkpoint; o ETag evita sobrescrever
progresso concorrente. Não há credencial nem conexão Supabase no job R2.
A parada interna é 256 MiB ou 32.768 páginas processadas, o que vier primeiro;
isso não é um teto de cobrança da conta Cloudflare, que deve ser conferida
antes da ativação. Nenhuma exclusão do acervo nem alteração à API.

Ativação: verificar CI, bucket Standard privado, franquia atual e ausência de
jobs legados ativos. Habilitar a variável, executar uma vez na main e validar
`OBSERVABR_R2_ONLY_SUMMARY`, releitura e retomada via próximo checkpoint. Para
pausar ambas as coletas, pausar o workflow principal sem reativar as rotinas
legadas. Para voltar à configuração anterior, remover a variável após conferir
que nenhum job R2 está ativo. Os objetos arquivados são preservados.

### 14/12/2026 — continuidade do R2 privado e leitura pública
Somente o fluxo automático R2-only habilita variantes monetárias. Os demais
coletores preservam o comportamento anterior. A exceção exige documento,
valor bruto igual ao líquido em cada linha, valores distintos e igualdade
canônica de todos os demais campos dentro do grupo. IDs das variantes são
derivados da identidade anterior e dos centavos, independentes da ordem.
O campo opcional `monetaryVariantOf` vincula a observação à identidade anterior;
IDs e bytes de páginas não afetadas são preservados. Duplicatas exatas são
deduplicadas; divergências de outros campos continuam bloqueando a página.

Para a listagem, o navegador continua usando somente a API do ObservaBR.
A API deve usar um catálogo privado, delimitado e verificado, com hashes de
cada página, estado de cobertura e uma versão confirmada por recorte.
Antes de publicar, conciliar as variantes e seus montantes com as chaves
anteriores e versões de página já arquivadas. Cópias antigas da mesma despesa
não podem ser somadas novamente; variantes não comprovam uma revisão
financeira. Começar por um perfil e validar listagem, detalhe e retorno ao
Supabase em indisponibilidade do R2, sem tratar ausência no arquivo parcial
como ausência de despesa. Não ativar leitura direta do navegador, não
expor credenciais, não reativar a escrita antiga e não excluir dados.

## Conferência cadastral em 23/12/2026 às 08h31 de Brasília

[Relatório e contrato de revisão](INTELLIGENCE_ROSTER.md). A leitura limitada confirmou 513 IDs na Câmara e 515 no índice, com 512 comuns. A conferência antecedeu a extensão local da saída da CLI. A suíte de inteligência passou em 36 testes, incluindo referências por campo numa divergência com totais idênticos. Typecheck aprovado. Sem alteração em dados, schema, seed ou cron. Próxima etapa é a revisão institucional dos quatro IDs antes de eventual correção.

## 23/12/2026 — Leitura complementar de despesas R2

A API pública respondeu 79.101 despesas. A execução 51346725920 informou 738 linhas em oito páginas. São medidas de origens distintas. A [integração do lote](R2_EXPENSE_API.md) exige conferência privada antes de determinar o acréscimo real. O piloto valida as páginas, retém conflitos, exclui IDs e aliases já publicados e calcula os valores com a projeção financeira vigente, sem escrita no banco.

Ensaio HTTP local com oito páginas sintéticas e 738 linhas. A base de teste começou com uma despesa e um alias dentro da transação. O ensaio contou 736 adições e 737 registros combinados, um pendente e R$ 7.360,00 na soma. Painel, cobertura, histórico, resumo, filtros, paginação, CSV e detalhe verificados sob observabr_reader. O rollback retornou a contagem persistente de despesas a zero. O teste não mede o lote remoto. Sem alteração de agenda, migration, concessão de privilégio ou gravação no bucket.

## 23/12/2026 — Publicação automática das rodadas R2

A [prévia real](https://github.com/Meng0la/ObservaBR/actions/runs/51388079679) encerrou com 738 linhas válidas, zero duplicatas internas, zero em quarentena, 279 IDs ou aliases no índice e 459 adições possíveis sobre 79.101. O resultado combinado de 79.560 é uma projeção daquele momento. A [automação](R2_EXPENSE_API.md) usa o digest dessa primeira leitura e o inventário condicional para as próximas rodadas. O armazenamento público continua sem escrita de despesas.

Em base local isolada, com papel observabr_reader, o servidor passou de 737 para 738 registros sintéticos ao receber uma rodada nova e continuou com 738 na repetição. Painel, histórico, detalhe, cobertura, filtro, contagem de páginas e navegação em Chrome aprovados. Rollback confirmado com zero despesas persistentes. Passaram 69 testes de armazenamento e navegador e quatro do leitor Python, incluindo corrupção, retomada, relógio, sobreposição e falha do banco. Dois testes que exigiam o conjunto antigo de campos do cursor falharam inicialmente e foram atualizados para exigir também a revisão e o hash corretos. Nenhum job de coleta ou deploy disparado por esta implementação.


## 24/12/2026 — Recuperação das filas institucionais R2

Runs automáticos #5 e #7: 8 páginas e 617 linhas de origem de cadastro/proposição, 20 páginas acumuladas. #4, #6 e #8: zero páginas novas e request_guard; #8 falhou após tentativa na fila nominal. Não há contagem de nominais validada. Financeiro #82: 8 páginas e 646 linhas de origem (316 páginas acumuladas); job de escrita Supabase pulado. A correção proposta mantém orçamento e recortes; limita tentativas por página, reordena fila sem descartar pendências, distingue diagnósticos e corrige confirmação do manifesto. [Validação, limites e rollback](R2_INSTITUTIONAL_COLLECTION.md#correção-de-resiliência--24122026-proposta). Testes locais: 149 aprovados, 27 ignorados, typecheck/build/auditoria de produção aprovados; consulta oficial local bloqueada por DNS. Sem alterações em produção, novas execuções ou publicações.
