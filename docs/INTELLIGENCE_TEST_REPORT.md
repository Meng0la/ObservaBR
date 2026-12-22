# ObservaBR Intelligence 2.0 · relatório de 22/12/2026

**Situação** — Entrega incremental local na branch feat/intelligence-2, base 0e72d5f. Nenhum dos novos recursos foi homologado ou publicado. Os números do piloto referem-se à leitura do índice que já estava disponível. A ampliação nacional continua condicionada à revisão.

## 1. Objetivo

Levar uma consulta do cidadão até registros verificáveis, experimentar a descoberta documental com orçamento fechado e permitir conferência e correção sem automatizar conclusões sobre pessoas.

## 2. Diagnóstico

A [auditoria inicial](INTELLIGENCE_ARCHITECTURE.md) encontrou frontend, API, índice, Scout e infraestrutura aproveitáveis. A mesma revisão da main estava no Render. O checkout de trabalho anterior tinha mudanças independentes. Há incerteza sobre cobertura, promoção das últimas coletas, divergências financeiras, falha do piloto de manifesto por orçamento e restauração externa. Não foi demonstrada a necessidade de serviços de IA, grafo remoto ou segundo mecanismo de indexação.

## 3. Alterações e medição por fase

A coluna inicial registra a capacidade observada ou a ausência de medição. Não há série histórica comparável de latência, precisão, acessibilidade ou custo unitário de produção.

| Fase | Base | Resultado incremental e estado |
|---|---|---|
| 0. Auditoria | 12 migrations locais e 12 registradas remotamente | Banco descartável com 12 migrations. 120 testes aprovados e 2 ignorados na base. Backlog e riscos registrados |
| 1. Consolidação | Pesquisa de registros, perfil anual e CEAP existentes | Seis objetivos de entrada, três modos, escolha por ID, dois parâmetros novos na API, zero requisições de dados na abertura da home testada. Sem ampliar cobertura remota ou modificar valores |
| 2. Scout Intelligence | Sem execução deste protocolo | Dez participantes, 21 GET, 160 IDs documentais. Preparação offline, identidade e revisão testadas localmente. Quatro testes do extrator, OCR apenas simulado |
| 3. Acervo | Registros dispersos entre telas | Três tipos de registro no perfil com consulta paginada, referências, linha do tempo e exportação. Sem originais externos |
| 4. Novas fontes | Câmara e piloto TSE prévio | Registro de 19 categorias institucionais e editoriais. Nenhuma nova fonte homologada. Contratos, licenças e quotas em avaliação |
| 5. Relações e manifestações | Grafo existente em outro contexto | Grafo de um salto por página e triagem privada de quatro tipos de manifestação. Sem coleta social, histórico público ou verificação automática de promessas |
| 6. Radar | Conciliação e pendências prévias | Duas regras explicadas na página de despesas. Falsos positivos não medidos. Sem alerta acusatório ou distribuição |
| 7. Recuperação | Busca textual e dados estruturados | Perguntas determinísticas com recortes, consulta temática e subtotal parcial por competência. RAG e avaliação de modelo permanecem propostos |
| 8. Ferramentas | Diretório, CSV e educação existentes | Comparador de dois representantes, guia, coleções de até 100 itens, conferência opcional ao abrir, contestação e JSON. Sem sincronização ou entrega externa |
| 9. Expansão | Sem referência de precisão para o piloto | Nenhuma expansão. Não extrapolar resultados para 513 deputados, outras Casas ou entes locais |

## 4. Arquivos e revisões

| Commit | Superfície |
|---|---|
| 8ce57a7 | docs/INTELLIGENCE_ARCHITECTURE.md, PROJECT_STATE e ROADMAP |
| 5639428 | apps/web/index.html, apps/web/src, estilos, modos, pesquisa, acervo, coleções e testes de navegador |
| 598ddd5 | packages/intelligence, scripts/intelligence, tests/intelligence-*.test.ts e [protocolo](INTELLIGENCE_PILOT.md) |
| f750dd0 | scripts/documents e tests/document_extraction.py |
| ba53dc9 | apps/api/app.ts, operational-metrics.ts, contexto de votações, filtros e testes |
| f4d336a | apps/web/src/assistance.js, navegação, correção e testes de jornada |
| 205b1d4 | Planejador, validação de UF, scripts/intelligence/prepare.ts, testes e [registro de fontes](OSINT_SOURCE_REGISTRY.md) |

O inventário exato pode ser obtido com `git diff --name-status 0e72d5f HEAD`. Não há alteração de workflow, migration, segredo ou dependência npm.

## 5. Funcionalidades verificáveis

Na interface local, iniciar pela home, escolher uma pergunta de voto por tema, selecionar o cadastro, conferir a votação e exportar o CSV com o recorte. No perfil, abrir Acervo, Linha do tempo, ObservaGraph e ObservaRadar. Conferir o campo e a versão pela evidência. Salvar na aba, anotar, exportar a coleção e comparar os dados. O guia explica como ler as limitações. As CLIs de preparação e revisão são privadas e independentes da navegação.

## 6. Justificativa

A reutilização de consultas delimitadas, tokens, componentes e IDs institucionais reduz o risco de perder contexto entre interfaces. A CLI privada separa triagem e publicação. O [extrator](DOCUMENT_PROCESSING.md) separa formatos binários do caminho JSON. O [registro de decisões](INTELLIGENCE_ARCHITECTURE.md) explica alternativas, custos e limitações.

## 7. Testes executados

- Node 24 e PostgreSQL 17 local isolado. `npm test`, `npm run typecheck` e `npm run build`. Regressão SQL, RLS e privilégios, contexto temático, proteção contra confusão de IDs, despesas, estornos, recuperação e checkpoints. Casos de rede simulada, limites, identidade, revisão idempotente, telemetria e comandos privados.
- Playwright com Chrome. Dez casos de acesso, navegação, diretório, perfil, despesas, marca e Intelligence, mais um caso de educação no preview. Interceptação de dados nos testes de jornada. Console, overflow, contraste textual e capturas em 390, 768, 1024, 1440 e 1920 px nos dois temas. Evidências locais ignoradas pelo Git em .tools/intelligence e .tools/acesso.
- Python 3.12 com pypdf verificado. Quatro casos com bytes sintéticos, incluindo PDF textual, recusa de documentos corrompidos e caminho de OCR substituído em teste.
- Auditoria npm de produção com as autoridades de sistema após falha inicial de TLS. SBOM CycloneDX local do lockfile com 112 componentes, sentinela de build e revisão do diff. Não executar novamente o piloto real como parte dos testes.

## 8. Resultados

| Medida | Resultado |
|---|---|
| Suíte Node na base e no fim | 120 e 137 aprovados, respectivamente. Duas omissões em cada rodada, zero falhas |
| Contratos ignorados | Cinco recursos e resposta nominal da Câmara ao vivo, enriquecimento oficial ao vivo |
| Typecheck e build | Aprovados. Avisos de chunks acima de 500 kB e depreciações em Fastify e pg |
| Navegador e Python | 11 e 4 aprovados, respectivamente. Sem homologação integral de acessibilidade |
| Piloto real | Nove UFs, nove partidos, 236.302 bytes em 20,673 s. 163 vínculos de proposição e 114 registros nominais. 277 associações para 160 IDs distintos. Zero duplicatas exatas nesse recorte |
| Qualidade | Metadados aceitos nas 277 projeções. Zero originais abertos. Precisão, falsos positivos e cobertura nacional não aferidos |

## 9. Vulnerabilidades e controles

A auditoria npm de produção retornou zero vulnerabilidades conhecidas. A sentinela não apareceu nos 29 arquivos de saída verificados. O Advisor de segurança consultado na auditoria não sinalizou ocorrências. Essas verificações não certificam o produto. O [modelo de ameaças](THREAT_MODEL.md) cobre identidade, injeção, privacidade, adulteração, indisponibilidade e elevação de privilégios. A preparação recusa campos e operadores fora do esquema, não executa texto recuperado e remove contexto e temas de uma manifestação retirada.

## 10. Riscos remanescentes

Controle de acesso herdado no Windows, texto em exportações, pseudônimo local sem autenticação forte, DNS delegado quando há proxy, falta de orçamento entre processos, cron e recuperação externa sem evidência completa. Validar isolamento e dependências nativas antes de processar arquivos. Medir latência do filtro temático com volume representativo. A API antiga pode ignorar filtros desconhecidos. Não disponibilizar a nova UI contra uma API incompatível.

## 11. Impacto financeiro

Zero gasto adicional com provedores no piloto. Zero escrita R2. Não se mediu o custo de banda, CPU, armazenamento já contratado ou revisão humana. A representação JSON projetada do catálogo ocuparia 295.865 bytes, sem índices ou SQLite. Ver [franquias e condições](OSINT_SOURCE_REGISTRY.md). Nenhuma extrapolação de custo nacional.

## 12. Infraestrutura

Sem push, deploy, merge, migration remota, gravação de dados em produção ou alteração de agendas. A única leitura do piloto foi pela API pública existente. As novas métricas internas são opcionais e desligadas por padrão. Banco de teste e artefatos locais permanecem separados da aplicação publicada.

## 13. Limitações e pendências

Não se executaram OCR real ou contêiner, testes integrais da produção, homologação de todos os conectores, contextualização judicial operacional, validação humana dos alertas, avaliação de IA ou carga nacional. O teste de texto com instrução hostil verifica tratamento inerte. Não mede resistência de um modelo de linguagem. O Workspace depende da sessão. A triagem de manifestações não alimenta automaticamente o perfil. Não se comprovou correção da falha remota de orçamento ou promoção do último agendamento.

## 14. Ordem de publicação e rollback

Nenhuma migration nova. Após revisão e autorização separadas, testar a API compatível antes da interface ou publicar ambas atomicamente. Verificar ID, tema, CSV, subtotal, evidência, rotas antigas e console em ambiente de homologação. Manter CLIs, parser e métricas opcionais desligados. Se houver regressão, retirar a interface nova antes da API ou restaurar em conjunto a versão aprovada anterior. Em branch de reversão, reverter os commits dependentes em ordem inversa e repetir validações. Preservar evidências, revisões e aliases. Não restaurar banco por causa de rollback de interface.

## 15. Próximo checkpoint

Revisar com referência independente uma amostra dos vínculos do piloto e casos de controle com homônimos, conflitos e ausências. Separar confirmados, incorretos e inconclusivos. Registrar denominador, precisão entre decisões conclusivas, erros e taxa de revisão. Os metadados da rodada sem persistência não constituem um conjunto rotulado. Exigir autorização para nova leitura dos originais, validar OCR e isolamento com corpus permitido e medir capacidade antes de qualquer ampliação. Enquanto esses critérios estiverem pendentes, manter operação nacional, novas fontes, IA e publicação desativadas para este módulo.
