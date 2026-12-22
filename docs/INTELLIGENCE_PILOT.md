# Piloto documental do índice da Câmara

## Protocolo v1 definido antes da seleção

Objetivo. Medir descoberta, rastreabilidade e divergências em vínculos de proposições e registros nominais do índice ObservaBR. O teste cobre metadados e associações existentes. Não mede a disponibilidade dos originais nem a integridade dos bytes na Câmara.

1. Consultar a primeira página de 25 registros do diretório público ordenado por nome crescente. Exigir identificador positivo da Câmara, nome parlamentar, partido e UF disponíveis no cadastro. Excluir cadastro histórico e identificadores repetidos.
2. Escolher sucessivamente o registro que introduza mais dimensões ainda ausentes na seleção, atribuindo um ponto por UF nova e um por partido novo. Desempatar pelo menor identificador numérico. Parar em dez, com pelo menos duas UFs e dois partidos. Caso contrário, interromper. A amostra é intencional, com viés alfabético, sem representatividade estatística. A seleção independe de temas, acusações, posicionamento ou volume de documentos.
3. Para cada selecionado consultar uma página das proposições e uma dos registros nominais por ID, mais recentes primeiro. Não substituir participantes sem registros. A unidade de descoberta é um registro de associação do índice. Contar separadamente documentos distintos, associações e revisões. Não tratar coautorias ou votos de pessoas diferentes como duplicatas.
4. Usar apenas GET em `https://observabr.onrender.com/api/records`, sem segredos. Até 21 consultas distintas, 24 tentativas HTTP, 500 registros documentais, 256 KiB por resposta e 4 MiB cumulativos, 120 segundos por execução, 20 segundos por tentativa, intervalo mínimo de 1 segundo e concorrência 1. Teto de despesa adicional autorizada R$ 0. Sem provedor faturável, agendamento, persistência de conteúdo ou publicação.
5. A precisão e os falsos positivos exigem revisão com referência independente. Sem revisão, registrar como não aferidos. Acessibilidade significa leitura da projeção pública. Nunca interpretar página vazia ou indisponível como ausência de atividade. A expansão exige nova decisão após revisão.

## Medição real de 22/12/2026

A leitura do diretório em 15h13min01s UTC produziu o SHA-256 `7d889e5cb316c128dfa8865723c1b81b83ab23bbd70d08484ed277ec9dfc6dd8`. A execução local em Node 24 usou o proxy HTTPS do ambiente e TLS com autoridades do sistema. O índice é dinâmico. Repetir a consulta não garante a mesma lista. As dimensões abaixo refletem o cadastro exibido na leitura, sem inferência sobre o partido em cada votação.

| ID Câmara | UF | Partido no índice | Proposições lidas / total no índice | Registros nominais lidos / total no índice |
| --- | --- | --- | --- | --- |
| 73579 | DF | PL | 25 / 87 | 13 / 13 |
| 74057 | BA | PCdoB | 25 / 116 | 13 / 13 |
| 74646 | MG | PSDB | 5 / 5 | 4 / 4 |
| 121948 | GO | PP | 12 / 12 | 13 / 13 |
| 160545 | SP | UNIÃO | 4 / 4 | 12 / 12 |
| 160559 | RS | MDB | 25 / 83 | 13 / 13 |
| 204495 | PA | PT | 25 / 71 | 13 / 13 |
| 220538 | RR | REPUBLICANOS | 25 / 78 | 13 / 13 |
| 160527 | PB | PP | 6 / 6 | 11 / 11 |
| 178835 | RS | PDT | 11 / 11 | 9 / 9 |

Os dez IDs abrangem nove UFs e nove partidos. As 21 consultas funcionaram na primeira tentativa. Houve 236.302 bytes de corpos JSON lidos e 20,673 segundos de execução, dos quais 51 ms no processamento das páginas de vínculos. O teto de execução inclui rede e espera. O índice apresentou 163 associações com proposições e 114 registros nominais nas páginas lidas, totalizando 277 vínculos a 160 identificadores distintos de proposição ou votação. Os totais das páginas representam o índice no momento de cada leitura e não a produção parlamentar completa.

Todas as 277 projeções lidas apresentaram o ID esperado e passaram pelas regras de metadados. Nenhuma duplicata exata, quarentena ou revisão automática pendente neste recorte. Não houve verificação independente da identidade, da autoria nem do inteiro teor. Precisão e falsos positivos permanecem não aferidos. Os hashes de origem vieram do índice. O piloto calculou hashes dos corpos do índice, sem buscar originais na Câmara. As 277 associações projetadas ocupariam 295.865 bytes em JSON com os metadados do catálogo, sem contabilizar índices ou páginas SQLite. Persistência do piloto medido, publicações e acessos a documentos originais foram zero. Custo incremental de provedor R$ 0 no total, por parlamentar e por identificador documental. Custos de equipe e infraestrutura existente não foram mensurados.

## Entrada, classificação e limites

A partir da raiz, `node scripts/intelligence/pilot.ts --dry-run` executa o protocolo. Sem esse argumento a CLI falha antes de acessar a rede. Cada consulta recebe um modelo fixo versionado para diretório, proposição por autor ou registro nominal. O único destino de rede é a API de leitura existente. Nenhuma URL dos resultados é seguida. Sem proxy, a conexão usa o IPv4 público verificado. Um proxy HTTPS configurado pelo operador via `OBSERVABR_HTTPS_PROXY` resolve novamente o destino e deve aplicar sua própria política de saída. O cliente exige TLS, recusa redirecionamentos, resposta comprimida, espelho e conteúdo fora do contrato. O limite de bytes considera os corpos JSON e descarta o bloco excedente antes da análise.

O provedor serializa pesquisas por instância, guarda o cache só em memória e tenta novamente uma vez em falhas transitórias, com espera de dois segundos. Três falhas consecutivas interrompem novas tentativas. HTTP 429, Retry-After e falhas de contrato encerram o acesso nesta execução. Uma consulta incompleta ou a ausência de vínculos válidos resulta em código de saída de erro. Não há coordenação entre múltiplos processos de coleta. Operar apenas um piloto por vez. A interface `SearchProvider` permite outras implementações após homologação de licença, custo e segurança. Nenhum mecanismo externo foi contratado.

Uma identidade confirmada significa correspondência por ID institucional no contexto da projeção. Nome e UF com cargo e período compatíveis geram no máximo identidade provável. Homônimo sem ID ou divergência de nome, cargo, UF ou partido no mesmo período exige revisão. Diferença partidária entre períodos não substitui o cadastro. ID conflitante é descartado e a associação entra em quarentena. O sinalizador de contexto sensível obriga revisão. O piloto só processa proposições e registros nominais, sem módulo judicial. A relação de autoria representa o filtro institucional da página de origem. Um registro nominal conserva o voto declarado e não vincula automaticamente o parlamentar à proposição principal.

A chave de documento agrupa proposições ou votações. A chave de associação mantém o vínculo individual e a de revisão acrescenta origem, campo e hash. Projeções incompatíveis na mesma revisão levam a quarentena e revisão. Outra versão do mesmo vínculo não apaga a anterior. A quarentena retém apenas hash da página, posição e motivo. A leitura de página não fornece o original institucional. A qualidade de cada evidência deve ser conferida no recorte, sem assumir completude.

## Administração local privada

Esta opção foi acrescentada depois da medição. Para uma futura rodada autorizada, `node scripts/intelligence/pilot.ts --dry-run --save-review` grava exclusivamente o relatório e as projeções minimizadas no arquivo local ignorado `.tools/intelligence/reviews.sqlite`. A opção é explícita, sem endpoint HTTP, publicação ou escrita no banco da aplicação. O modo padrão não persiste o catálogo. A gravação após o processamento não gera checkpoint de coleta no meio de uma rodada. Se interrompida antes da gravação, a simulação terá de ser refeita respeitando limites e autorização.

A CLI de revisão não inicia consultas de rede. Execute `node scripts/intelligence/admin.ts` com uma das operações seguintes. Substitua os campos entre sinais de menor e maior pelos valores correspondentes.

| Operação | Resultado |
| --- | --- |
| `list` | Últimas 50 execuções locais salvas |
| `status <run>` | Consumo, cobertura, tempo, custo, medições originais e indicadores após revisão |
| `queue <run>` | Casos pendentes com sequência atual e evidência |
| `candidates <run>` | Projeções para amostragem independente, inclusive as que não dispararam revisão |
| `quarantine <run>` | Motivos e posições para conferência controlada |
| `history <run>` | Decisões anteriores e identificador local pseudonimizado |
| `decide <run> <revision> <sequence> <result> <reason> <reference> <request>` | Anexa uma decisão local sem publicar ou substituir a evidência |

Conferir primeiro a fonte e a identidade, com evidência independente. Informar em `reference` o SHA-256 de uma referência de revisão mantida sob acesso restrito. A CLI valida o formato, sem buscar o documento nem comprovar a independência do revisor. Usar um UUID novo em `request` para cada nova decisão. Repetir o mesmo pedido devolve a decisão anterior. Reutilizar o UUID para outro conteúdo ou informar sequência desatualizada bloqueia a gravação. Decisões aceitas são `confirmed` com `official_id`, `incorrect` com `different_person` ou `unresolved` com `source_conflict` ou `insufficient_evidence`. A última reabre o caso. Uma retificação exige nova decisão. As métricas de precisão usam apenas as correspondências inicialmente confirmadas com decisão conclusiva vigente. Uma amostra dirigida a conflitos tem viés e não permite generalizar o resultado.

A biblioteca SQLite do Node 24 oferece transações e restrições de unicidade locais sem serviço novo. O arquivo recebe permissões restritas em POSIX. Em Windows, a privacidade depende da ACL herdada do diretório e requer conta individual e ambiente restrito. O identificador de operador deriva do UID ou do perfil local e não constitui autenticação forte. A aplicação só anexa decisões. Um administrador do sistema ainda pode modificar o arquivo. Não há criptografia própria, trilha externa imutável, retenção automática, autorização remota ou suporte para trabalho multiusuário. Manter o arquivo fora de pastas compartilhadas e de artefatos públicos. Não habilitar a opção antes de verificar essas condições.

## Validação e reversão

`node --test tests/intelligence-pilot.test.ts tests/intelligence-review.test.ts` passou em 11 casos sem rede, com transporte simulado e base temporária. Typecheck aprovado. O teste inicial de persistência detectou falha de acesso a `os.userInfo` no ambiente Windows. O identificador local passou a usar o perfil nesse sistema e a reabertura foi validada. Os testes incluem orçamento, bloqueio, reprocessamento, coautoria, homônimos, mudança partidária, entradas inválidas, fila, decisões repetidas e concorrência por versão. A administração persistente foi testada com dados de teste, sem registrar novamente o piloto real.

Para suspender, não executar as CLIs. Para reverter, retirar os módulos e testes locais correspondentes preservando sob acesso restrito as revisões já autorizadas. Sem migration PostgreSQL ou deploy. Antes de ampliar, revisar amostra independente com os originais, medir falhas e cobertura temporal e definir retenção, controle de acesso e coordenação global de orçamento.
