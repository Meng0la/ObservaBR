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

## Retomada em 22/12/2026

Os PRs #46 e #48 integraram a entrada cidadã e o diretório. O PR #47 integrou o diagnóstico de limites do piloto. A visão anual do perfil é a primeira entrega local da Fase 2. As demais linhas são planejamento revisável.

| Ordem | Projeto | Próxima entrega e critério de aceite |
|---|---|---|
| 1 | Perfil parlamentar, local | Abrir um perfil, consultar o ano e seguir cada contagem até a lista. Conferir filtros, origem e exportação da página. O ano se refere à data indexada e não comprova mandato. |
| 2 | Despesas e comprovantes | Separar competência e emissão no seletor. Seguir o mesmo recorte do painel até o registro, a fonte e o CSV. Testar mudanças de ano, estornos e pendências sem mudar sinais ou conciliar automaticamente. |
| 3 | Votos e proposições | Identificar a matéria, a decisão efetivamente votada, a orientação e o voto individual com referências por campo. Diferenciar autoria e coautoria apenas quando documentadas. Verificar urgência e destaque separadamente do texto principal. |
| 4 | Entenda o Brasil | Conectar os registros a explicações curtas sobre cota parlamentar, votação nominal e tramitação. Garantir retorno ao registro e navegação por teclado. |
| 5 | Scout e R2 | Revisar a falha source_budget da execução 51061125928. Em nova simulação manual, exigir hash atual e contadores. Antes da escrita, confirmar autorização operacional e franquia. Rastrear separadamente a promoção ao catálogo, à API e à tela. |
| 6 | Réplica e recuperação | Revisar o diagnóstico local 25218b5 e testar indisponibilidade, idade, integridade e recuperação. Verificar que o aviso público informa a data da cópia. Ensaiar restauração em ambiente isolado antes de considerar uma rotina externa. |
| 7 | Parquet e custos | Retomar o piloto local 36b217d. Comparar IDs, versões, hashes e valores originais e publicados por partição, incluindo a divergência CEAP. Medir custo e tempo antes de propor mudança de leitura. |
| 8 | Expansão documental e nacional | Priorizar fontes com IDs oficiais, licença e cobertura documentada. Exigir homologação independente de frequência, patrimônio, financiamento e vínculos. Manter os limites das Fases 4 e 5 e as restrições de privacidade. |

As frentes operacionais permanecem separadas do fluxo de consulta pública. A primeira simulação de R2 não gravou objetos. A réplica e o piloto Parquet têm trabalho local em branches distintas. Não há mudança de agendamento ou autorização implícita de produção neste plano.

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

## Rechecagem operacional em produção, 21/12/2026

### Disponibilidade e versão

- Às 11h49min48s de Brasília, o Chrome recebeu HTTP 503 em /api/health e na raiz, com x-render-routing igual a hibernate-pending-wake e Retry-After de 5 segundos. O log do Render registrou o Fastify aceitando conexões às 11h50min03s. Às 11h50min22s, ambas as rotas responderam 200 e a saúde retornou status ok. O início publicado ainda exibia Panorama. Esse ciclo comprova hibernação e retomada na segunda verificação. O 502 anterior permanece sem causa isolada.
- O Supabase respondeu select 1 durante a janela, com sete sessões e nenhuma aguardando lock naquele instante. A conexão do conector é distinta da API. Em apps/api/app.ts, o status ok testa a conexão do próprio serviço, sem garantir a disponibilidade de todas as consultas ou do armazenamento privado.
- O deploy manual de 18/12 registrado como live no Render usa 09a5c7d. A main em cf3ccff acrescenta a resiliência do coletor, testes e documentos, sem alteração em apps/api ou apps/web entre esses commits. A rodada 66 executou a main no GitHub Actions. A interface da Fase 1 permanece exclusivamente local.

### Verificação de publicação por amostra

Chrome em 390 px, apenas GET. Não houve download de documento bruto. As comparações abaixo verificam o hash de evidência apresentado com o índice, sem recalcular o hash da resposta original.

1. Controle no índice de dezembro, representante 220526. [Lista](https://observabr.onrender.com/#registros/expense?owner=220526&year=2026&month=12) → [detalhe](https://observabr.onrender.com/#registro/expense/63bb6a127c36106e167f576618a0d9b2d3624cc4a59414f4da23ab4cf5f276e6) → diálogo com SHA-256 coincidente e link oficial. O gráfico mensal abriu. Sem marcador de paridade R2 nessa amostra. A verificação do banco é de 09/12.
2. [Piloto de detalhe de 08/12](https://github.com/Meng0la/ObservaBR/actions/runs/48053509641), representante 220554. Na [segunda página de maio](https://observabr.onrender.com/#registros/expense?owner=220554&year=2026&month=5&page=2), o item ocupava a posição 28 de 152 segundo a ordenação da API. O clique abriu o [registro](https://observabr.onrender.com/#registro/expense/000557a17f104a56e0d55bb67f85f9b0952296d8f17a8c116534529315f8edc7). ID, representante e hash conferiram com PostgreSQL. O diálogo exibiu o mesmo hash e link da Câmara. O detalhe retornou Server-Timing r2-detail verified e o [histórico do perfil](https://observabr.onrender.com/#politician/220554/expense) retornou r2-history verified com gráfico renderizado. O primeiro exige igualdade da projeção com a cópia. O segundo confirma pelo menos um grupo mensal coincidente. O PostgreSQL define pertencimento e a listagem não comprova leitura do catálogo.
3. O Render informou R2_EXPENSE_DETAIL_READY e R2_HISTORY_CANARY_READY com 358 grupos. Já R2_OWNER_REPLICA_UNAVAILABLE ocorreu nas seis inicializações observadas desde 18/12 às 15h30 de Brasília. O [último piloto manual de réplica encontrado](https://github.com/Meng0la/ObservaBR/actions/runs/48056109101) ocorreu em 08/12. A janela de apps/api/storage-failover.ts é de 24 h. A cópia daquela data já seria inelegível. O log genérico não distingue expiração, configuração e erro de leitura. A rota de histórico de 204368 respondeu 200 com 11 grupos e marcador de histórico verificado, o que não prova contingência disponível. Não testar desligando o banco.

### Lacuna entre o arquivo recente e a publicação

scripts/storage/collect-expense-page.ts produz a página minimizada observabr-ingest-v1 com version, owner, year, page, records e sourceSha256. O digest do arquivo minimizado e o hash da fonte têm significados distintos. packages/scout/r2-first.ts relê os bytes e protege o cursor por versão. O caminho R2-only da rodada 66 não executa a gravação no índice. O resumo não fornece IDs nem manifesto por página. O conversor scripts/storage/expense_parquet.py requer outro contrato, com schemaVersion, month, rows, datas de coleta e verificação, versão, referência documental e situação financeira. O catálogo parte de manifestos validados. Não foi localizado consumidor que promova essas páginas recentes ao contrato mensal. Os últimos pilotos manuais de [Parquet](https://github.com/Meng0la/ObservaBR/actions/runs/46638701251) e [catálogo](https://github.com/Meng0la/ObservaBR/actions/runs/46686466267) encontrados são de 01/12.

**Planejamento sujeito a aprovação.** Primeiro classificar a falha da réplica com códigos de erro sem segredos. Em seguida, ensaiar em modo somente leitura uma página explicitamente identificada e um manifesto privado, verificar hashes, IDs, aliases, variantes e centavos, registrar metadados ausentes sem fabricá-los e bloquear promoção incompleta. Comparar detalhe, lista, perfil e gráfico por ID e período. Não tratar valor informado como conciliado. Para uma eventual renovação da réplica, exigir dry-run e autorização próprios, sem ampliar a validade. Não houve mudança operacional a reverter.

Validação local adicional em 21 testes de storage-r2-only, storage-direct-ingest, storage-expense-detail, storage-history e storage-failover. Todos passaram sem skips. Sem mudanças de código ou schema nesta rechecagem.
