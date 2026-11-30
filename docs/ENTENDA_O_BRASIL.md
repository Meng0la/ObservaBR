# Entenda o Brasil

Módulo estático de educação cívica para pessoas sem conhecimento prévio. O conteúdo explica instituições e responsabilidades, sem avaliar governos, partidos, candidaturas ou pessoas.

## Rotas

- `#entenda`: entrada e índice editorial.
- `#entenda/poderes`: Executivo, Legislativo e Judiciário.
- `#entenda/federacao`: União, estados, municípios e Distrito Federal.
- `#entenda/cargos` e `#entenda/cargo/:id`: sete cargos eletivos.
- `#entenda/comparar`: comparação de dois cargos.
- `#entenda/leis`: fluxo simplificado de um projeto de lei federal ordinária.
- `#entenda/dicionario`: busca local de termos.
- `#entenda/cobrar`: questionário de situações cotidianas.

O módulo não consulta API, não grava respostas e não envia resultados. Dados, referências e perguntas ficam em `education-data.js`. A interface usa os tokens, fontes e componentes nativos existentes; `education.js` e `education.css` são carregados dinamicamente apenas na rota do módulo.

## Critérios editoriais

- Explicar a função institucional, nunca a qualidade de um ocupante.
- Diferenciar executar, legislar, fiscalizar e julgar.
- Tratar responsabilidades compartilhadas como compartilhadas.
- Apresentar exemplos como primeiro caminho, não como parecer jurídico.
- Vincular afirmações estruturais à Constituição, Câmara, Senado ou TSE.
- Não transformar ausência de informação em ausência de responsabilidade.

Referências principais: Constituição Federal; páginas da Câmara sobre processo legislativo; materiais do TSE sobre atribuições de cargos e glossário eleitoral; Glossário Legislativo do Senado.
