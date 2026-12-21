# Acesso cidadão | auditoria anterior à implementação, 21/12/2026

Base remota cf3ccff (#44), após #43 (variantes monetárias), #39 (aviso vazio) e #42 (cadastro). Consulta pública sem PR aberto na hora da leitura. A main local 7cf7bb2 e a árvore hotfix/ceap-financial em 59a4863 com alterações não representam a versão publicada. Sem Node ou Postgres local em execução na retomada. Doze versões em supabase/migrations conferem com list_migrations remoto, o que não verifica conteúdo ou privilégios efetivos. Nenhuma mudança de banco prevista.

## Mapa e evidência

|Estado na auditoria|Componente e limite de evidência|
|---|---|
|Implementada e validada em teste local anterior|Início sob demanda, mapa por UF, perfil e diálogo em apps/web/tests/browser.test.mjs. Entenda em education.js e education-data.js, estático. Revalidar na nova interface.|
|Parcial|main.js dashboard restringe a consulta ao diretório, o cabeçalho pesquisa texto livre. results pagina e exporta 25 por página. apps/api/app.ts usa parâmetros, busca textual e similaridade. Não há contagem por categoria global.|
|Parcial|Perfil, propostas, votos, contexto e Explorer em main.js, deputy-votes.js, vote.js e explorer.js dependem de enriquecimento. Placar, votos e objeto são distintos. Dicionário e evidência ficam longe da pergunta.|
|Parcial|Câmara e piloto TSE local de deputado federal DF 2022, histórico limitado a 2018 em candidates.js. DATA_SOURCES.md desatualizado se lido como inventário do piloto. Não há busca municipal completa.|
|Com falha histórica|Timeout 57014 no painel de despesas. Mitigação em app.ts com 12 s, até duas consultas e cache de 32 recortes, 60 s de frescor e contingência sinalizada inferior a 15 min. Sem nova aferição em carga.|
|Implementada, sem homologação integral|Scout, backup, réplica e R2 abaixo. Saúde HTTP inconclusiva na primeira leitura. Não inferir deploy pelo SHA da main.|
|Planejada|Expansões nacionais, documentais e IA. Não ativar nesta entrega.|

## Operação e dependências

Câmara → packages/collectors/camara → packages/scout/general-batch.ts e store.ts → PostgreSQL → API → Vite. Verificar limites de tempo/bytes, lock, retries com atraso e jitter, fila terminal, quarentena, identidade, revisão e reexecução pelos testes general-batch, pipeline, backfill, continuous e enrichment. Integrações condicionais exigem banco isolado. Preservar 2026 → 2025 → 2023 → 2024. Não alterar cron ou gates. A descrição de execução exclusivamente manual diverge de collection.yml, que já contém cron e caminhos mutuamente condicionados.

PROJECT_STATE registra ABORT_ERR em #59/60/62/64 e retomada #65 com 8 páginas, 637 linhas e 196 páginas acumuladas. O run 50811026331 tem etapa R2 privada concluída. O workflow storage-direct-ingest #9 foi teste de PR. scripts/storage/collect-expenses-r2-only.ts grava objetos e checkpoint confirmado, sem publicação automática. packages/scout/r2-first.ts é caminho distinto. Testar retomada sem pular página e falha de confirmação. Não equiparar sucesso, linhas, IDs únicos e publicação.

expense_parquet.py normaliza e verifica partições, expense_catalog.py valida manifestos. Em apps/api, storage-hybrid compara histórico, storage-shadow observa em paralelo, storage-cache limita reutilização, storage-failover controla contingência, storage-history e storage-expense-detail atendem recortes específicos. Não há comprovação de que a página nova alimenta o catálogo servido. Antes de reduzir PostgreSQL exigir reconciliação por ID, contagens, centavos, revisões, bytes e hashes, teste de restauração independente criptografada, RPO/RTO, custo e reversão. Preservar objetos e aliases. CEAP exige piloto independente, dry-run revisável, hash esperado e autorização.

## Experiência e decisões

Nove links concorrendo com busca na mesma linha exigem rolagem lateral e vocabulário legislativo. Seis perguntas em lista editorial com divisores, título Newsreader, formulário central, escopo visível e menu que quebra em linhas. Manter olho, Manrope, Plex Mono, tokens e temas. A pessoa começa pela pergunta, analisa com filtros e exportações existentes e confere fonte, metodologia e Explorer no registro. Sem login. Preservar hashes antigos. Preferir interpretação explícita local a serviço externo ou novas consultas em paralelo. Risco de ambiguidade em siglas e nomes, mitigado por filtros visíveis e pesquisa literal. Agrupar só a página recebida. Extrair intenções e explicações de main.js, manter app.ts intacto para não misturar refatoração com entrega visual.

Arquivos previstos em apps/web/src incluem main.js, módulo de pesquisa e orientação, style.css e, conforme necessário, index.html, testes em apps/web/tests e tests, este relatório e continuidade. Sem contrato novo no servidor.

## Backlog revisável

|Prioridade e fase|Impacto / esforço / risco|Entrega e dependência|
|---|---|---|
|P0 F1|alto / médio / médio|Perguntas, navegação, busca, linguagem, acessibilidade, Entenda. Depende das rotas atuais.|
|P0 F3, investigar desde já|alto / alto / alto|Rastrear ID privado até catálogo, API e tela. Separar última tentativa, último sucesso, linhas, únicos, publicados, pendentes, falhas transitórias e finais, cobertura com denominador. Exige acesso autorizado e orçamento.|
|P1 F2|alto / alto / médio|Dossiê por mandato, autoria e coautoria, tramitação, objeto efetivo, destaques, placar e votos com fonte por campo. Do total ao documento com ano, mês, categoria e representante. Separar bruto, líquido, coerente, verificado e pendente. Comparar somente períodos equivalentes.|
|P1 F3|alto / alto / alto|Medir cache frio/quente, falha da origem, duplicação, custo por partição e recuperação. PostgreSQL transacional, R2 privado, Parquet e DuckDB apenas após paridade.|
|P2 F4|médio / alto / alto|Frequência com justificativas, patrimônio declarado, receitas eleitorais, emendas, contratos e grafo Cytoscape. Cada aresta indica tipo, IDs, período e prova. Sem inferir irregularidade. Judicial separado sujeito a aprovação, identidade comprovada, decisão, recurso e desfecho.|
|P2 F5|alto / alto / alto|Consolidar Câmara, depois Senado, TSE, transparência federal, estados e municípios. Estudar PNCP, Siga Brasil, Transferegov, IBGE, SAPL e diários por licença, acesso, IDs, testes, cadência, cobertura e privacidade. Reusar critérios de REFERENCE_ARCHITECTURES sem copiar bases. API ampliada versionada. RAG futuro somente leitura, documentos autorizados tratados como entrada não confiável, ferramentas limitadas, sem SQL livre, cálculo determinístico, citação por afirmação e recusa por insuficiência.|
|P2 editorial|médio / médio / baixo|Ampliar Entenda com orçamento, tributos, participação e fiscalização. Unir autoria, objetivo, código, licença, correções, custos, financiamento sem influência, fontes, limites e histórico em página institucional.|

## Segurança, aceitação e reversão

Revisão estática orientada a ASVS, API Security e minimização LGPD. Manter texto externo via el, parâmetros URL codificados, Zod e bind SQL, CSP Helmet, limites por instância e timeout. Validar IDs na projeção pública, nunca construir destino remoto a partir do termo. Revisar allowlist, redirects e tamanho nos coletores, RLS e grants, TLS, papéis distintos, ACL privada e supressões antes de ampliar acesso. Riscos residuais de abuso distribuído, dados pessoais em termos, cache antigo, supply chain e privilégios efetivos. Sem teste intrusivo ou certificação.

Rodar npm test, typecheck, build, auditoria de dependências e client-secrets. Chrome em 390/768/1024/1440/1920, dois temas, teclado, contraste AA (4,5:1 texto normal), console, links antigos e falha. Meta de zero API, mapa ou gráficos ao abrir, até três ações para o destino principal. A UF, B despesa até origem, C objeto e voto, D cargo, E candidatura, F insuficiência, G celular. Distinguir simulação e índice real.

Sem migration. Depois de revisão e autorização, build e publicação do frontend compatível com API atual. Reverter o commit da interface e republicar o build anterior, conferir hashes históricos e ausência de chamadas no início. Nenhum rollback de dados.

## Evidência operacional verificada após o diagnóstico

Em 21/12, [rodada 64](https://github.com/Meng0la/ObservaBR/actions/runs/50697646937) com source_page/ABORT_ERR. Na [65](https://github.com/Meng0la/ObservaBR/actions/runs/50734042285), 09a5c7d, status ok, 637 linhas, oito páginas, 196 páginas acumuladas e 3.706.427 bytes acumulados. A [66](https://github.com/Meng0la/ObservaBR/actions/runs/50811026331), às 13h27 UTC, executou cf3ccff, status ok, 697 linhas em oito páginas de 2026, 204 páginas e 3.867.401 bytes acumulados. Delta informado de 160.974 bytes. O job collect foi ignorado. Esses contadores não medem o bucket inteiro, operações tarifáveis, despesas únicas ou visibilidade pública. Medição de fatura e alertas continuam pendentes.

A checagem HTTP pública em Chrome retornou 502 em /api/health e 503 em / depois de falhas de conexão em outros clientes. Não atribuir a falha ao Render ou ao banco sem confirmar na origem. O conector Render estava sem workspace selecionado. Versão servida e paridade com o acervo privado não confirmadas. Prioridade P0 operacional para revisão separada. Conferir implantação e saúde, depois rastrear uma amostra autorizada por ID e hash do manifesto até API, lista, gráfico, vínculo e detalhe. Não contornar a privacidade do R2 nem alterar o modo de leitura. Nenhum objeto removido ou serviço acionado para coleta.

## Fase 1 local

A entrada e o cabeçalho usam search.js. Termos com aspas duplas preservam o escopo global do índice. O reconhecimento abrange UFs, deputados, partido por sigla explícita, projetos, despesas, votação, voto nominal e candidatura. Texto livre mantém unaccent, busca textual e similaridade existentes. Não há corretor universal. O piloto eleitoral continua separado e recebe consulta por link ou intenção explícita. A busca agrupa a página corrente, mantendo a ordem da primeira ocorrência de cada categoria e a ordem interna. CSV e JSON conservam a ordenação da API. #leis é uma entrada adicional. guidance.js reúne perguntas, glossário contextual, caminhos de educação e roteiro para verificar fontes.

Testes adicionais em tests/public-search.test.ts e apps/web/tests/access.test.mjs. A inspeção de contraste foi extraída sem mudar o cálculo de tests/phase02.test.mjs para tests/text-contrast.mjs. Os testes browser e live usam o novo título. Verificações com cenários controlados não substituem pesquisa com pessoas iniciantes. A meta de três interações não foi cronometrada com participantes. Para reproduzir, usar Node 24 e npm ci, npm run build e node --test apps/web/tests/access.test.mjs com CHROME_BIN se necessário. Capturas locais em .tools/acesso. A primeira matriz mostrou instabilidade das dimensões na troca de viewport, corrigida aguardando dois quadros antes da captura.

## Resultado e limitações de aceitação

- A e G passaram no teste access com UF SP, teclado, rota do cargo, exportação preservando mês e página e dez capturas do início. Menores contrastes de texto HTML sobre superfície sólida foram 7,857 no escuro e 6,779 no claro. Controles nativos, leitor de tela e canvas precisam de avaliação adicional.
- B e C receberam testes locais com dados controlados de recorte financeiro, falha 503, painel, evidência, objeto, voto e placar. A navegação completa de despesa real até o documento oficial e a prova de publicação R2 continuam pendentes.
- D e E usaram capítulos e piloto estáticos. F cobre índice vazio, espera e indisponibilidade. Os testes não simulam uma pesquisa de usabilidade com público leigo.
- npm test com banco isolado teve 105 aprovações e dois contratos externos ignorados. Na versão final passaram os testes de pesquisa e educação, typecheck, build, sentinela, oito testes de navegador e git diff --check. npm audit retornou zero vulnerabilidades conhecidas. A sentinela detecta inclusão acidental das variáveis testadas e não equivale à varredura de todos os segredos históricos.
- O Vite alerta para bundles grandes, incluindo MapLibre sob demanda. Fastify e pg apresentaram avisos de depreciação em integração. Sem descrédito dos avisos ou ajuste de limiar. Reavaliar em atualização separada.
