# Processamento documental privado

## Escopo e fronteira

O Scout existente interpreta JSON de recursos homologados. Um arquivo de terceiros requer outra fronteira de confiança. O extrator local em scripts/documents não participa do Scout, das rotas públicas, da imagem da API ou do piloto de metadados. A rede fica fora do parser. A saída é uma ajuda para revisão humana. O processo não publica, não confirma identidade e não cria uma relação por conta própria.

| Decisão | Benefício | Limite e custo |
|---|---|---|
| Biblioteca padrão para HTML, XML, JSON, CSV e texto em UTF-8 | Menos dependências. HTML descarta marcação ativa conhecida e XML rejeita DTD e entidades declaradas | Sem renderização JS, sem recuperação completa de marcação quebrada. O texto continua não confiável |
| pypdf 7.4.2 com hash de distribuição | Extração textual por página e testes sintéticos reproduzíveis | PDF pode consumir memória antes da validação de saída. Não executar entradas externas no host |
| Poppler e Tesseract em português, apenas quando há indício de imagem e pouco texto | Evita OCR indiscriminado | Heurística falível, tempo e memória por página, precisão não aferida. Sem inferência de identidade por OCR |
| Processo isolado sob demanda | Sem serviço permanente, upload público ou credenciais | Requer runtime Linux validado. Imagem e pacotes do SO ainda precisam de fixação por versão, inventário e varredura |

Tika adicionaria uma JVM e mais parsers. Beautiful Soup pode ser reavaliado se HTML irregular causar perda mensurável. PyMuPDF exigiria revisar licença e distribuição antes da escolha. spaCy não resolve sozinho a atribuição de um nome. Não foram realizados benchmarks dessas alternativas. Avaliar custo, segurança, recuperação de texto rotulado e necessidade antes de substituir o caminho atual.

## Contrato document-v1

O chamador deve primeiro verificar permissão, origem, assinatura de formato e cota. A lista de tipos é application/pdf, text/html, application/xml, application/json, text/csv e text/plain. O parser rejeita entradas vazias ou maiores que 2 MiB. Limita PDF a 25 páginas sem senha, texto a 200 mil caracteres, termo a 3–120 caracteres e ocorrências a 50. Calcula SHA-256 sobre a entrada original. Busca literal sem distinção de caixa após compactar espaços, com até 80 caracteres de cada lado. A página inicia em 1 para PDF, é nula para texto. Não há comparação aproximada nem coordenadas de imagem.

Um resultado com status review exige verificação de autoria, conteúdo, papel, período e licença. publish permanece falso. Qualquer erro, timeout, saída incompleta, ausência de JSON válido ou divergência de hash deve ser tratado como quarentena pelo consumidor. Não interpretar falha como ausência de menção. O chamador precisa vincular hash, URL, versão, data de coleta, MIME, permissão, campo e referência privada ao original. Não gravar trechos em logs, distribuir texto bruto ou usar o termo para procurar dados pessoais. A execução isolada não substitui o controle de acesso e a política de descarte.

## Reprodução e homologação

Teste local com Python 3.12 e distribuição verificada de pypdf 7.4.2, somente com dados sintéticos de tests/document_extraction.py.

```sh
python -B tests/document_extraction.py
```

Ensaio proposto para ambiente Linux controlado com Docker e GNU timeout. Iniciar com um PDF sintético. O build precisa de acesso aos repositórios de dependências. O processamento recebe bytes em stdin e usa usuário sem privilégio, rede desativada, raiz somente leitura, capacidades removidas, tmpfs de 16 MiB, CPU limitada, 448 MiB de memória, 16 processos e 40 segundos de prazo externo.

```sh
docker build -t observabr-parser:local scripts/documents
sh scripts/documents/isolated.sh application/pdf 'Nome institucional' < exemplo-sintetico.pdf
```

Os quatro testes locais cobriram texto, PDF digital gerado com camada textual, recusas e roteamento simulado ao OCR. Nesta máquina não havia runtime de contêiner e Tesseract operacional. Antes de admitir arquivos externos, conferir isolamento efetivo, encerramento dos filhos em falha, limites sob expansão, revisão de licenças, OCR real de páginas rotuladas, erros por página e destino da quarentena. Não há aprovação para documentos externos ou implantação. Para reverter, suspender o invólucro e remover sua referência na revisão de código. A aplicação principal independe da imagem.

## Complemento local posterior ao PR 51 · OCR em português

A alternativa scan-por-v1 renderiza cada página com PDF.js e executa Tesseract em WebAssembly com dados por instalados localmente. A distribuição, o motor, o canvas e o idioma têm versões e integridade no lockfile de scripts/documents/ocr. Nenhuma dependência foi adicionada ao servidor web. A entrada é um PDF em stdin e um termo literal. A saída privada contém hash original, página, contagem de caracteres, confiança do motor e trechos para revisão. Confiança não mede identidade ou veracidade. Sem publicação ou busca de arquivo por URL.

```sh
npm ci --ignore-scripts --prefix scripts/documents/ocr
node --test tests/ocr.test.mjs
docker build -t observabr-ocr:local scripts/documents/ocr
OBSERVABR_OCR_CONTAINER=1 node --test tests/ocr.test.mjs
```

O teste sintético renderizou um PDF sem camada textual e reconheceu Documento Oficial e Educação Pública com o motor real. Rejeições por corrupção e excesso de tamanho foram verificadas. A auditoria npm do pacote isolado retornou zero vulnerabilidades conhecidas. O caminho Python anterior é independente. Não se testou o contêiner neste Windows sem Docker ou WSL. Os dois últimos comandos requerem homologação em Linux com dados sintéticos antes de originais externos. O processo Node sozinho não limita memória nativa e o prazo interno depende do event loop. Exigir limite externo e tratar saída ausente, ambígua ou inválida como quarentena.

Limites operacionais de 2 MiB, 5 páginas, 12 milhões de pixels por imagem no decodificador, 2100 px no maior eixo de saída, 200 mil caracteres e 50 correspondências. Uma imagem ignorada, documento vazio ou resultado sem trecho não prova ausência de ocorrência. Conferir o original e revisar licença antes do uso. Sem cadastro automático, serviço pago ou migration. Reverter retirando o comando e sua imagem.

## Pré-verificação do OCR em Linux · 23/12/2026

A imagem inicia por entry.mjs. Antes de importar o leitor de PDF ou ler stdin, exige os quatro UIDs sem root, capacidades zeradas, NoNewPrivs, filtro seccomp ativo, somente a interface lo, raiz somente leitura e /tmp em tmpfs de até 16 MiB com noexec, nosuid e nodev. Requer cgroup v2 com memória até 768 MiB, swap zero, até 48 tarefas e cota de no máximo uma CPU. Informações ilegíveis ou formato desconhecido interrompem a execução com quarentena. A chamada direta de scan.mjs continua reservada aos testes sintéticos locais e não passa pela pré-verificação.

Os quatro testes de tests/ocr-isolation.test.mjs exercitam amostras de arquivos do sistema. A execução de entry.mjs no Windows falhou em segurança antes do processamento. Em Linux com Docker e cgroup v2, os dois últimos comandos acima constroem a imagem e encaminham o PDF sintético, o PDF corrompido e a entrada excessiva ao mesmo isolated.sh. Com a variável ativa, não existe fallback para o host. Confirmar reconhecimento, hash e página do primeiro e quarentena dos demais. Registrar versões do kernel e Docker, ID da imagem e resultado sem anexar dados de pessoas.

A leitura dos limites não verifica o conteúdo da política seccomp, todos os caminhos de escrita, o acesso a sockets montados ou o encerramento do contêiner se o cliente for interrompido. Na homologação ainda é preciso inspecionar os mounts e o perfil de segurança, testar o limite de tempo com uma carga sintética controlada e confirmar que não restaram processos ou contêineres. Não admitir documentos externos até essa etapa. Sem daemon local, a verificação em Docker segue pendente.
