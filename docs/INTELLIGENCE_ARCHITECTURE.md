# ObservaBR Intelligence 2.0

## Auditoria de 22/12/2026, antes da implementação

A main 0e72d5f contém o PR #50 e corresponde ao deploy live observado no Render. O checkout hotfix/ceap-financial tem alterações independentes e foi preservado. A branch de integração parte da main. A leitura do Supabase mostrou projeto saudável, 12 migrations e nenhuma ocorrência no Advisor de segurança. Há 12 arquivos locais, até 20261208140504. A contagem não atesta equivalência do schema nem ausência de vulnerabilidades. Sem alterações remotas.

| Superfície | Constatação no código ou serviço | Consequência |
|---|---|---|
| Vite e JS nativo | Seis grupos, busca determinística, cadastro histórico separado, painel CEAP, perfil anual, votação contextual, Explorer, mapa e grafo sob demanda | Reaproveitar rotas e tokens. A busca por nome não desambigua intenções de atividade. |
| Fastify | 13 rotas de API entre app.ts e enrichment.ts. /api/records com parâmetros, 25 itens, total, FTS, unaccent e similaridade. Pedidos e enriquecimento usam POST controlado | Somente GET para análise. Não interpretar o total de uma página como cobertura integral. |
| PostgreSQL | Schema observabr, migrations de papéis, RLS, segurança e ciclo. Banco isolado para testes. Versões, hashes e projeções já existem | Não duplicar tabelas ou expor originais. Sem necessidade demonstrada de pgvector ou Neo4j. |
| Worker e Scout | Fila, backfill, enriquecimento, reconciliação e snapshots. saveSnapshot interpreta JSON obrigatoriamente e publicResponse minimiza a projeção | Não fornecer binários ao caminho JSON. Separar extração e revisão antes de publicar. |
| Operação | Últimas execuções lidas em 22/12 UTC. Coleta #69 schedule success, Scout #73 e CEAP #22 schedule skipped, piloto de manifesto #1 manual failure | O YAML contém agendas condicionais apesar de notas antigas sobre operação manual. Sucesso da execução não comprova promoção ao índice. Não alterar flags. |
| R2 e recuperação | Piloto anterior sem escrita confirmada. Réplica e Parquet em branches locais, ensaio de restauração descrito em BACKUP_RECOVERY.md | Revalidar custos, privacidade, retenção, restauração e disponibilidade antes de ampliar. Sem leitura direta de objetos ou comprovação de backup remoto nesta rodada. |
| CI | CodeQL, Gitleaks fixado por digest, auditoria npm, integração SQL e sentinela de build | Usar controles existentes. Proteções efetivas de branch e integridade de artefatos remotos não verificadas. |
| Qualidade | Sem denominador nacional. TSE limitado ao piloto. Datas de evento, competência e verificação distintas. Há pendências CEAP e falha source_budget | Não misturar datas, partidos históricos, acusações ou somas não conciliadas. |

## Backlog de decisão

| Prioridade | Impacto e entrega | Dependência, risco e esforço | Aceite e custo |
|---|---|---|---|
| P0 | Cidadão encontra a fonte e escolhe uma pessoa com segurança | Índice atual, homônimos, médio | Nenhum nome vira ID automaticamente. Zero chamadas na abertura da home |
| P0 | Piloto documental | Dez IDs e critérios prévios, risco de identidade e licença, alto | Medir tentativas, limites, falhas e evidência. Sem contratação ou publicação |
| P1 | Acervo, eventos, relações, revisão | IDs, hashes e datas, alto | Cada resultado navegável até a origem. Página e recorte explícitos |
| P1 | Comparação e coleções | Privacidade local, médio | Mesmo período, sem ranking. Apagar estado e exportar voluntariamente |
| P2 | Provedores, documentos externos e IA | Contratos, avaliação jurídica, sandbox, segurança, custo alto | Não ativar sem homologação, limite e medição |
| P3 | Expansão territorial | Estabilidade e precisão comprovadas, alto | Revisão humana do piloto e capacidade medidas antes de aumentar cobertura |

A referência de rollback é 0e72d5f. Reverter commits em ordem inversa por revisão. Não apagar o histórico de evidências.
