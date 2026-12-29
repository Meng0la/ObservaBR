# Roteiro de implementação

## 29/12/2026 — Entregas propostas, em ordem de prioridade

1. **P0 · Desempenho e acervo.** Validar o painel após recuperação, medir p95 e cancelamentos por rota sem parâmetros pessoais. Conferir índices e plano estimado com o papel de leitura antes de propor alterações ao banco. Comparar totais do mesmo recorte com o livro de despesas.
2. **P0 · Segurança.** Testar em ambiente isolado a recusa de leitura de objetos privados e de escrita pelo leitor. Conferir retenção e ausência de dados pessoais em logs e exportações.
3. **P1 · Fontes oficiais e metodologia.** Reconciliar uma amostra por ID e competência com a Câmara, aplicar critérios idênticos a todos e publicar denominadores, pendências e limites. Separar evidência documental de inferência, sem atribuir irregularidade por divergência.
4. **P1 · Experiência do cidadão.** Distinguir carregamento, cobertura parcial e recorte vazio. Testar por teclado e celular o caminho do total ao comprovante com data e origem.
5. **P2 · OCR e evidências.** Avaliar amostra autorizada em isolamento com hash, página, revisão humana e métricas de erro. Conferir licença, supressão e retenção antes de qualquer distribuição.

## 23/12/2026 — Próxima decisão operacional

A primeira versão está publicada. O [ensaio dos complementos](INTELLIGENCE_VALIDATION_2.md) cobre o cadastro atual, OCR e leituras institucionais. Revisar divergências por ID antes de atualizar o índice. Medir OCR em isolamento, adjudicar a amostra documental e confirmar licença e retenção antes de distribuir documentos ou ampliar monitoramento.

## Posição após a integração local de 22/12/2026

[Resultados e pendências das fases 0 a 9](INTELLIGENCE_TEST_REPORT.md). Antes de ampliar, revisar vínculos com evidência independente, estabelecer denominadores, homologar processamento isolado e conferir licenças e quotas por fonte. As ferramentas locais disponíveis não alteram o estado de aprovação das fases. A agenda geral, a conciliação e a publicação continuam com decisões operacionais separadas.


## Intelligence 2.0 · 22/12/2026

[Auditoria, critérios de aceite e backlog](INTELLIGENCE_ARCHITECTURE.md). Ordem de execução local 0 auditoria, 1 experiência e consistência, 2 piloto Scout, 3 acervo e linha do tempo, 4 contratos de fontes, 5 relações e manifestações, 6 revisão de divergências, 7 recuperação com evidências, 8 ferramentas privadas e educação, 9 expansão condicionada. O plano anterior a seguir é histórico. Consulte PROJECT_STATE.md antes de operar as agendas.
Backfill e sincronização implementados para revisão: anos 2026, 2025, 2023, 2024; períodos anteriores somente por expansão explícita. Cadastros temporais separados do perfil atual; cobertura por representante/fonte/categoria/período via API. Piloto local de 2026 medido antes/depois, sem expansão remota. Consulte BACKFILL_STRATEGY.md. Arquivos oficiais completos são preferência de bootstrap após homologação, sem promoção automática de valores divergentes.
Etapa atual autorizada: engenharia de dados e fechamento progressivo da Câmara. Conciliação em isolamento validada; lote geral, cobertura, backup e métricas em implementação. Produção aguarda aprovação operacional para conciliação e agendamento geral. Consulte DATA_ENGINEERING_VALIDATION.md.

## Frequência e Atividade — planejamento futuro
Reunir presenças e ausências oficialmente registradas, justificativas, licenças, missões institucionais, participação em comissões e descontos remuneratórios publicados. Ausência de registro não demonstra ausência de trabalho. Não atribuir horas trabalhadas sem documentação suficiente. Módulo não implementado nesta etapa.


1. Fundação. Validar contratos da Câmara, separar API pública do coletor e definir chaves de identidade, acesso e proveniência.
2. Primeiro corte vertical. Importar a lista de deputados, indexar despesas e proposições por autor e votações com registros nominais. Validar a busca, exportação e atualização idempotente.
3. Expansão federal. Homologar cada conjunto separadamente, começando pelo Senado. Associar resultados eleitorais, posse e exercício por eventos distintos.
4. Expansão territorial. Pilotar uma casa SAPL com identificadores próprios e documentar datas e abrangência antes de agregar indicadores.
5. Inteligência. Introduzir busca documental e ferramentas de cálculo restritas. Exigir referências por afirmação e testar abstinência com dados insuficientes.
6. Publicação. Verificar recuperação do banco, acessibilidade, limites de carga, dependências e governança de correções antes do lançamento público.

O README discrimina a entrega testada. A habilitação de um conector depende de amostra oficial, contrato de dados, política de acesso e teste de atualização.

## Sequência aprovada após auditoria
Fase 01 estabelece auditoria e governança. Fase 02 trata identidade visual e design system e foi autorizada nesta tarefa.
O escopo futuro inclui cadastro nacional, Scout, despesas, votações, proposições, emendas, patrimônio e financiamento eleitoral, contratos, licitações, obras, programas, histórico judicial e administrativo, investigações oficiais, condenações e absolvições, grafos, RAG, pesquisa global, transparência financeira do projeto e apoio/financiamento.
Cada módulo depende de fonte homologada, identidade institucional, evidência individual, testes e cobertura explícita. Informações judiciais exigem vínculo comprovado da identidade, contexto processual e atualização de decisões.

## Fase 02 — entrega de frontend
Direção híbrida editorial e documental implementada. Identidade tipográfica, tokens OKLCH, temas, composição pública, diretório e perfil, evidências, cartografia e demonstração de componentes. Consulte VISUAL_AUDIT.md e PROJECT_STATE.md para verificação e limitações. A evolução dos dados e as próximas fases exigem tarefa própria.

## Etapa autorizada de enriquecimento
Implementados registro de recursos, snapshots públicos, cache e fila complementar, relações com evidência, votação contextualizada e API Explorer reutilizável. Caso inicial validado no PLP 128/2025, destaque 8. A expansão do mesmo mecanismo às demais votações é progressiva. Novas instituições, XML e módulos sem conector homologado exigem contrato e política de publicação próprios.

Checkpoint de engenharia de dados: piloto geral validado somente localmente; workflow manual preparado. Publicação do schema/conciliação e cron geral continuam sujeitos à autorização operacional. Importação anual em homologação devido à divergência API/arquivo. Histórico de migrations reconciliado; POC local e restauração comprovadas. O mantenedor optou por manter apenas o procedimento de backup preparado; destino e cron externo adiados. PR #1 em rascunho. Ver DATA_ENGINEERING_VALIDATION.md.
