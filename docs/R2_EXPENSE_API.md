# Despesas da coleta direta na consulta pública

## Painel por competência em revisão

O parâmetro opcional `month` de 1 a 12 em `/api/expenses/dashboard?year=2026&month=1` restringe o painel à competência e retorna o mês numérico. Sem esse filtro, o contrato anual permanece igual. Não somar consultas mensais para reconstruir o ano, pois registros sem competência mensal válida podem integrar o anual. O filtro atua sobre o acervo já conciliado, preservando a quarentena entre competências. Cache e consultas simultâneas distinguem versão do acervo, ano, mês e categoria. Continuam válidos os avisos de cobertura parcial e cópia datada. Cada envio consulta um único período.

## 30/12/2026 — P0 do painel após recuperação (proposta)

Na main ef89af6, houve dois cancelamentos 57014 com acervo pronto. O plano estimado mantém a varredura do índice público e as exclusões de IDs e aliases. A proposta calcula quatro conjuntos de agrupamento em uma passagem e reutiliza somente os resumos. Mediana local de 297 para 262 ms, sem reprodução dos 12 s. Nenhuma mudança remota. Após aprovação, conferir cancelamentos e equivalência no Render antes de considerar resolvido.

Suíte local com 153 aprovados e 27 ignorados. Os quatro testes do painel também passaram com PostgreSQL, incluindo o teste optativo. Chromium com SQL simulado, escala, typecheck e build passaram (aviso de tamanho). Auditoria de produção sem alerta alto ou crítico, com alerta moderado existente em minimatch. Sem migration. Reverter o commit e republicar o artefato anterior se houver regressão.

### O que foi observado

O catálogo remoto estima 120.817 linhas e 18.048 páginas em records. O conector reportou work_mem de 2.184 KiB. A configuração do leitor da API pode diferir. EXPLAIN remoto sem execução, com arrays sintéticos de 17.567 posições e tabelas qualificadas, estimou 395 linhas de despesas do ano e cinco leituras da projeção anual no plano anterior. O novo plano usa MixedAggregate e estima 601 linhas de resumo. Ambos usam varredura sequencial e Merge Anti Join. Estatísticas históricas de consultas do painel mostram blocos temporários escritos, mas não identificam a causa ou duração de cada operação cancelada. Nenhum EXPLAIN ANALYZE em produção.

### Ensaio isolado

Executar `node tests/dashboard-plan.mjs --local-test` no PostgreSQL vazio descrito abaixo. Somente o ensaio local executa EXPLAIN ANALYZE. Foram simulados 120.817 registros, 79.000 despesas, 70.000 do ano, 521 titulares, 23 categorias do índice e 17.567 candidatos. A distribuição por ano e larguras são hipóteses. São excluídos 7.813 IDs de outro ano e um alias. Restam 9.753 adicionais, 79.753 linhas e soma de 797.530,00. Todos os pares passaram por Fastify com o mesmo recorte. Sem concorrência, RLS ou rede representativas.

| Métrica | ef89af6 | Proposta |
|---|---:|---:|
| HTTP local em ms | 297, 300, 269 | 262, 339, 225 |
| Blocos temporários lidos por plano | 2389 | 553 |
| Blocos temporários escritos por plano | 1012 | 553 |
| Pico mediano Node em KiB, inclui dados sintéticos | 144192 | 135884 |

A máscara GROUPING identifica categoria (3), mês (5), titular (6) e total (7), mesmo quando o valor original é nulo. O filtro não remove opções do seletor. Meses inválidos continuam fora da série mensal. Valores pendentes ficam fora da soma. Não há novo cache, alteração do timeout ou mudança na projeção privada.

Um índice parcial local por expressão de ano para despesas ocupou 565.248 bytes e foi escolhido pelo planejador. Uma execução de 310 ms manteve os 553 blocos lidos e escritos. O ano abrange grande parte da tabela simulada. Não há evidência suficiente para propor sua criação em produção. Se os cancelamentos persistirem, comparar leituras, CPU e blocos temporários por versão com a função da API e avaliar uma projeção compacta em ambiente isolado antes de solicitar qualquer migration.

## 29/12/2026 — Painel anual em revisão

Durante a recuperação automática, cada bloco verificado continua disponível às rotas. Antes da base, o painel usa o índice. Durante a carga, inclui também as páginas já validadas. Com o banco disponível, responde 200 e marca o subtotal com expenseArchive.partial e status loading ou unavailable (falha). Os avisos acompanham a leitura, inclusive em cache. Após falha, a última versão válida permanece disponível. Erro de banco sem cópia recente ou limite de concorrência continuam podendo causar 503. Concluir a leitura do inventário não implica cobertura integral da Câmara.

Em 28 e 29/12, o Render registrou 117, 85 e 104 segundos entre BATCH_READY e o último FEED_READY observado em cada sequência (19, 19 e 22 rodadas). Isso exclui o tempo anterior à base. O leitor web genérico não usa Retry-After. O painel usa o estado explícito de carga no JSON e consulta /api/expenses/archive-status após intervalos de 15, 30, 60 e 120 segundos somente durante loading. Esta rota lê apenas o estado em memória, sem SQL ou acesso ao bucket. Ao receber ready, o painel recalcula uma vez. Ao esgotar tentativas ou falhar, mantém o aviso e oferece atualização manual. Sair da tela cancela a espera. Validar após build com CHROME_BIN apontando para Chromium e `node tests/dashboard-loading.mjs`.

A conferência de carga envia somente IDs. O painel envia ao PostgreSQL arrays parametrizados de IDs, titulares, meses, categorias, datas de arquivo e valores decimais do ano selecionado. Os dois caminhos consultam IDs e aliases de todos os anos no momento da consulta. O SQL preserva NUMERIC, conciliação CEAP no índice, pendências, limites e timestamps. O detalhe continua usando a projeção rastreável, com hashes e posição. O painel não recebe chaves privadas. A seleção reaproveita uma única materialização. Os arrays elevam o pico de memória por consulta. Monitorar concorrência e latência.

Para repetir o ensaio, usar PostgreSQL local descartável vazio em 127.0.0.1 porta 54678, banco e usuário postgres, e executar `node tests/dashboard-scale.mjs --local-test`. A transação cria um esquema isolado e termina em rollback. A criação falha se o esquema já existir. Conferir contagem, total, pendência, mês, ranking e novo alias com filtro.

Após revisão e autorização, publicar API e frontend juntos sem migration. Acompanhar o fim da recuperação e conferir painel com e sem categoria, contagem do acervo, erros 57014 e latência. Reverter ao artefato anterior se houver diferença contábil ou regressão. A reversão remove a indicação específica de carregamento.

## Atualização automática após o piloto de 23/12/2026

O mantenedor autorizou automatizar a publicação a cada rodada. A [prévia 51388079679](https://github.com/Meng0la/ObservaBR/actions/runs/51388079679) confirmou oito páginas e 738 linhas do lote inicial. Naquela leitura, 279 já correspondiam a IDs ou aliases, 459 eram inéditas e a união calculada foi de 79.560 despesas. A consulta pública calcula a contagem atual a cada leitura. O código usa o digest da prévia como referência da primeira carga. Não há aprovação manual de novos hashes.

O fluxo operacional já existente só gera novos manifestos no ramo collect_r2_only. Não altera a frequência do GitHub Actions, o cron geral ou o conjunto de deputados. A cada rodada com progresso, o coletor confere a releitura das páginas e do manifesto privado. A atualização condicional do checkpoint confirma o manifesto. Uma falha pode deixar apenas as páginas completas anteriores à falha confirmadas. Objetos sem confirmação são ignorados. O histórico anterior sem manifesto fica restrito ao lote já conferido.

A API com R2_ENDPOINT configurado inicializa a carga em segundo plano na subida do serviço. Requer permissão de leitura e listagem no bucket e as credenciais do leitor existentes. O primeiro lote usa a janela da execução e até 34 páginas de inventário de mil chaves, sempre conferindo o digest. A partir dele, o processo consulta o checkpoint a cada cinco minutos após a última leitura. Só carrega os manifestos novos e as páginas referenciadas. Processa até quatro rodadas por vez, no máximo 32 páginas, e espera dez segundos entre blocos atrasados. Após reinício refaz a leitura a partir da base. Durante a recuperação, a API pode mostrar uma visão anterior. Nenhuma consulta de cidadão dispara leitura do bucket.

A atualização verifica a continuidade do inventário, os hashes, a origem e o contrato dos recibos e das páginas. Repetições entre rodadas não somam de novo. Conflitos e variantes monetárias ficam fora da projeção. A API confere o resultado com o papel de leitura antes de trocar a versão em memória. Uma falha mantém a última versão válida no processo e causa nova tentativa no próximo intervalo. O log registra R2_EXPENSE_FEED_RETAINED sem expor os objetos. Em uma primeira carga sem sucesso, o índice continua disponível com o alerta de cobertura reduzida. A página já aberta reflete a mudança na próxima consulta. As chaves de cache de painel e cobertura consideram a revisão. Não há monitoramento pelo navegador.

Sem migration. Após integração e deploy, conferir R2_EXPENSE_BATCH_READY e, depois de uma coleta com progresso, R2_EXPENSE_FEED_READY. Conferir /api/summary e /api/records?kind=expense&archive=1. O total do acervo pode mudar se o índice passar a conter uma despesa. A listagem envia a projeção uma vez por página normal e usa contagem na mesma consulta. A consulta de página vazia fora da faixa pode exigir contagem separada.

Limites de proteção do processo em 60 mil candidatos e 60 mil identificadores retidos, além do orçamento existente do coletor. Exceder o limite preserva a visão anterior e exige revisão da capacidade, sem aprovar lotes individualmente. Monitorar latência e memória com o crescimento do JSON em trânsito. O acesso por listagem é necessário na carga inicial. Um erro permanente em um manifesto interrompe o avanço para preservar a sequência.

Para interromper a atualização, usar OBSERVABR_R2_AUTO=false no serviço e reiniciar. Sem R2_EXPENSE_BATCH_PIN o site volta ao índice principal. Para manter só a base, informar o digest da prévia em R2_EXPENSE_BATCH_PIN. No coletor, interromper a emissão removendo a variável OBSERVABR_R2_MANIFEST_ENABLED no job, preservando o leitor de checkpoint ampliado. Não reverter para um coletor antigo que rejeita o campo opcional publications. Não apagar nem editar o cursor para fazer rollback.

## Histórico do piloto manual de 23/12/2026

A [execução 51346725920](https://github.com/Meng0la/ObservaBR/actions/runs/51346725920) registrou oito páginas, 738 linhas projetadas e 252 páginas acumuladas. O resumo público consultado retornou 79.101 despesas. O coletor gravou páginas JSON v1 sem manifesto operacional. A API consultava records nas contagens e listas. Os leitores mensais de Parquet, histórico e contingência não indexam esse formato.

O piloto isola o intervalo da etapa de coleta, de 16h19min53s a 16h20min21s UTC, no commit 8f88526. As constantes de scripts/storage/expense-ingest-batch.json delimitam a conferência. O total exibido vem da consulta. Uma gravação anterior reaproveitada ou outra escrita simultânea pode inviabilizar a seleção por intervalo. Antes de aprovar, conferir ausência de sobreposição com outras coletas e o relatório. Uma janela temporal sozinha não prova autoria dos objetos. Não estender a janela para fazer os números coincidirem.

## Caminho de leitura

1. O leitor do servidor faz um LIST restrito ao prefixo de ingestão e exige resposta completa de até mil chaves. Havendo truncamento, interrompe. Seleciona oito objetos distintos no intervalo. Limites de oito GETs de até 64 KiB cada, sem redirecionamentos, sem escrita e com prazo externo de 90 segundos. Falhas ou diferenças de hash bloqueiam o lote inteiro. Não há chamadas ao R2 por navegação.
2. O Node confere o hash dos bytes de cada objeto, o esquema, URL oficial, proprietário, posição, competência, forma dos valores, número de linhas e ausência de campos extras. O SHA da resposta original da Câmara é uma referência preservada pelo coletor. O JSON minimizado não permite recalcular esse SHA. O digest de aprovação vincula o lote, os nomes com hash e os instantes de arquivamento.
3. IDs idênticos com a mesma projeção contam uma vez. Projeções conflitantes e variantes monetárias ficam retidas para revisão. IDs e aliases conhecidos no PostgreSQL prevalecem. Nenhuma revisão ou página é apagada. Um valor líquido inconsistente fica pendente e fora da soma segundo a mesma regra contábil do índice.
4. A API mantém a projeção em memória por processo. A consulta passa as páginas aplicáveis como parâmetro JSON, usa NUMERIC e exclui IDs presentes no banco a cada leitura. Não existem INSERTs, tabelas temporárias, novas credenciais de escrita, migrações ou alterações na coleta. O lote aumenta o tráfego entre a API e o banco e o custo de CPU das consultas. Medir latência antes de ampliar o volume.
5. Resumo, listagem, pesquisa, exportação, detalhe, painel, histórico e contagens de cobertura incluem os registros elegíveis. A rota de cobertura preserva os ciclos oficiais e o denominador desconhecido. O cache do painel e o da cobertura mantêm seus prazos existentes. Com o lote ativo, /api/summary informa expenseArchive.added e /api/records?kind=expense&archive=1 restringe a lista às adições. O filtro explícito devolve 503 se o lote não estiver ativo.
6. A fonte mostra o dia da coleta, pois a janela inteira está no mesmo dia em Brasília. Para a projeção v1 o campo collected_at registra a entrada no acervo, obtida de LastModified. O horário da consulta original é desconhecido e data.sourceCollectedAt permanece nulo. A verificação do arquivo no servidor não renova a consulta à Câmara. Não reconstruir fornecedor, documento ou dados pessoais ausentes.

## Validação e ativação

Sem migration. O código é inativo por padrão. Após revisão e integração pelo mantenedor, executar manualmente **Conferir despesas privadas do R2 sem gravar** na main. O PR executa apenas os testes sem credenciais desse workflow. O ensaio de leitura usa o cliente R2 e a URL de leitura da API já cadastrados no Actions. Nenhuma chave privada de objeto ou resposta é enviada aos logs. A saída traz o hash de aprovação e contagens.

Conferir projected = candidates + duplicates + quarantined, candidates = additional + alreadyIndexedOrAliased e combined = baseline + additional. Verificar os motivos das retenções antes de promover o lote. Se a leitura falhar, manter a versão anterior e verificar intervalo, limite do inventário e acesso LIST/GET. Não contornar a validação nem repetir o coletor para servir o lote.

Somente depois da autorização operacional, usar o hash revisado em R2_EXPENSE_BATCH_PIN no serviço com credenciais de leitura e publicar a versão revisada. O servidor refaz a verificação no início. Conferir R2_EXPENSE_BATCH_READY, o acréscimo no resumo, a lista filtrada, a primeira e a última página, detalhe, CSV, histórico e painel. Se a carga falhar, a API preserva a leitura do índice, registra R2_EXPENSE_BATCH_UNAVAILABLE e avisa na interface sobre indisponibilidade parcial. Para reverter, retirar a variável e reiniciar o serviço ou restaurar o build anterior. Os objetos permanecem intactos.

## Testes isolados

Usar python3 tests/ingest-reader.py e node --test tests/storage-ingest.test.ts. Para o teste HTTP, usar base descartável observabr_ingest_test em 127.0.0.1 na porta 55793 com migrations, sem despesas e com usuário postgres local. Definir PGPASSWORD local e CHROME_BIN, compilar o frontend e executar node tests/ingest-http.mjs --local-test. O teste usa transação externa com rollback e papel observabr_reader para as consultas. Os casos sintéticos permanecem em tests. O ensaio remoto está pendente.
