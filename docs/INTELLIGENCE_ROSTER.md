# Câmara federal · censo de IDs e lotes documentais

## Resultado de 22/12/2026

O comando local `node scripts/intelligence/roster.ts --dry-run` consultou o [diretório atual da Câmara](https://dadosabertos.camara.leg.br/api/v2/deputados?itens=100&pagina=1) em seis páginas entre 16h26min13s e 16h26min20s UTC. A leitura sem filtro de período encontrou **513 IDs distintos em 513 posições**, sem repetição ou registro pendente pelas regras do piloto. Foram 182.019 bytes de JSON recebidos, seis tentativas HTTP e 7,709 segundos. O plano contém 51 lotes de dez e um lote final de três.

O censo conferiu somente o cadastro. Nenhuma consulta por parlamentar, coleta de votos ou proposições, gravação no banco, envio ao R2, publicação ou contratação de provedor ocorreu nessa etapa. A amostra documental real segue restrita aos [dez IDs do piloto](INTELLIGENCE_PILOT.md). A correspondência com o número de cadeiras não comprova cobertura de mandatos, atividade, documentos, afastamentos ou suplências. A API pode mudar entre páginas e não garante uma transação única para toda a leitura.

A projeção desta execução teve SHA-256 `69e59b7c3d36f7e7ffb91240b5e6054d6c6c538dda45f94546ee1c0ef1efe623`. O hash inclui os horários de leitura, por isso não o reutilize em outro censo. Os hashes seguintes correspondem aos bytes das respostas de cada página. Nesta medição os dados ficaram em memória, sem cópia persistente do cadastro.

| Página | Bytes | SHA-256 |
| --- | ---: | --- |
| 1 | 35.281 | `5e297f82e6f10a416af49cfd4caa0c981329c6b218055b07d0744515ad4f19ee` |
| 2 | 35.603 | `d3e1764c5fdd90fba42cc5d1f82a2ad909f5aa6de356b26e226a133ad5f0dc61` |
| 3 | 35.433 | `e7a34473246befbe8976352f0a548dc07bc4c4c903bd8b148b8f7932677e7508` |
| 4 | 35.444 | `b47e4dd2b044b2c167c57486dd055c14d27f4d4762c0244597bf8f3d095d64a5` |
| 5 | 35.405 | `b7b5b9837b6383a5c76d7f6f998a4360a85f4c6d193d23d753896b9ae4c81268` |
| 6 | 4.853 | `5c288288066d475b04317afe0cfe41daa26fc50d4fe0f8c934b83f8f2cf49d73` |

## Protocolo e orçamento

O coletor reutiliza `collectionUrl` e `readCollectionPage` para o recurso fixo `politician`, sem cadastro histórico, URLs de entrada, autenticação ou redirecionamentos. A API informa continuação pelo vínculo next. A CLI confere a origem e a posição da próxima página e constrói a próxima URL no próprio coletor. O mecanismo anterior de alimentação de despesas por ano permanece separado.

O teto por execução é de sete páginas com até cem observações cada, nove tentativas HTTP, 230 segundos de orçamento de coleta, 15 segundos por tentativa HTTP, 160 KiB por página aceita e 1 MiB acumulado pelo transporte. A leitura é sequencial, com o espaçamento e a espera do coletor compartilhado. O modo com proxy HTTPS institucional requer validação de saída também pelo proxy. Nenhum recurso faturável é solicitado. Atingir o limite com páginas pendentes ou receber um envelope inválido interrompe a operação sem entregar plano parcial como completo.

O objeto `snapshot` contém `version`, URL, página, instante de leitura, tamanho, hash de origem e uma projeção de cada posição de `/dados`, em ordem original. A projeção conserva ID, nome parlamentar, UF, sigla e concordância da URI institucional com o ID. Omite foto, contatos e demais campos. Campos de contexto inválidos tornam-se nulos e o ID válido continua no plano. O cadastro atual nunca substitui a filiação de um evento histórico.

O objeto `plan` contém todos os IDs únicos em ordem numérica, agrupados em lotes de até dez. A referência 513 serve para calcular `difference`. Uma contagem diferente não provoca truncamento, preenchimento sintético ou substituição por nomes. Se houver repetição, todas as posições permanecem na projeção e o ID é encaminhado para conferência. Os casos em `needsReview` não disparam buscas individuais.

## Execução futura de um lote

Antes de qualquer ampliação, revisar a amostra anterior, a disponibilidade do índice, o custo operacional e a divergência de contagem. Exigir autorização operacional para a rodada. Manter a saída JSON UTF-8 do censo sob acesso restrito e conferir o SHA-256 da projeção por canal confiável. Não copiar a saída para logs públicos. O operador pode fornecer essa mesma saída pela entrada padrão do comando seguinte.

```text
node scripts/intelligence/roster.ts --dry-run --batch N --count TOTAL --sha256 HASH
```

Usar a posição do lote a partir de 1, `plan.uniqueIds` e `plan.rosterSha256` da mesma execução. A CLI lê até 512 KiB, valida a projeção e recalcula os lotes. Ignora o plano enviado e qualquer URL externa para consultas. A conferência de integridade detecta troca de entrada em relação ao hash revisado. Ela não autentica quem forneceu o arquivo. A CLI é local e não aceita execução de todos os lotes em sequência.

Por lote há até 20 pesquisas individuais, no máximo uma página de 25 vínculos de proposições e uma de 25 registros nominais por ID, exclusivamente no índice ObservaBR. Valem os limites de 24 tentativas, 4 MiB totais, 256 KiB por página e 120 segundos do provedor do piloto. O relatório separa pendências, falhas, respostas vazias, registros inspecionados e chaves documentais distintas. `completeQueries` indica conclusão das pesquisas previstas no lote. Não indica cobertura integral. Documentos comuns podem reaparecer em outros lotes. Não somar contagens distintas locais para obter um total nacional.

Não há lançamento automático do próximo lote, gravação de checkpoint operacional, controle distribuído de concorrência ou publicação. Repetir um lote consome novo orçamento de rede. Para retomar manualmente, conferir o mesmo hash e os relatórios dos lotes anteriores em armazenamento restrito. Não misturar posições de censos diferentes.

## Validação e reversão

Os primeiros sete testes sintéticos em `tests/intelligence-roster.test.ts` cobrem 512, 513 e 514 IDs, lote final, duplicidade, campos ausentes, troca de hash, origem inválida, interrupção de paginação, limite de requisições e rejeição de modos não autorizados. A suíte `node --test tests/intelligence-*.test.ts` passou nos 24 casos. Typecheck e build passaram, com aviso do Vite sobre pacotes acima de 500 kB. O teste de contrato real limitou-se às seis páginas do censo. O lote individual foi validado com transporte simulado. Nenhum teste autoriza coleta massiva.

Para reverter, suspender a invocação e remover os arquivos do módulo, CLI, teste e documento do censo. Não há migration, alteração de workflow, dependência adicional ou deploy. O piloto anterior permanece utilizável sem esse módulo.

## Conferência de 23/12/2026

`node scripts/intelligence/roster.ts --dry-run --compare-directory` consulta o censo e lê o índice público, sem acessar atividades individuais. No índice há teto separado de 24 páginas de 25, 90 segundos, 1 MiB total, uma requisição por segundo e interrupção se o total mudar ou um ID se repetir. Não há transação compartilhada entre os dois sistemas. Para a Câmara, o novo orçamento de 230 segundos permite respeitar também o intervalo Retry-After de 30 segundos observado em respostas HTTP 200. O ajuste é optativo e restrito ao censo. A cadência do Scout remoto não foi alterada.

O índice retornou 515 IDs em 21 páginas e 345.877 bytes. O censo da Câmara trouxe 513 IDs, 512 dos quais também apareceram no índice. O ID institucional 238160 apareceu apenas no censo. Os IDs 204571 e 74454 estavam marcados como current no índice e o ID 141470 não tinha modo identificado. Os três não apareceram no censo. Não inferir encerramento de mandato, suplência ou erro cadastral apenas desse cruzamento. Preservar todos os IDs e revisões e conferir as fontes por data antes de atualizar o cadastro publicado. O SHA-256 da projeção do censo usado na comparação foi 13950cca6186f5b1ac53b9c864849e89ef285d4f51b560554d27d488db7435c1. Dois testes adicionais verificam diferenças entre conjuntos, históricos e instabilidade da paginação.

### Ensaio isolado de leitura após persistência

O comando `node scripts/intelligence/verify-roster.ts --local-test` exige base nova, privada e vazia chamada observabr_roster_test, em 127.0.0.1 na porta 55793 com as migrations do projeto e PGPASSWORD local. O host e a base são fixos. O ensaio não aceita URL nem credencial por argumento. Mantém bruto e versão em armazenamento restrito. Usa parsePage e persist do Scout e injeta leituras HTTP pela aplicação Fastify para verificar igualdade de IDs, origem, hash, versão e datas em todas as páginas. Uma interrupção pode deixar páginas parciais nessa base, que não será reutilizada pelo comando. Não vinculá-la ao serviço publicado.

Resultado real em 23/12/2026. Doze migrations do projeto foram aplicadas em base local nova. Seis páginas oficiais forneceram 513 IDs. O Scout gravou as evidências e a API devolveu os mesmos 513 IDs em 21 páginas, sem repetição. Conferência SQL independente encontrou 513 IDs distintos e seis hashes de origem, incluindo 238160 entre os cadastros. SHA-256 da projeção com instantes do ensaio 01865a128182b6c92ba4d964e7d5830b9860b3c27a24ecd21222604950dcd275. O cenário foi reproduzido em Chrome com `node scripts/intelligence/roster-browser.mjs 238160`, conexão local somente leitura, sem substituir as respostas da API. O teste verificou primeira e última página, busca por ID, exportação CSV, largura móvel e console. Fotos externas foram bloqueadas. As capturas estão na pasta local ignorada .tools/roster. O ensaio de 513 é de cadastro, sem coleta individual generalizada.

## Revisão por campo em 23/12/2026

Nova conferência de leitura concluída às 08h31 de Brasília, antes de acrescentar as referências por diferença à saída. O índice retornou os mesmos 515 IDs em 21 páginas com 345.877 bytes, dos quais 512 estavam entre os 513 IDs do censo. Apenas na Câmara apareceu 238160. Apenas no índice apareceram 204571 e 74454 com modo current e 141470 com modo desconhecido. SHA-256 da projeção oficial com os instantes de leitura f9a953744f36f006d3c8d135aa3fb029f1509687a192208279d160bd27d82fae. As leituras são sequenciais e podem refletir instantes distintos.

A CLI com --dry-run --compare-directory acrescenta report.sameIds e report.review. A igualdade considera os conjuntos e independe da contagem de referência. Cada ID pendente reúne as observações official e indexed por página, URL, instante, hash dos bytes da página e caminho para o campo de ID. Uma lista vazia indica que não houve linha correspondente naquela leitura. Não existe campo de origem a inventar nesse caso. Os motivos continuam em onlyInCensus, onlyInIndex, historicalInCensus e needsReview. Mesmo com sameIds verdadeiro, campos incompletos e históricos podem precisar de revisão.

Conferir as datas de cada fonte e o registro institucional de exercício antes de decidir sobre atualização ou classificação como histórico. Não atualizar vínculos por nome nem excluir as linhas exclusivas do índice. O teste com totais iguais e IDs diferentes valida as novas referências sem usar dados pessoais. A comparação não autoriza escrita, agendamento ou publicação.
