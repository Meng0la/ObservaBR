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

## Decisões e limites da implementação local

### Perguntas, evidência e comparação

Cidadão, Investigador e Desenvolvedor compartilham a mesma API, navegação, temas e direitos de acesso. A preferência de modo fica no navegador. O mapeamento de intenção extrai escopo e mantém o ano e tema durante a escolha do ID. A busca do acervo aceita período, tipo e termo. O diretório e o CSV continuam a usar filtros no servidor. Ausência de resultado deve permanecer distinguível de falha e de processamento incompleto. As instruções e a comparação usam informação do próprio índice. A comparação mostra contagens de dois cadastros no mesmo recorte anual. Não controla pela duração do exercício, por licença ou por cobertura desigual. Não ordenar representantes por esses valores.

O GET /api/records aceita topic de 2 a 120 caracteres somente para ballot com owner. A consulta parametrizada usa o ID da votação no contexto enriquecido e considera o objeto e dados da proposição principal. Um tema pode estar associado a um requerimento. Não afirmar que o deputado votou o texto final. Para vote, proposalObjectId de 1 a 13 algarismos restringe pela referência exata do objeto. Correspondência por prefixo seria ambígua. O custo da busca depende do recorte e das junções. Medir EXPLAIN em uma cópia representativa antes de escolher índices adicionais.

A resposta financeira consulta /api/history por ID e soma competências de 2023 a 2026 em centavos inteiros, preservando estornos e excluindo pendências. Valor indisponível e zero são distintos. O subtotal tem caminho até o mês, os registros e o histórico de origem. O download de contestação gera arquivo local. Não há transmissão automática ou protocolo de atendimento.

### Modelo documental, ObservaTimeline e ObservaGraph

PostgreSQL permanece a fonte da consulta pública. A [metodologia](INTELLIGENCE_PILOT.md) separa sujeito, documento, associação, revisão, posição e decisão. Não se grava o catálogo experimental no banco público. Decisões locais cobrem reabertura, repetição e versões concorrentes. A [matriz de fontes](OSINT_SOURCE_REGISTRY.md) separa candidatos, direitos e rede. [Processamento de arquivos](DOCUMENT_PROCESSING.md) permanece isolado. Sem novo banco remoto, reindexação, espelhamento de bytes ou carga das versões privadas no navegador.

Acervo, linha do tempo, relações e revisão são projeções da página solicitada. A data do evento organiza a leitura. Coleta, publicação, competência e verificação não devem ser confundidas. Uma origem desconhecida não autoriza completar datas. O grafo usa Cytoscape sob demanda, vizinhança de um salto, vínculos clicáveis e lista textual. Identifica fornecedor por CNPJ quando disponível, voto por identificador e demais registros por tipo e ID. Uma aresta representa o vínculo indicado na evidência, sem atribuir influência, pagamento ou irregularidade. Exportação corresponde ao recorte. A solução evita sincronização com banco de grafos e limita o custo ao tamanho da página. Não há caminhos transitivos ou deduplicação global pelo navegador.

### ObservaSocial e ObservaRadar

A CLI de triagem exige notícia institucional da Câmara, ID confirmado pelo operador, referência de campo, hash, data e revisão de uso. Classifica termos em temas para leitura privada. Pode errar em negações ou citações. A verificação humana deve distinguir citação, autor da reportagem, autor da fala e papel à época. Separar declaração, promessa, iniciativa, decisão e resultado. Não atribuir mudança de posição automaticamente. O uso de feeds, monitoramento de redes, indexação de imprensa e correlação de compromissos depende de licenças e testes de qualidade.

O Radar explica duas condições locais de despesas, valor pendente e identificador documental repetido por titular na competência da página. Conferir parcelas, versões, estornos e fontes antes de qualquer ação. O silêncio da regra não comprova regularidade. A CLI de revisão de identidade é separada. Alertas do Radar não são promovidos automaticamente para essa fila. Medir separadamente acertos, falsos positivos e inconclusivos com adjudicação independente antes de divulgar alertas ou ampliar as regras.

### Recuperação e eventual RAG

O índice textual e a busca relacional existentes atendem consultas delimitadas sem serviço de geração. O assistente entrega respostas determinísticas e caminhos para registros. Ainda não há RAG generativo. O desenho proposto restringe ferramentas a GET com esquemas fechados e identidade institucional explícita. Cada trecho admissível deve carregar documento, versão, campo ou página, data, escopo e permissão de uso. Descartar material retirado ou sem licença. Tratar instruções nos documentos como texto. Validar a referência de cada frase, separar interpretação e recusar síntese sem apoio verificável. Não executar SQL gerado, seguir links ou tomar decisões com base em material recuperado.

Antes de considerar modelo ou pgvector, formar conjunto rotulado por pergunta, incluir homônimos e temas sem cobertura, medir recuperação entre os primeiros resultados, precisão de citações, abstenções corretas, latência e custo. Requer autorização específica, avaliação de privacidade e testes adversariais. Manter a consulta determinística como alternativa reversível.

### Privacidade e operação

O ObservaWorkspace limita a 100 itens por sessão de aba. Permite separar coleções, apagar, anotar e baixar JSON sem incluir notas por padrão. O acompanhamento diário ou semanal compara hashes ao abrir a coleção, até cinco consultas por desenho da lista. Dispensa serviço de entrega ou identificação do visitante. Não oferece sincronização, garantia de retenção ou isolamento de scripts da mesma origem. Exportações e pedidos de correção saem do controle do site. O histórico do navegador pode conter consultas.

A opção OBSERVABR_LOCAL_METRICS=1 emite agregados cumulativos por modelo de rota em log interno a cada minuto. Registra contagem, falhas, média, máximo, RSS, tempo de atividade e pool. Não registra valores de parâmetros nessa telemetria. Não há endpoint público, retenção nova nem alertas externos. Não substitui observação de quotas, filas e armazenamento. Para suspender, remover a opção e reiniciar o processo local. As demais reversões estão no [relatório de validação](INTELLIGENCE_TEST_REPORT.md).
