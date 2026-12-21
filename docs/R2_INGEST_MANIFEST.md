# Manifestos privados da coleta direta de despesas

## Estado em 21/12/2026

Implementação local, desligada por padrão. O comando existente scripts/storage/collect-expenses-r2-only.ts só fornece a função de escrita de manifesto quando OBSERVABR_R2_MANIFEST_ENABLED tem o valor literal true. O workflow operacional collection.yml não foi alterado e não injeta a variável. A única mudança em Actions é a inclusão dos novos testes no workflow de verificação de PR storage-direct-ingest.yml. Nenhum disparo, alteração de agendamento ou autorização de uso em produção decorre desta branch.

## Problema e desenho

A rodada 66 informou 697 linhas e avanço acumulado até 204 páginas, mas o resumo não identificava os objetos necessários para um ensaio independente. O piloto registra no bucket privado um único manifesto por revisão com progresso. Publicar nomes de objetos ou respostas da Câmara em logs ou artefatos de CI ampliaria a exposição dos dados. Alterar o formato estrito do checkpoint dificultaria o retorno ao leitor anterior.

A chave privada é `control/expense-ingest-v1/<revision>.json`. O UUID da revisão gravada no checkpoint v1 identifica o manifesto candidato confirmado. O checkpoint mantém as mesmas propriedades. O campo previousRevision aponta para a revisão anterior, que pode anteceder o recurso ou corresponder a uma rodada com a opção desligada. Uma lacuna não comprova perda nem permite reconstruir páginas ausentes. Não há recuperação retroativa da rodada 66.

### Conteúdo

- Versão, tipo, revisão, revisão anterior, ID e tentativa da execução e commit quando disponíveis. Esses três últimos dados ficam nulos fora do contexto correspondente. As posições inicial e final contêm ano, índice de representante, página e páginas acumuladas. O estado distingue fim normal, limite de tempo, requisições ou armazenamento, adiamento da fonte e interrupção.
- Por página, o manifesto privado contém representante, ano, número, indicador de próxima página, competências presentes, nome do objeto, tamanho, SHA-256 dos bytes minimizados e SHA-256 dos bytes originais indicado pelo coletor. processedAt registra o fim do processamento local e readBackAt a confirmação da releitura. Nenhum desses horários substitui data do documento, competência ou datas oficiais de coleta e verificação do índice.
- sourceRows conta linhas recebidas antes da deduplicação e projectedRows conta linhas da página minimizada. Nenhum contador mede registros únicos globais ou novas publicações. Páginas vazias confirmadas também integram a sequência. Não há valores monetários, dados de fornecedor, lista do cadastro, documentos ou IDs individuais de despesas no manifesto.
- A página v1 continua com os mesmos bytes. sourceRows é metadado interno do retorno do coletor. No resumo de execução bem-sucedida com manifesto, rows preserva o significado anterior. Os campos novos são sourceRows, manifestSha256 e manifestBytes. O digest não é o nome do objeto, que depende do UUID privado. Nenhuma chave de objeto vai ao resumo.

## Ordem de escrita e falhas

1. Ler checkpoint e ETag, ou iniciar sem checkpoint. Não reiniciar em caso de checkpoint inválido.
2. Conferir o escopo e digest da página e usar o gravador já existente, com destino homologado, criação condicional e comparação byte a byte na releitura. Só então registrar a entrada e avançar a posição em memória.
3. Havendo progresso, construir o manifesto do prefixo confirmado. Usar a mesma escrita condicional e releitura para ele. Sem progresso, não escrever manifesto nem checkpoint.
4. Somente após confirmação do manifesto, atualizar o checkpoint com a revisão correspondente e condição sobre o ETag anterior. A presença isolada de um objeto não autoriza publicação.
5. Se falhar a escrita do manifesto, a revisão anterior continua sendo a referência. Se houver conflito ou perda da confirmação do checkpoint, reler o estado persistido na próxima execução. Se a escrita foi aceita, a retomada segue da posição salva. Caso contrário, as páginas podem ser relidas. Preservar candidatos sem referência. Não apagar, renomear nem substituir objetos para resolver conflitos.
6. Falha permanente após progresso mantém o tratamento anterior de salvar o prefixo e reportar erro. O manifesto desse prefixo usa interrupted. A execução com erro não produz resumo de sucesso. Não supor que há digest independente disponível para essa rodada. A referência do checkpoint continua privada.

## Orçamento e segurança

Limite de oito páginas por rodada, com até 100 linhas da fonte por página. Manifesto limitado a 8 KiB. Na opção ativa, reservar 8 KiB antes de aceitar cada página e contabilizar uma única vez o tamanho real do manifesto na soma de bytes confirmados do checkpoint. O teto permanece 256 MiB e 32.768 páginas. A soma não é inventário nem fatura do bucket. Releituras, concorrência, repetição de conteúdo e candidatos sem referência podem divergir do uso físico. Nenhum teto de requisições à Câmara foi ampliado.

Uma rodada com progresso acrescenta normalmente um HEAD, um PUT condicional e um GET privados. O limite de tempo reservado para a etapa final passa de 60 para 120 segundos dentro dos 240 segundos existentes. Isso pode reduzir o número de páginas lidas em uma rodada. O custo e a duração reais precisam ser medidos antes de ativar. Não foi contratado serviço.

## Revisão, piloto e reversão

Testar com Node 24 e dependências do lockfile.

```text
node --test tests/storage-direct-ingest.test.ts tests/storage-r2-only.test.ts tests/storage-ingest-manifest.test.ts
```

A fixture tests/fixtures/manifest-ports.mjs só é carregada no subprocesso do teste de CLI. Os testes substituem transportes externos e exercitam o coletor, a geração do manifesto, o comportamento padrão e as falhas. Não validam ACLs, latência nem credenciais reais.

Para eventual piloto remoto, revisar antes a capacidade gratuita, credenciais restritas, acesso privado e autorização operacional. Após uma rodada isolada aprovada, verificar revisão, hash independente e bytes do manifesto, depois a página indicada e as projeções mensais correspondentes. O manifesto de ingestão não é o audit.json do piloto Parquet. Este último requer também os hashes das projeções mensais e revisão independente. Não fabricar metadados, converter pendências em valores publicados nem considerar o novo objeto uma promoção para a API.

Não há migration ou deploy web necessário. A sequência futura é revisão, teste isolado autorizado e avaliação dos resultados antes de propor ativação operacional. Para reverter, retirar a opção do ambiente do processo e voltar ao código anterior, preservando os objetos e o checkpoint. O leitor v1 continua aceitando o checkpoint e mantém o total de bytes já contabilizado. Não alterar cron ou reprocessar histórico por conta desta reversão.
