# Design system implementado na Fase 02
A demonstração local está na rota #sistema. Os tokens em apps/web/src/tokens.css são a fonte central de cor, tipografia, espaçamento, motion e superfícies. style.css aplica esses contratos. fonts.css carrega três arquivos WOFF2 locais com font-display swap.

## Tokens
Primitivos slate, blue, clay e red são declarados em OKLCH. Os temas mapeiam bg, panel, well, ink, muted, line, accent, active, accent-bg, brand, on-action, focus, selection, info, warning e error. Cartografia usa map-empty, map-low, map-mid, map-high e map-selected. A escala representa a contagem de deputados indexados, sem julgamento político.
A tipografia usa sans Manrope, serif Newsreader e mono IBM Plex Mono. Caption e label preservam leitura dos metadados. Números usam font-variant-numeric tabular-nums. Espaçamento usa s1 a s9, gutter e measure. Elevação é mínima. Transições fast e enter usam durações curtas.

## Componentes e conteúdo
Masthead com olho SVG e assinatura tipográfica, navegação horizontal, pesquisa com autocomplete, filtros contextuais e tabelas compartilham a mesma base. O elemento reutilizável observa-eye usa --ink e --brand, contorno fixo e acompanhamento discreto da íris e pupila; touch e movimento reduzido mantêm a marca estática. Seu contrato está em DESIGN.md. Diretório apresenta fotografias institucionais, partido e UF em linhas compactas. Partido e ordenação são filtros implementados no servidor, com paginação de 25 registros e exportação por página.
O perfil preserva visão geral, despesas, proposições, votos e vínculo institucional. A aba Fontes abre a evidência do cadastro. O painel documental é um dialog nativo com título acessível, foco contido, Escape e retorno ao acionador. Coleta, verificação, publicação indisponível, período e hash aparecem conforme o registro. Conteúdo externo permanece texto.
Estados vazios descrevem ausência local e cobertura. A página Fontes apresenta dados operacionais e datas observadas, que podem conter lacunas. O financeiro apresenta aviso de conciliação pendente.

## Cartografia e gráficos
MapLibre mantém setWorkerUrl com worker emitido pelo Vite. Malha IBGE local, tooltip com contagem e UF, controles de zoom e seleção equivalente por lista. Mapa e gráficos adotam os tokens do tema. ECharts carrega no histórico de despesas e Cytoscape no vínculo institucional.
As bibliotecas usam imports dinâmicos. Nenhuma substituição de dependência foi feita para ocultar avisos de tamanho.

## Interação e acessibilidade
CSS transitions indicam hover e foco. Web Animations API anima navegação e entrada sequencial em grupos, com 160–180 ms e pequenos atrasos. Documentos possuem feedback discreto. prefers-reduced-motion desativa os movimentos.
Foco visível, skip link, navegação contextual, labels e tabelas com cabeçalhos semânticos integram os componentes. Containers de tabela podem rolar horizontalmente e receber foco. A página completa deve caber no viewport.
A validação e seus limites constam em VISUAL_AUDIT.md.
## Votação documental e API Explorer
A votação usa navegação contextual, placar proclamado com denominador explícito, categorias nominais separadas e tabelas de autoria, orientações e tramitação. O Explorer tem abas acessíveis e árvore JSON com limites, controles de cópia/exportação e apresentação explícita de supressões. Os novos componentes usam os tokens existentes e carregamento sob demanda. Os rótulos descrevem a condição documental da fonte, sem classificação de posicionamentos políticos.

## Conexões no perfil · 23/12/2026

A rota #politician/{id}/grafo usa um diagrama em HTML e CSS carregado sob demanda. A identidade parlamentar se liga a três perguntas com ícones, texto e contagens. O assunto ativo combina contraste invertido, seta e aria-pressed. Os botões seguem a ordem de leitura do documento. As linhas do desenho são decorativas. O grafo de vínculo institucional da outra aba continua independente.

Nomes completos, datas, valores, votos e resumos usam texto selecionável. A área inteira de cada resumo abre os detalhes pelo teclado ou toque. Em telas pequenas, o foco acompanha o assunto selecionado e o botão Voltar aos assuntos permite recuperar o controle ativo. A troca de tema preserva a seleção e os detalhes abertos. Filtros e exportações mantêm os parâmetros do recorte.

São feitas três consultas independentes a /api/records com owner, kind e filtros. A consulta nominal inclui includeVoting=1. Uma falha isolada oferece nova tentativa e não vira contagem zero. Os números indicam registros de cada consulta, sem inferência de exercício ou completude. A lista apresenta até cinco registros por vez, com expansão até o fim da página de 25. Apenas itens com titular, fonte, período de coleta e verificação, campo, versão e hash válidos para a apresentação são exibidos. A exportação inclui o conjunto com referência da página selecionada. O parâmetro page em links antigos sem kind abre por padrão a página correspondente de despesas. O Acervo conserva a lista mista.

Verificar depois do build com Chrome e `node --test apps/web/tests/connections.test.mjs apps/web/tests/intelligence.test.mjs`. A verificação automatizada inclui contraste de texto em superfícies sólidas, larguras de 320 a 1920 px, foco, conteúdo longo, estado vazio, erro e recuperação, filtros, exportação e acesso à evidência. Não substitui ensaio de uso com o público.

## Despesas do acervo complementar · 23/12/2026

Quando houver adições, os indicadores informam quantas despesas do acervo complementar já estão incluídas. O link “Ver essas despesas” abre o filtro archive=1, com navegação para todas as despesas. A lista sinaliza a falta de fornecedor no recorte. A fonte diferencia dia da coleta, entrada no acervo e verificação do arquivo. O link para a Câmara consulta a página oficial. Quando o lote configurado falha, resumo, lista geral e painel avisam sobre a cobertura reduzida. Teste local em Chrome a 390 e 1440 px com dados sintéticos.
