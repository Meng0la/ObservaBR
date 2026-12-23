# Despesas da coleta direta na consulta pública

## Escopo de 23/12/2026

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
