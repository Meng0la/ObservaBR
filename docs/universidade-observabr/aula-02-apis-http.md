# Aula 02 — APIs governamentais e HTTP: do pedido à evidência

**Universidade ObservaBR | Fundamentos | Iniciante absoluto, com aprofundamento técnico**

**Referência do código:** [9cb6927](https://github.com/Meng0la/ObservaBR/tree/9cb692731e763b082230733b6461b09242b4d997), consultado em 23/12/2026. Os exemplos didáticos simplificam o código; quando reproduzimos um trecho real, indicamos o arquivo. Os resultados simulados não são informações sobre parlamentares reais. O código no Git não garante que todos os recursos estejam habilitados no ambiente publicado.

**Tempo sugerido:** 4 a 6 horas, divididas em quatro sessões. Não há necessidade de terminar em um dia.

**Pré-requisitos:** [Aula 01 — Arquitetura](aula-01-arquitetura.md). Saber abrir um navegador e copiar texto. Não é necessário saber programar, instalar um banco, usar Linux ou entender redes.

[Voltar à grade curricular](README.md)

---

## 1. O que vamos aprender e por que isso importa?

Na primeira aula, você aprendeu que o ObservaBR não é somente uma página da internet. Ele possui uma camada de coleta, processamento, armazenamento, consulta e apresentação. Nesta aula, estudaremos a linguagem utilizada para as partes conversarem.

Ao final, você deverá conseguir:

- Explicar a diferença entre internet, web, protocolo, HTTP, HTTPS e API sem confundir os conceitos.
- Identificar cliente, servidor, recurso, endpoint, URL, método, cabeçalho e corpo.
- Ler uma resposta JSON e localizar um valor dentro dela.
- Diferenciar a API oficial da Câmara da API do ObservaBR.
- Interpretar status HTTP, erros de rede, paginação e respostas vazias.
- Explicar por que o Scout valida respostas mesmo quando recebe HTTP 200.
- Entender por que os limites de coleta, HTTPS, validação de entrada e consultas SQL parametrizadas são necessários.
- Inspecionar uma requisição no navegador, sem tocar no banco de produção.
- Acompanhar o caminho de uma despesa desde a fonte até a evidência.

### Organização das sessões

| Sessão | Seções | Pergunta que você deverá responder |
| --- | --- | --- |
| 1 — Comunicação | 2 a 10 | Como dois computadores conversam? |
| 2 — Dados | 11 a 16 | Como um dado chega organizado e paginado? |
| 3 — ObservaBR real | 17 a 24 | Como a aplicação coleta, consulta e protege esses dados? |
| 4 — Prática | 25 a 32 | Como eu verifico e explico isso sozinho? |

**Regra de estudo:** se você não conseguir explicar um conceito com suas próprias palavras, volte à analogia e depois ao conceito técnico. Não decore o exemplo de código como se fosse uma oração.

## 2. Antes dos computadores: uma conversa em uma biblioteca

Imagine uma biblioteca escolar. Você quer ler o livro de história, mas não pode entrar no arquivo e abrir qualquer armário.

Você vai ao balcão e pede:

> Gostaria do livro de história, volume 2.

O atendente entende o pedido, procura o livro e responde de uma destas maneiras:

- Aqui está o livro.
- Não entendi qual volume você deseja.
- Esse livro não está no catálogo.
- O arquivo está temporariamente indisponível.

Você não precisa conhecer a organização dos armários. Precisa conhecer a forma aceita de pedir.

Agora substitua as pessoas por programas.

| Biblioteca | Computadores |
| --- | --- |
| Você | Cliente |
| Atendente | Servidor que disponibiliza um serviço |
| Livro ou ficha | Recurso |
| Regras do balcão | Contrato da API |
| Seu pedido | Requisição |
| Resposta do atendente | Resposta HTTP |
| Forma de escrever o pedido | Protocolo e formato dos dados |

Uma API funciona como esse balcão: oferece uma interface para que um programa solicite uma operação a outro programa.

Mas cuidado: o servidor não é obrigado a entregar tudo que o cliente pede. Existem regras de acesso, formatos aceitos, limites e validações. É exatamente por isso que usamos uma API em vez de permitir que qualquer cidadão acesse o banco diretamente.

### 2.1 Cliente e servidor são papéis, não marcas de computador

Um cliente é quem inicia uma comunicação. Um servidor recebe solicitações e fornece respostas ou serviços.

Seu computador pode atuar como servidor se estiver executando um programa que escuta pedidos. Um servidor pode atuar como cliente quando consulta outro servidor.

No ObservaBR:

- O navegador é cliente da API do ObservaBR.
- A API do ObservaBR é servidora do navegador e cliente do PostgreSQL, por outro protocolo.
- O Scout é cliente da API da Câmara.

A mesma aplicação pode assumir papéis diferentes em comunicações diferentes.

## 3. Internet, web, DNS, IP e portas: o caminho até o balcão

Antes de enviar um pedido, precisamos descobrir onde entregá-lo.

### 3.1 Internet não é sinônimo de web

Imagine as ruas de uma cidade. As ruas permitem que ônibus, carros, bicicletas e ambulâncias circulem. A internet é a infraestrutura que permite a comunicação entre redes de computadores. A web é um dos serviços que usam essa infraestrutura.

E-mail, SSH e a comunicação com bancos também podem usar redes IP, sem serem necessariamente páginas web.

### 3.2 Endereço IP e DNS

Um endereço IP identifica uma interface de rede de maneira que os pacotes possam ser encaminhados. Nomes como dadosabertos.camara.leg.br são mais fáceis de lembrar do que endereços numéricos.

O DNS (Domain Name System) permite resolver nomes em informações de rede, frequentemente endereços IPv4 ou IPv6. É parecido com procurar o endereço de uma escola pelo nome dela.

O DNS não garante que o conteúdo recebido seja verdadeiro, nem substitui TLS. Um domínio pode apontar para diversos endereços, e esses endereços podem mudar. Não fixe o IP da Câmara como se fosse permanente.

### 3.3 Portas

Imagine que um prédio tenha uma portaria para cada serviço. O IP ajuda a chegar ao prédio; uma porta de transporte ajuda a identificar o serviço de rede.

HTTPS usa convencionalmente a porta 443; HTTP, a porta 80. Um ambiente local pode usar outra porta, como 3000 ou 8765. Portas não são senhas, e um número de porta não prova qual programa está realmente escutando.

### 3.4 Como o pedido viaja?

Para HTTP/1.1 ou HTTP/2 sobre HTTPS, uma descrição simplificada é:

~~~text
1. O cliente identifica o domínio.
2. Resolve o nome pelo DNS (ou aproveita uma resolução em cache).
3. Estabelece uma conexão TCP ao destino.
4. Negocia TLS e verifica a identidade do servidor.
5. Envia uma requisição HTTP.
6. Recebe a resposta HTTP.
7. Interpreta os dados.
~~~

HTTP/3 usa QUIC sobre UDP e integra TLS 1.3 ao transporte; portanto, não suponha que todo HTTP use TCP. Conexões também podem ser reutilizadas. O desenho é conceitual, não um rastreamento de pacotes da produção.

**Por que aprender isso?** Porque um erro de DNS acontece antes de existir uma resposta HTTP. Um erro 503, por outro lado, indica que algum componente HTTP conseguiu responder. As investigações são diferentes.

## 4. O que é um protocolo?

Imagine duas crianças jogando um jogo de cartas. Se uma usa as regras do truco e a outra usa as regras do Uno, a brincadeira não funciona.

Um protocolo é um conjunto de regras que estabelece como participantes de uma comunicação trocam informações e interpretam mensagens.

HTTP significa Hypertext Transfer Protocol. Ele define a semântica de pedidos e respostas, incluindo métodos, códigos de status, campos e representação de recursos.

HTTP não é uma linguagem de programação. Não é JSON. Não é um banco de dados. É uma maneira padronizada de comunicar operações e representações.

A mesma aplicação pode usar HTTP com o navegador, o protocolo PostgreSQL com o banco e outros protocolos internamente.

### 4.1 HTTP é sem estado?

A semântica básica do HTTP não exige que o servidor lembre automaticamente de pedidos anteriores de um usuário. Cada requisição carrega seu contexto necessário. Aplicações podem implementar sessões com cookies, tokens e armazenamento, e conexões podem permanecer abertas.

Não confunda "sem estado" com "o servidor não tem banco de dados". O ObservaBR possui dados persistidos independentemente de cada requisição.

## 5. HTTPS e TLS: por que não basta conversar?

Imagine enviar uma carta aberta. Alguém no caminho poderia ler ou alterar o conteúdo. Agora imagine uma comunicação protegida, na qual o destinatário também precisa demonstrar sua identidade.

HTTPS é HTTP protegido por TLS. Em condições normais de validação, TLS oferece:

- Confidencialidade: dificulta a leitura do conteúdo em trânsito por terceiros.
- Integridade em trânsito: detecta alterações indevidas na comunicação.
- Autenticação do servidor: o cliente verifica se o certificado é válido para o nome acessado e se sua cadeia é confiável.

O cliente normalmente não precisa de um certificado próprio; autenticação mútua TLS é um mecanismo adicional.

TLS não comprova que uma afirmação feita pelo servidor seja verdadeira. Também não protege arquivos que já foram salvos de modo inseguro ou dados acessíveis a uma aplicação comprometida. O endereço IP, o volume de tráfego e certas informações de conexão podem continuar observáveis.

### 5.1 Certificados e redes corporativas

Um certificado associa uma identidade, normalmente um domínio, a uma chave pública mediante uma cadeia de confiança. O cliente valida essa cadeia e a identidade do servidor.

Se uma rede corporativa usa proxy, o administrador pode exigir uma autoridade certificadora confiável específica. Siga a documentação institucional e do projeto.

**Nunca desative a verificação TLS para fazer uma coleta funcionar.** Não use curl -k, NODE_TLS_REJECT_UNAUTHORIZED=0 ou equivalentes como solução. Uma falha de certificado é uma condição que precisa ser diagnosticada, não ignorada.

No ObservaBR, o conector da Câmara usa HTTPS e permite uma configuração de proxy controlada pelo operador. O proxy é uma fronteira de confiança adicional e precisa respeitar as regras de saída de rede.

## 6. O que exatamente é uma API?

API significa Application Programming Interface, ou interface de programação de aplicações. É um contrato para que software utilize funcionalidades de outro software sem precisar conhecer toda sua implementação.

Nem toda API usa HTTP: uma biblioteca de código também possui uma API. Nesta aula estudamos APIs web.

Um contrato descreve, por exemplo:

- Qual endereço aceita a operação.
- Qual método deve ser utilizado.
- Quais parâmetros são necessários e quais são opcionais.
- Quais formatos de dados podem ser enviados ou recebidos.
- Quais códigos de status são esperados.
- Que restrições de segurança ou acesso existem.

A Câmara publica uma API de Dados Abertos. O ObservaBR também possui sua própria API. As duas têm contratos diferentes.

### 6.1 API, REST, OpenAPI e Swagger

REST é um estilo arquitetural para sistemas distribuídos. Entre seus princípios estão uma interface uniforme, separação cliente-servidor, ausência de estado de sessão implícito entre requisições e uso de representações de recursos.

Muitas APIs HTTP seguem convenções REST. Isso não significa que toda API HTTP seja plenamente RESTful.

OpenAPI é uma especificação para descrever APIs HTTP de forma estruturada. Swagger é um conjunto de ferramentas associado a esse ecossistema, incluindo interfaces de documentação interativa.

O Swagger da Câmara é útil porque permite estudar parâmetros e estruturas oficiais antes de escrever código. Mas a documentação não elimina a necessidade de testes: a fonte pode mudar, estar indisponível ou retornar dados inesperados.

[Documentação oficial da Câmara](https://dadosabertos.camara.leg.br/swagger/api.html)

### 6.2 Recurso e endpoint

Um recurso é a informação ou conceito acessível: um deputado, uma coleção de despesas, uma votação.

Um endpoint, no uso comum de APIs web, é um ponto de acesso a uma operação, identificado pelo método e pelo caminho.

Por exemplo, GET /deputados e GET /deputados/123/despesas são operações sobre recursos diferentes. O número 123 será utilizado como identificador fictício durante a aula.

## 7. Anatomia de uma URL: aprenda a ler um endereço

Esta URL é ilustrativa. Não execute a consulta com o ID fictício:

~~~text
https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2025&itens=100&pagina=1
~~~

Divida o endereço:

| Parte | Valor | Significado |
| --- | --- | --- |
| Esquema | https | Comunicação HTTP com TLS |
| Host | dadosabertos.camara.leg.br | Instituição consultada |
| Porta | 443 implícita | Porta convencional do HTTPS |
| Prefixo | /api/v2 | Organização e versão da API |
| Recurso | /deputados | Coleção de deputados |
| Parâmetro de caminho | /123 | Identificador institucional (fictício) |
| Subrecurso | /despesas | Despesas daquele deputado |
| ? | Separador | Início dos parâmetros de consulta |
| ano=2025 | Filtro | Ano solicitado |
| itens=100 | Paginação | Quantidade solicitada por página |
| pagina=1 | Paginação | Primeira página |
| & | Separador | Separa parâmetros de consulta |

A versão v2 faz parte do contrato escolhido pela Câmara. Não a confunda com HTTP/2, que é uma versão do protocolo.

Um fragmento iniciado por # é normalmente interpretado pelo navegador e não enviado no pedido HTTP. Rotas como #politician/... na interface do ObservaBR não são endpoints do servidor.

### 7.1 Path parameter e query parameter

O caminho identifica o recurso ou operação. A query string normalmente acrescenta filtros, ordenação e paginação.

Em /deputados/123/despesas?ano=2025, o identificador é parte do caminho; o ano é um parâmetro de consulta.

Não existem regras universais dizendo que todos os parâmetros devem ficar em uma posição. Siga o contrato de cada API.

### 7.2 Codificação de URLs

Se uma pessoa se chama "Maria & João", o caractere & não pode ser interpretado como separador de parâmetros dentro do nome.

O JavaScript oferece URL e URLSearchParams para construir endereços corretamente:

~~~javascript
const url = new URL('https://example.org/deputados')
url.searchParams.set('nome', 'Maria & João')
console.log(url.searchParams.get('nome'))
console.log(url.href)
~~~

Resultado esperado: o valor original é recuperado, e o endereço usa caracteres codificados, como %26 para o &.

O domínio example.org é reservado para exemplos. Esse código apenas constrói uma string; não faz requisições.

**Por que não concatenar tudo manualmente?** Porque caracteres especiais podem alterar o significado do pedido, produzir filtros inválidos ou escapar de interpretações esperadas. Codificação, contudo, não substitui validação de entradas.

## 8. Métodos HTTP: o verbo do pedido

Imagine o balcão recebendo cartões de solicitação. Cada cartão possui um verbo: consultar, cadastrar, substituir, atualizar ou excluir.

| Método | Uso convencional | Seguro? | Idempotente pela semântica? |
| --- | --- | --- | --- |
| GET | Consultar uma representação | Sim | Sim |
| HEAD | Obter metadados semelhantes aos de GET, sem corpo | Sim | Sim |
| POST | Solicitar processamento ou criação | Não | Não necessariamente |
| PUT | Criar ou substituir a representação no destino | Não | Sim |
| PATCH | Aplicar alteração parcial | Não | Não necessariamente |
| DELETE | Remover a associação com o recurso de destino | Não | Sim |
| OPTIONS | Consultar opções de comunicação | Sim | Sim |

Seguro, neste contexto, significa que a operação não pretende alterar o estado do recurso em nome do cliente. Logs e métricas ainda podem ser registrados. Um GET mal implementado pode contrariar essa regra.

Idempotente significa que repetir o mesmo pedido tem o mesmo efeito pretendido sobre o estado do servidor que realizá-lo uma vez. Não exige respostas idênticas.

Por exemplo, apagar um recurso duas vezes pode resultar em sucesso na primeira e 404 na segunda. O estado final pretendido é o mesmo: o recurso não está mais disponível.

**No ObservaBR:** GET é usado para leitura de registros e dados governamentais. Há operações POST controladas para solicitações de enriquecimento. Não faremos POST, PUT, PATCH ou DELETE contra produção nesta aula.

## 9. Anatomia de uma requisição HTTP

Veja uma representação simplificada, no formato textual típico de HTTP/1.1. Não estamos afirmando que a comunicação real usa necessariamente HTTP/1.1.

~~~http
GET /api/v2/deputados?itens=5&pagina=1 HTTP/1.1
Host: dadosabertos.camara.leg.br
Accept: application/json
User-Agent: UniversidadeObservaBR/Exemplo

~~~

A primeira linha descreve método, destino da requisição e versão. As linhas seguintes são cabeçalhos (headers). A linha em branco separa cabeçalhos de eventual corpo (body).

Em HTTP/2 e HTTP/3, a representação no transporte é diferente, mas a ideia de método, campos e conteúdo permanece.

### 9.1 Cabeçalhos importantes

| Cabeçalho | Pergunta que responde |
| --- | --- |
| Accept | Que formato de resposta o cliente aceita? |
| Content-Type | Em que formato o corpo está representado? |
| Authorization | Quais credenciais são apresentadas? |
| User-Agent | Que cliente está fazendo o pedido? |
| Cache-Control | Quais regras de cache se aplicam? |
| Retry-After | Quanto esperar, ou até quando aguardar, antes de tentar novamente? |
| ETag | Qual identificador de representação o servidor fornece para revalidação? |
| If-None-Match | A representação ainda corresponde ao identificador conhecido? |

Accept e Content-Type não são a mesma coisa. Accept pede uma representação; Content-Type descreve a representação realmente enviada. A API pode recusar a preferência ou ter um contrato fixo.

Um GET comum não precisa de corpo nem de Content-Type na requisição. O JSON da resposta terá seu próprio Content-Type.

Authorization e cookies podem conter credenciais. Nunca exponha seus valores em capturas de tela, relatórios, commits ou exercícios.

### 9.2 E se o servidor exigir uma chave?

Uma API pública pode exigir autenticação ou quotas. API key, token de acesso e certificado não são a mesma coisa.

Autenticação pergunta "quem está solicitando?". Autorização pergunta "essa identidade pode realizar esta operação?".

A API de Dados Abertos da Câmara utilizada no projeto não exige chave para essas consultas públicas. Outras instituições podem exigir cadastro e credenciais. Não coloque chaves em JavaScript enviado ao navegador.

## 10. Anatomia de uma resposta HTTP

Resposta didática, não coletada da produção:

~~~http
HTTP/1.1 200 OK
Content-Type: application/json

{"dados":[{"id":123,"nome":"Pessoa Exemplo"}],"links":[]}
~~~

A primeira linha apresenta o código de status. Os cabeçalhos descrevem informações sobre a resposta, e depois vem o conteúdo.

Um código 200 significa que a operação HTTP foi bem-sucedida conforme a semântica do método. Não garante:

- Que o documento esteja completo.
- Que todos os dados estejam atualizados.
- Que a informação seja verdadeira.
- Que um registro pertença à pessoa que você imaginava.
- Que o conteúdo respeite o contrato da API.

Imagine o atendente dizendo "aqui está o livro", mas entregando uma caixa vazia ou o volume errado. A entrega aconteceu; ainda é preciso conferir o conteúdo.

### 10.1 Códigos de status: o que fazer quando algo falha

| Código | Significado resumido | Decisão do aluno |
| --- | --- | --- |
| 200 | Operação bem-sucedida | Conferir conteúdo e estrutura |
| 201 | Recurso criado | Esperado em determinadas operações de escrita |
| 204 | Sucesso sem corpo | Não tentar ler JSON inexistente |
| 301/302 | Redirecionamento | Conferir política e destino; não seguir cegamente |
| 304 | Representação não modificada em consulta condicional | Reutilizar cópia válida, se existente |
| 400 | Pedido inválido | Corrigir parâmetros, não repetir indefinidamente |
| 401 | Credenciais válidas ausentes | Verificar autenticação autorizada |
| 403 | Servidor recusa acesso | Respeitar a restrição; não tentar contornar |
| 404 | Recurso não encontrado ou não revelado | Conferir identificador, contrato e disponibilidade |
| 409 | Conflito | Conferir estado ou pedido duplicado |
| 429 | Limite de requisições | Reduzir ritmo e respeitar Retry-After |
| 500 | Erro interno | Registrar e investigar; retry limitado se cabível |
| 502 | Gateway recebeu resposta inválida | Investigar componentes intermediários |
| 503 | Serviço indisponível | Aguardar conforme política; preservar estado |
| 504 | Gateway excedeu tempo de espera | Investigar a cadeia e seus limites |

As famílias 2xx, 3xx, 4xx e 5xx indicam sucesso, redirecionamento/condições, problemas no pedido ou falhas de servidor, respectivamente. Há nuances por método e status.

### 10.2 Três erros que parecem iguais, mas não são

- DNS não resolveu: nenhuma resposta HTTP foi necessariamente recebida.
- Timeout: o cliente desistiu de esperar; isso não prova que o servidor não processou a operação.
- HTTP 503: uma resposta HTTP indicou indisponibilidade.

O Scout tem tratamento de falhas transitórias. Você verá esse código na seção 20.

---

## 11. JSON: a linguagem dos dados

Imagine uma ficha escolar:

Nome: Pessoa Exemplo.
Número: 123.
Estado: SP.
Cadastro ativo: sim.

Uma pessoa lê essa ficha facilmente, mas um programa precisa de uma estrutura previsível. JSON (JavaScript Object Notation) é um formato textual de intercâmbio de dados, independente da linguagem usada para processá-lo.

~~~json
{
  "id": 123,
  "nome": "Pessoa Exemplo",
  "siglaUf": "SP",
  "ativo": true,
  "observacao": null
}
~~~

Este exemplo é sintético e inclui campos pedagógicos que não fazem parte necessariamente do contrato da Câmara.

### 11.1 Tipos de valores

| Tipo | Exemplo | Interpretação |
| --- | --- | --- |
| String | "SP" | Texto |
| Number | 123 | Número |
| Boolean | true | Verdadeiro ou falso |
| Null | null | Valor nulo |
| Object | {"nome":"Exemplo"} | Conjunto de pares nome/valor |
| Array | ["SP","RJ"] | Lista ordenada |

JSON exige aspas duplas em nomes de propriedades e strings. Não permite comentários nem vírgula depois do último item. Não possui um tipo específico para datas, dinheiro ou undefined.

### 11.2 Objetos dentro de objetos

~~~json
{
  "dados": [
    {"id": 123, "nome": "Pessoa Exemplo A", "siglaUf": "SP"},
    {"id": 456, "nome": "Pessoa Exemplo B", "siglaUf": "MG"}
  ],
  "links": []
}
~~~

A raiz é um objeto. A propriedade dados contém uma lista. Cada elemento da lista é um objeto. O primeiro elemento possui índice 0; o segundo, índice 1.

Em JavaScript:

~~~javascript
const resposta = {
  dados: [
    { id: 123, nome: 'Pessoa Exemplo A', siglaUf: 'SP' },
    { id: 456, nome: 'Pessoa Exemplo B', siglaUf: 'MG' }
  ],
  links: []
}

console.log(resposta.dados[0].nome)
console.log(resposta.dados[1].siglaUf)
console.log(resposta.dados.length)
~~~

Resultado esperado:

~~~text
Pessoa Exemplo A
MG
2
~~~

Leia em voz alta: "Na resposta, entre em dados, selecione a posição zero e leia nome."

Observe que o primeiro exemplo era JSON puro, com aspas duplas. O segundo é código JavaScript com um objeto literal, que permite sintaxe diferente.

### 11.3 Texto JSON versus objeto em memória

~~~javascript
const texto = '{"id":123,"nome":"Pessoa Exemplo"}'
const objeto = JSON.parse(texto)
console.log(typeof texto)   // string
console.log(typeof objeto)  // object
console.log(objeto.id)      // 123
console.log(JSON.stringify(objeto))
~~~

JSON.parse interpreta o texto. JSON.stringify produz texto JSON a partir de valores representáveis.

No ObservaBR, o coletor recebe bytes, interpreta o conteúdo como UTF-8, processa JSON e valida sua estrutura. O frontend, em outra comunicação, usa response.json() para interpretar a resposta da API.

Nenhuma dessas operações executa o JSON como código de programa. Não use eval para interpretar conteúdo externo.

## 12. Ausente, nulo, zero e lista vazia: o erro que muda conclusões

Imagine quatro fichas diferentes:

~~~json
{"valor": 0}
~~~

~~~json
{"valor": null}
~~~

~~~json
{}
~~~

~~~json
{"dados":[]}
~~~

Elas não significam a mesma coisa.

- Zero: existe um valor numérico igual a zero.
- Null: o campo foi apresentado com valor nulo.
- Ausente: o campo não veio na estrutura.
- Lista vazia: nenhuma entrada apareceu naquela resposta.

O contrato e o contexto dizem o que null ou ausência representam. Eles não são automaticamente equivalentes a zero.

Suponha que o ObservaBR ainda não tenha coletado as despesas de um parlamentar. Uma consulta ao índice pode retornar zero registros. Não significa que o parlamentar não gastou.

Uma falha de rede também não pode virar uma lista vazia. A interface deve distinguir dados inexistentes no recorte, dados ainda não processados e indisponibilidade.

### 12.1 Dinheiro precisa de cuidado adicional

JavaScript representa números comuns em ponto flutuante binário:

~~~javascript
console.log(0.1 + 0.2)
~~~

O resultado costuma ser 0.30000000000000004, e não exatamente 0.3.

Por quê? Algumas frações decimais não têm representação binária finita no formato usado pelo Number.

Para valores financeiros, utilize representação decimal adequada ou inteiros de menor unidade, com regras de precisão bem definidas. O ObservaBR utiliza NUMERIC no PostgreSQL e mantém representações decimais em caminhos importantes.

Também é necessário preservar valores negativos e pendências de conciliação. Um estorno não pode ser transformado em gasto positivo por conveniência.

## 13. API governamental: conhecendo a Câmara

A Câmara disponibiliza informações por sua API e também por arquivos para processamento em lote. A API permite consultar subconjuntos de dados; arquivos anuais podem ser mais eficientes para grandes volumes após homologação.

O ObservaBR conhece recursos como estes, relativos à base https://dadosabertos.camara.leg.br/api/v2:

| Recurso oficial | O que representa | Como o projeto usa |
| --- | --- | --- |
| /deputados | Cadastro e filtros de deputados | Identidade institucional |
| /deputados/{id}/despesas | Cota parlamentar | Despesas por deputado e ano |
| /proposicoes | Matérias legislativas | Propostas e vínculos de autoria |
| /votacoes | Votações | Consulta por período |
| /votacoes/{id}/votos | Registros nominais | Votos associados ao parlamentar |

O ID de deputado da Câmara, o ID de proposição, o ID de votação e o identificador eleitoral do TSE são conceitos diferentes. Não combine duas entidades só porque possuem números iguais.

A votação nominal documentada no projeto usa identificador com sufixo. Aquele endpoint possui contrato próprio e o coletor não acrescenta a paginação padrão à consulta nominal.

Leia [docs/CAMARA.md](../CAMARA.md) e [docs/ENRICHMENT_SOURCES.md](../ENRICHMENT_SOURCES.md) para conhecer os contratos homologados.

### 13.1 Nome não é identidade

Duas pessoas podem se chamar "João Silva". Se um documento menciona esse nome, ainda não sabemos qual pessoa ele identifica.

IDs institucionais ajudam a associar registros dentro da instituição. Entre instituições diferentes, precisamos de evidências adicionais, datas e resolução de identidade.

Isso é especialmente importante para investigações OSINT: não transforme um nome encontrado em um vínculo confirmado. Estudaremos o tema em profundidade na Aula 08.

## 14. Paginação: por que a API não entrega tudo de uma vez?

Imagine pedir a uma biblioteca 30 mil fichas em uma única caixa. O transporte fica pesado e a conferência difícil. Se a caixa se perde, é necessário repetir todo o trabalho.

Paginação divide a consulta em partes menores.

Se um catálogo fictício tem 250 itens e cada página comporta 100, a divisão pode ser:

| Página | Itens |
| --- | --- |
| 1 | 1 a 100 |
| 2 | 101 a 200 |
| 3 | 201 a 250 |

Um cliente não deve supor que a última página sempre tem menos itens ou que um número solicitado é aceito por todos os endpoints. Deve seguir o contrato.

### 14.1 Links de navegação

Resposta sintética inspirada no envelope da Câmara:

~~~json
{
  "dados": [
    {"id": 123, "nome": "Pessoa Exemplo"}
  ],
  "links": [
    {"rel": "self", "href": "https://example.org/deputados?pagina=1"},
    {"rel": "next", "href": "https://example.org/deputados?pagina=2"}
  ]
}
~~~

rel descreve a relação daquele link com a página atual. next indica uma próxima página.

No projeto, parsePage verifica se algum link tem rel igual a next. A construção da URL da próxima consulta é controlada pelo coletor. Ele não baixa uma URL arbitrária só porque veio escrita em um link.

Essa distinção é fundamental para segurança: conteúdo vindo de fora é dado não confiável.

### 14.2 Offset, cursor e checkpoint são coisas diferentes

- Offset: quantidade de resultados pulados antes de listar uma página.
- Cursor: marcador fornecido pelo serviço, geralmente opaco, que indica a posição da próxima consulta.
- Checkpoint: registro do progresso do nosso próprio processo de coleta.

A API do ObservaBR usa páginas de até 25 registros com offset calculado por (page - 1) * 25. A Câmara recebe pagina e itens conforme o contrato do recurso.

Com dados que mudam enquanto paginamos, offset pode levar a repetições ou lacunas. Ordenação consistente e deduplicação ajudam, mas não garantem uma fotografia imutável de uma coleção em movimento.

### 14.3 Exercício mental

Um lote processou as páginas 1, 2 e 3. A página 4 chegou, mas falhou na validação. Qual é a próxima página a consultar?

A página 4. Receber bytes não equivale a concluir a coleta. O checkpoint deve avançar somente quando o progresso necessário foi confirmado.

## 15. As duas APIs do ObservaBR: não confunda as funções

Esta é a seção mais importante da aula.

~~~mermaid
sequenceDiagram
    participant C as Câmara
    participant S as Scout
    participant B as PostgreSQL
    participant A as API ObservaBR
    participant N as Navegador
    Note over C,B: Coleta: caminho de escrita
    S->>C: GET dados oficiais
    C-->>S: JSON e metadados
    S->>S: Validar, transformar e registrar evidência
    S->>B: Persistir registros autorizados
    Note over N,B: Consulta: caminho de leitura
    N->>A: GET /api/records com filtros
    A->>A: Validar parâmetros
    A->>B: Consulta SQL parametrizada
    B-->>A: Registros existentes
    A-->>N: JSON paginado
    N->>N: Renderizar informações
~~~

Em texto:

~~~text
API da Câmara:   fonte oficial -> Scout -> armazenamento
API ObservaBR:   navegador -> Fastify -> índice -> Fastify -> navegador
~~~

A API da Câmara fornece dados institucionais. A API ObservaBR fornece uma projeção organizada do acervo, respeitando filtros, cobertura, evidências e políticas de publicação.

Quando um cidadão abre um perfil, o caminho habitual de leitura usa o índice. Não precisa refazer a coleta completa da Câmara naquele instante.

### 15.1 Por que não consultar a Câmara diretamente do navegador?

Seria tecnicamente possível em alguns cenários e quando permitido pelo contrato e pelo navegador. Mas, neste projeto, isso prejudicaria a organização do histórico e o controle da qualidade.

- A fonte poderia mudar entre duas consultas.
- Cada visitante repetiria trabalho e consumiria quota.
- Não teríamos o mesmo controle de proveniência e versão.
- Poderíamos receber campos que não devem ser publicados.
- Uma falha externa afetaria diretamente cada usuário.

O índice separa o momento da coleta do momento da consulta. Isso não torna os dados sempre atualizados; exige mostrar as datas de coleta e verificação.

## 16. A API pública do ObservaBR por dentro

Leia [apps/api/app.ts — rota de registros](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/apps/api/app.ts#L219-L278).

Consulta didática para um ID fictício:

~~~text
GET /api/records?kind=expense&owner=123&year=2025&page=1
~~~

| Parâmetro | Significado |
| --- | --- |
| kind=expense | Tipo de registro: despesa |
| owner=123 | Titular no índice |
| year=2025 | Competência anual no filtro de despesas |
| page=1 | Página solicitada |

A rota aceita ainda filtros como q, uf, party, from, to, month, category, topic e outros, conforme combinações validadas no contrato. Por exemplo, topic exige consulta de voto nominal com titular. Não invente filtros.

A resposta possui a estrutura items, total, page e pageSize. Exemplo reduzido, sintético:

~~~json
{
  "items": [
    {
      "kind": "expense",
      "owner": "123",
      "title": "Categoria de exemplo",
      "amount": "50.25"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 25
}
~~~

A implementação fornece mais campos de evidência. Não use esse exemplo como fixture completa do contrato.

O total é a contagem do recorte existente no índice ou na cópia aplicável. Não é a quantidade de todos os documentos do país. O parâmetro format=csv exporta a página selecionada, não toda a coleção.

### 16.1 Consulta pública de saúde

GET /api/health verifica a capacidade do serviço de acessar o caminho de disponibilidade previsto. Uma resposta de status ok não certifica todo o sistema, sua segurança ou sua cobertura. O código também contempla o estado degraded quando determinada réplica está disponível.

---

## 17. Como o Scout monta a URL da Câmara

Abra [packages/collectors/camara/index.ts](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/packages/collectors/camara/index.ts#L1-L85).

O arquivo contém a função collectionUrl, responsável por construir endereços a partir de uma tarefa estruturada.

Uma tarefa é um objeto que descreve o trabalho desejado. Por exemplo:

~~~typescript
const tarefa = {
  kind: 'expense',
  owner: '123',
  year: 2025
}
~~~

O ID é sintético. O conceito é: "consultar despesas deste titular, neste ano". A função recebe uma tarefa e uma página; não precisa receber uma URL digitada por um visitante.

Trechos reais separados da função, com linhas omitidas:

~~~typescript
const origin = 'https://dadosabertos.camara.leg.br'
~~~

~~~typescript
if (task.kind === 'expense') path += '/' + task.owner + '/despesas'
if (task.kind === 'expense' || task.kind === 'proposal') params.set('ano', String(task.year))
~~~

~~~typescript
params.set('itens', '100')
params.set('pagina', String(page))
return new URL('/api/v2/' + path + '?' + params.toString(), origin)
~~~

A função também valida ano, página, tipos de tarefa e formato dos identificadores. Votações nominais possuem um caminho especial.

### 17.1 Tradução linha a linha

- origin define o domínio oficial fixado no código.
- path representa o caminho do recurso.
- params guarda os filtros e a paginação.
- String transforma o ano numérico em texto para a URL.
- new URL combina as partes e produz um objeto de endereço.

**Por que a aplicação usa uma função específica?** Porque centralizar as regras diminui a possibilidade de alguém criar um endereço errado, consultar um recurso incompatível ou permitir destinos arbitrários.

### 17.2 TypeScript não substitui validação em execução

O tipo Task ajuda o desenvolvedor durante a escrita do código. Entretanto, dados recebidos de um usuário ou de uma rede podem não respeitar o tipo esperado em execução.

Por isso a função valida os valores antes de construir a URL. Uma anotação de tipo sozinha não é um controle de segurança.

## 18. O que acontece depois que a URL está pronta?

No mesmo arquivo, a função download faz a comunicação de rede usando node:https. Esse caminho não é o fetch do navegador.

O código configura o cabeçalho Accept, um User-Agent, limite de tempo e política de resolução do destino. Também controla tamanho e orçamento quando configurado.

O fluxo conceitual é:

~~~text
URL validada
  -> requisição HTTPS
  -> status esperado?
  -> tipo de conteúdo esperado?
  -> bytes dentro do limite?
  -> conteúdo completo recebido?
  -> Buffer
  -> interpretação e validação do JSON
~~~

Buffer representa bytes em memória no Node.js. O coletor precisa preservar os bytes recebidos para registrar a evidência. Uma string reconstruída posteriormente pode não possuir exatamente a mesma sequência de bytes.

O limite de resposta no código de referência é 6 * 1024 * 1024 bytes, ou 6 MiB. MiB é uma unidade binária; não confunda com seis milhões exatos de bytes.

### 18.1 Por que conferir status e Content-Type?

Uma fonte pode responder com uma página HTML de erro em vez de JSON. O coletor da Câmara exige status 200 no caminho de download e verifica se o Content-Type indica application/json.

Mesmo assim, uma resposta pode declarar application/json e conter bytes inválidos. Por isso ainda é necessário interpretar e validar o conteúdo.

A verificação do tipo declarado é uma barreira, não uma prova suficiente de segurança ou validade.

## 19. O contrato dentro do JSON: parsePage

Abra [parsePage no código real](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/packages/collectors/camara/index.ts#L193-L226).

Trecho real:

~~~typescript
const body = object(JSON.parse(raw.toString('utf8')))
if (!Array.isArray(body.dados) || !Array.isArray(body.links)) throw Error('Envelope da Câmara inválido')
~~~

O que acontece?

1. raw contém os bytes recebidos.
2. toString('utf8') converte os bytes em texto.
3. JSON.parse interpreta esse texto.
4. object exige a estrutura de um objeto.
5. Array.isArray verifica se dados e links são listas.
6. Se a estrutura não for a esperada, a função lança um erro.

A função continua verificando cada registro, normalizando campos, detectando duplicações e identificando variantes ou ambiguidades conforme o caminho de coleta.

Outro trecho real:

~~~typescript
const next = body.links.some(link => object(link).rel === 'next')
~~~

some retorna true quando pelo menos um elemento satisfaz a condição. Aqui a condição verifica se existe indicação de próxima página.

A função não assume que uma página válida contém todos os dados do parlamentar.

### 19.1 Validação sintática, estrutural e semântica

Uma resposta JSON pode ser válida em um nível e falhar em outro.

| Nível | Pergunta | Exemplo |
| --- | --- | --- |
| Sintático | É JSON bem formado? | Aspas e chaves corretas |
| Estrutural | Tem as propriedades e tipos esperados? | dados e links são listas |
| Semântico | Os valores fazem sentido conforme o contrato? | Identificador válido, ano correto |
| Contextual | O dado pertence ao recorte e à entidade? | Competência e titular correspondem à consulta |

Todas as camadas são importantes. Nenhuma demonstra sozinha a veracidade de uma afirmação na fonte.

## 20. Retry, rate limiting, timeout e orçamento

Imagine que você chegou ao balcão e encontrou uma fila. Em vez de gritar o pedido mil vezes, espere o tempo indicado.

Rate limiting controla a frequência das solicitações. Timeout limita quanto tempo uma tentativa pode permanecer em espera. Retry é uma nova tentativa depois de uma falha elegível. Backoff é a estratégia de aumentar ou organizar o intervalo entre tentativas.

### 20.1 Exemplo de backoff didático

~~~text
Primeira tentativa: falhou por indisponibilidade transitória.
Aguardar 1 segundo.
Segunda tentativa: falhou novamente.
Aguardar 2 segundos.
Terceira tentativa: falhou.
Encerrar e registrar a pendência.
~~~

Esse exemplo não reproduz os intervalos exatos do ObservaBR. Em aplicações distribuídas, jitter (variação aleatória limitada) pode reduzir o risco de muitos clientes repetirem ao mesmo tempo.

Se a fonte responder 429 com Retry-After: 60, o valor representa 60 segundos. O cabeçalho também pode usar uma data HTTP. O processo deve respeitar o intervalo aplicável; se o orçamento não permite esperar, interrompa o lote e retome posteriormente conforme a política.

Não tente contornar limites com mudança de identidade, proxies ou múltiplos clientes.

### 20.2 O que o código real controla?

No coletor, configureCollectionBudget registra limites de tempo, número de requisições e bytes. CollectionBudgetExceeded permite distinguir categorias como deadline, requests, bytes e retry_wait.

A classe RemoteFailure conserva o status e a espera indicada. A lógica categoriza falhas de DNS, conexão, timeout, 429 e 5xx sem precisar publicar mensagens internas detalhadas.

Os valores de timeout podem variar conforme o fluxo e sua configuração. O orçamento por processo não constitui automaticamente uma quota distribuída global.

O projeto possui também o rate limiting da API pública: no recorte estudado, o registro padrão é 180 requisições por minuto, e há limites específicos em determinadas rotas. Isso é configuração do código, não promessa de capacidade do serviço.

**Por que preservar um orçamento?** Para que uma indisponibilidade externa não consuma todo o tempo, banda, memória ou franquia de um trabalho. A coleta deve ser recuperável e respeitar a instituição.

## 21. Do JSON oficial para uma evidência do ObservaBR

Imagine que a fonte devolveu uma ficha de despesa. O sistema não quer somente exibir seu valor; quer poder demonstrar de onde ele veio.

O registro público do projeto possui campos como kind, id, owner, title, date, amount, data, source_url, api_url, sha256, collected_at, verified_at, field e collector_version.

Exemplo de interpretação de uma ficha fictícia:

| Campo | Significado |
| --- | --- |
| owner | ID do titular no índice |
| source_url | Referência da origem do registro |
| api_url | Endereço da consulta da API, quando registrado |
| field | Posição ou caminho do campo na resposta arquivada |
| sha256 | Impressão digital dos bytes coletados, conforme contrato |
| collected_at | Quando a coleta ocorreu |
| verified_at | Quando a verificação foi registrada |
| collector_version | Versão do software responsável |

O hash não torna a Câmara infalível. Ele ajuda a conferir a integridade de um conteúdo em relação a uma referência confiável.

A competência da despesa, a data de emissão do documento, a data da coleta e a data de verificação são coisas diferentes.

**Exemplo:** uma despesa com competência janeiro de 2025 pode ter um documento de dezembro de 2024 e ter sido coletada em dezembro de 2026. Não altere um campo para coincidir com outro.

## 22. O backend Fastify: o atendente que protege o banco

Abra [apps/api/app.ts — busca de registros](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/apps/api/app.ts#L219-L278).

Trecho real:

~~~typescript
api.get('/api/records',async(req,reply)=>{
  const q=search.parse(req.query)
  const args:unknown[]=[]
  const terms:string[]=[]
  function bind(v:unknown) {args.push(v);return '$'+args.length}
  if(q.kind) terms.push('kind='+bind(q.kind))
  if(q.owner) terms.push('owner='+bind(q.owner))
~~~

O trecho é deliberadamente incompleto: não copie como um programa executável.

Explicando:

- api.get registra uma função responsável por um método e caminho.
- req contém a requisição recebida.
- reply permite construir a resposta.
- req.query contém parâmetros da URL.
- search.parse usa um esquema Zod para validar parâmetros.
- args é a lista de valores enviados ao banco.
- terms contém condições SQL construídas pelo programa.
- bind devolve um marcador como $1 ou $2.

Em seguida a rota executa consultas para contar os resultados e obter uma página de até 25 itens. Ela pode utilizar uma réplica compatível em condições delimitadas de indisponibilidade. A resposta informa o modo de dados por cabeçalhos aplicáveis.

### 22.1 Por que parametrizar SQL?

Imagine uma ficha de consulta na qual o texto do cidadão é escrito dentro de um campo delimitado. O texto não deve virar uma nova instrução para o funcionário.

Conceitualmente, a consulta deve separar código e valores:

~~~sql
SELECT id, title FROM records
WHERE kind = $1 AND owner = $2;
~~~

Valores enviados separadamente: expense e 123.

O banco interpreta os marcadores como valores. A estrutura da consulta é definida pela aplicação.

Não monte SQL concatenando texto fornecido pelo usuário. Parametrização não resolve todos os problemas: nomes de colunas e direções de ordenação exigem controles como listas de opções permitidas. O projeto mantém sortFields e um esquema de opções de ordenação.

Zod valida a entrada; a parametrização protege a fronteira SQL; permissões do banco limitam o que o serviço pode fazer. São responsabilidades complementares.

## 23. O frontend: como a informação vira uma tela

Abra [apps/web/src/ui.js](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/apps/web/src/ui.js#L63-L68).

Código real:

~~~javascript
export async function read(path, signal, onSnapshot) {
  const response = await fetch(path, { signal, headers:{Accept:'application/json'} })
  if (!response.ok) throw new Error(response.status === 404 ? 'Registro não encontrado.' : 'Não foi possível consultar a API.')
  if(response.headers.get('X-Observa-Data-Mode')==='replica')onSnapshot?.(response.headers.get('X-Observa-Snapshot-At'))
  return response.json()
}
~~~

Vamos traduzir cada linha sem exigir conhecimento prévio de programação.

| Expressão | Tradução |
| --- | --- |
| export | Disponibiliza a função a outros módulos |
| async | A função devolve uma Promise; permite aguardar operações |
| path | Caminho que será consultado |
| signal | Sinal que permite cancelar a operação |
| await fetch(...) | Aguarda uma resposta HTTP ou uma falha de rede |
| response.ok | Indica status entre 200 e 299 |
| throw new Error(...) | Interrompe o fluxo normal e informa falha |
| headers.get(...) | Lê um cabeçalho da resposta |
| onSnapshot?.(...) | Chama a função opcional se ela estiver presente |
| response.json() | Interpreta o corpo como JSON de forma assíncrona |

Uma Promise representa o resultado futuro de uma operação assíncrona. await suspende a continuação daquela função até a operação aguardada terminar; não significa que toda a página parou de funcionar.

fetch não rejeita automaticamente a Promise por qualquer status HTTP de erro. Um 404 pode resultar em uma resposta válida do ponto de vista da rede. Por isso verificamos response.ok explicitamente.

response.json() também pode falhar se o corpo não for JSON válido. Uma resposta 204 não tem corpo a interpretar.

### 23.1 Por que o sinal de cancelamento importa?

Se você pesquisa um deputado e imediatamente troca para outro, uma consulta antiga pode continuar em andamento. Cancelar trabalhos desnecessários economiza recursos e ajuda a evitar resultados antigos aparecendo no contexto errado.

Cancelar uma requisição no cliente não garante que o servidor tenha interrompido todo trabalho já iniciado. Essa é outra razão para limites no backend.

### 23.2 Por que a interface avisa quando usa uma réplica?

Uma resposta de contingência pode ser útil quando a fonte primária está indisponível. Mas o usuário precisa saber a data da cópia. O cabeçalho X-Observa-Data-Mode indica o modo replica, e X-Observa-Snapshot-At informa o instante da cópia conforme o contrato.

Não apresente uma cópia histórica como se fosse a resposta atual da fonte.

## 24. Cibersegurança aplicada: onde estão as fronteiras de confiança?

Até aqui você aprendeu a enviar e interpretar pedidos. Agora pense como alguém que protege o sistema.

~~~text
Usuário -> fronteira 1 -> API do ObservaBR -> fronteira 2 -> banco
Scout   -> fronteira 3 -> API institucional externa
Fonte   -> fronteira 4 -> parser -> armazenamento
~~~

Uma fronteira de confiança é um ponto em que dados ou comandos passam de uma entidade ou nível de privilégio para outro. O fato de existir uma fronteira não significa que toda ameaça esteja resolvida.

| Risco | Explicação simples | Controle que precisamos |
| --- | --- | --- |
| SSRF | O servidor é induzido a acessar um destino que não deveria | Destinos fixos/homologados, validação de IP e redirecionamentos |
| SQL Injection | Texto externo passa a alterar a lógica de uma consulta | Parâmetros SQL e opções permitidas |
| XSS | Conteúdo não confiável é interpretado como código no navegador | Escape, sanitização conforme contexto e CSP |
| BOLA/IDOR | Uma identidade acessa objetos sem autorização adequada | Verificação de autorização por objeto e serviço |
| DoS | Pedidos ou dados consomem recursos além da capacidade | Limites, timeout, controle de concorrência e orçamento |
| Vazamento de credenciais | Segredos são enviados ou registrados indevidamente | Separação de privilégios, segredos no servidor e logs minimizados |
| Dados adulterados | Conteúdo recebido é modificado ou mal interpretado | TLS, validação, proveniência e integridade |

### 24.1 SSRF em linguagem simples

Imagine um visitante dizendo ao funcionário da biblioteca: "Em vez de procurar um livro no catálogo autorizado, entre naquele depósito restrito e me traga os papéis."

Se o funcionário pudesse atender qualquer endereço, o visitante usaria as permissões do funcionário para alcançar lugares que não deveria.

Server-Side Request Forgery é um risco desse tipo. Um servidor pode ter acesso a destinos que um usuário externo não alcança.

O Scout não recebe URLs arbitrárias de visitantes como destino de sua coleta. O conector da Câmara usa origem fixa, valida parâmetros, resolve destinos e bloqueia faixas IPv4 não permitidas no caminho examinado. Redirecionamentos não são seguidos automaticamente nesse coletor. Proxy exige controles adicionais porque pode resolver o nome novamente.

Esses controles devem ser testados e revistos, especialmente ao adicionar fontes. Não são licença para testar infraestrutura alheia.

### 24.2 CORS não é autenticação

Um navegador aplica regras de origem para restringir certas leituras entre origens diferentes. Uma origem é composta por esquema, host e porta.

CORS permite ao servidor declarar quais origens podem ler determinadas respostas no navegador. Não substitui autenticação, autorização nem proteção contra CSRF. Programas fora do navegador não dependem da política CORS para realizar requisições.

Não desative a segurança do navegador quando receber uma mensagem de CORS. Investigue a origem, o endpoint e a política prevista.

O frontend e a API do ObservaBR são servidos pela mesma aplicação web no desenho principal; por isso a leitura com caminho relativo é natural.

### 24.3 O que significa "API pública"?

Significa que certas operações foram disponibilizadas para acesso público, não que o banco, os arquivos brutos e todas as operações administrativas estejam disponíveis para qualquer pessoa.

A publicação usa projeções de dados. O princípio do menor privilégio exige que cada serviço tenha somente as permissões necessárias.

Guarde essa regra: **não confie em uma entrada porque ela veio de uma API oficial; valide-a. Não confunda integridade, autenticidade, autorização e verdade.**

---

## 25. Laboratório 1 — observe uma API sem programar

**Objetivo:** observar status, cabeçalhos, JSON e parâmetros com uma única consulta pública opcional.

**Requisitos:** navegador. Não precisa instalar programas, autenticar-se ou acessar um banco.

1. Abra a [documentação oficial da Câmara](https://dadosabertos.camara.leg.br/swagger/api.html) e localize a operação GET /deputados. Leia o significado de itens e pagina.
2. Abra uma nova aba. Pressione F12 ou Ctrl+Shift+I e selecione Network (Rede).
3. Com a aba de rede aberta, navegue uma única vez para [uma consulta limitada a cinco deputados](https://dadosabertos.camara.leg.br/api/v2/deputados?itens=5&pagina=1).
4. Selecione a requisição correspondente ao endereço da API, não uma chamada de extensão do navegador.
5. Na área Headers, encontre Request URL, Request Method, Status Code e Content-Type da resposta.
6. Em Response ou Preview, procure dados, a primeira entrada e links.
7. Anote apenas campos públicos necessários e a data da observação. Não copie cabeçalhos de autenticação, cookies ou outras informações pessoais.

Se a fonte estiver indisponível, apresentar limite ou bloquear o acesso, não insista. Use a fixture da seção 11.2 e registre a indisponibilidade.

**Resultado esperado:** você consegue reconhecer o pedido e a resposta, independentemente de quais nomes retornem. O conjunto é dinâmico; não fornecemos números ou nomes esperados de produção.

### Ficha de investigação

| Pergunta | Minha resposta |
| --- | --- |
| Qual foi o host? | |
| Qual foi o método? | |
| Qual foi o status? | |
| Qual formato foi declarado? | |
| Quantos itens recebi? | |
| Existe rel next? | |
| Isso representa a lista completa? | |

O último item deve ser avaliado pelo contrato e pela paginação, não pelo número 5 isolado.

## 26. Laboratório 2 — descubra como a interface consulta o ObservaBR

**Objetivo:** distinguir a API da Câmara da API do ObservaBR.

1. Abra [ObservaBR](https://observabr.onrender.com).
2. Abra Network e selecione Fetch/XHR. Se o painel estiver vazio, realize uma consulta normal pelo diretório.
3. Localize uma requisição para /api/records.
4. Leia a URL e identifique kind, page e os demais filtros presentes.
5. Leia a resposta e procure items, total, page e pageSize.
6. Se houver acesso a uma evidência, abra a ficha normalmente e identifique a origem e a data disponível.
7. Anote se a resposta veio do domínio do ObservaBR ou da instituição de origem.

O serviço pode precisar despertar após inatividade, apresentar erro ou retornar resultados parciais. Não recarregue repetidamente. Se estiver indisponível, examine o código da seção 16.

**Conclusão esperada:** a requisição pública ao índice não é a mesma requisição que o Scout faz durante a coleta.

Não faça testes de carga, não tente modificar IDs em volume e não execute testes de ataque contra a produção.

## 27. Laboratório 3 — seu primeiro servidor HTTP, completamente local

Este exercício opcional usa Node.js 24, versão adotada no projeto. Você não precisa conhecer JavaScript ainda: copie e estude uma linha de cada vez.

Crie uma pasta separada do repositório, por exemplo universidade-http. Dentro dela, crie o arquivo servidor.mjs com o conteúdo abaixo.

~~~javascript
import { createServer } from 'node:http'

const registros = [
  { id: 123, nome: 'Pessoa Exemplo A' },
  { id: 456, nome: 'Pessoa Exemplo B' }
]

const servidor = createServer((req, res) => {
  if (req.method !== 'GET') {
    res.writeHead(405, {
      Allow: 'GET',
      'Content-Type': 'application/json'
    })
    res.end(JSON.stringify({ erro: 'Método não permitido' }))
    return
  }

  if (req.url !== '/deputados') {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ erro: 'Recurso não encontrado' }))
    return
  }

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ dados: registros, links: [] }))
})

servidor.listen(8765, '127.0.0.1', () => {
  console.log('Laboratório em http://127.0.0.1:8765/deputados')
})
~~~

Esse servidor é didático. Não utiliza banco, não consulta a Câmara, não possui autenticação e não deve ser publicado.

Por que 127.0.0.1? É o endereço de loopback IPv4, utilizado para limitar o laboratório à própria máquina. Por que HTTP sem TLS? Porque é um exercício local, com dados fictícios, sem transmissão externa ou segredo. Não reproduza esse modelo em produção.

### 27.1 Como executar

Abra o terminal na pasta criada:

~~~shell
node --version
node servidor.mjs
~~~

O primeiro comando mostra a versão instalada. O segundo executa o arquivo e mantém o servidor escutando. Se Node não estiver instalado, não modifique um computador corporativo sem permissão; utilize a alternativa de leitura.

Abra no navegador http://127.0.0.1:8765/deputados. Observe o JSON. Depois abra http://127.0.0.1:8765/inexistente para ver o erro 404.

No Windows PowerShell use curl.exe, evitando confusão com aliases. Em Linux/macOS use curl:

~~~powershell
curl.exe -i --max-time 5 http://127.0.0.1:8765/deputados
curl.exe -i --max-time 5 http://127.0.0.1:8765/inexistente
~~~

~~~shell
curl -i --max-time 5 http://127.0.0.1:8765/deputados
curl -i --max-time 5 http://127.0.0.1:8765/inexistente
~~~

-i inclui os cabeçalhos HTTP na saída; --max-time limita o tempo do comando. As requisições são somente ao seu servidor local.

Agora experimente POST apenas no laboratório local, para observar 405:

~~~shell
curl -i --max-time 5 -X POST http://127.0.0.1:8765/deputados
~~~

No Windows, substitua curl por curl.exe.

### 27.2 O que cada parte do servidor faz?

- import carrega createServer, uma função fornecida pelo Node.js.
- registros contém dados fictícios em memória.
- createServer define o que acontecerá quando um pedido chegar.
- req.method lê o método; req.url lê o alvo da requisição.
- res.writeHead define status e cabeçalhos.
- res.end encerra a resposta, enviando seu conteúdo.
- listen abre a porta 8765 somente no endereço local.

A verificação de req.url é propositalmente simples: uma query string diferente não é aceita por esse servidor. O Fastify real oferece roteamento e interpretação de parâmetros mais completos.

Encerre com Ctrl+C no terminal. Se a porta estiver ocupada, não interrompa processos desconhecidos: altere a porta do laboratório para outra livre e ajuste os comandos.

## 28. Laboratório 4 — aprenda a ser cliente do seu próprio servidor

Com o servidor local ainda em execução, abra outro terminal. Crie cliente.mjs na mesma pasta:

~~~javascript
const url = 'http://127.0.0.1:8765/deputados'

try {
  const resposta = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000)
  })

  console.log('Status:', resposta.status)

  if (!resposta.ok) {
    throw new Error('Resposta HTTP: ' + resposta.status)
  }

  const body = await resposta.json()

  if (!Array.isArray(body.dados) || !Array.isArray(body.links)) {
    throw new Error('Estrutura inválida')
  }

  for (const pessoa of body.dados) {
    console.log(pessoa.id, pessoa.nome)
  }
} catch (erro) {
  console.error('Falha de consulta:', erro.message)
}
~~~

Execute node cliente.mjs. Resultado esperado:

~~~text
Status: 200
123 Pessoa Exemplo A
456 Pessoa Exemplo B
~~~

### 28.1 Experimentos controlados

Altere somente o laboratório, nunca o projeto de produção.

| Experimento | Resultado esperado | Conceito |
| --- | --- | --- |
| Trocar /deputados por /inexistente no cliente | Status 404 e erro HTTP | response.ok |
| Parar o servidor e executar o cliente | Falha de conexão ou erro de rede | Não é um status HTTP |
| Restaurar servidor e cliente | Sucesso | Diagnóstico por camada |
| Trocar dados por um objeto no retorno do servidor | Erro de estrutura, mesmo com 200 | Contrato |
| Retornar a string 'isto não é JSON' no servidor | Erro de interpretação | Sintaxe |

Reinicie o servidor após alterações. Restaure os arquivos ao exemplo original. As mensagens exatas de erro variam por ambiente.

**Por que este exercício é importante?** Você acabou de reproduzir, de maneira pequena e controlada, a comunicação cliente-servidor que existe no ObservaBR. É uma miniatura didática, não uma implementação segura de uma API pública.

## 29. Laboratório 5 — leia o código real sem executar a coleta

Abra o GitHub no commit de referência e siga esta ordem:

| Arquivo | O que procurar |
| --- | --- |
| [Coletor Câmara](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/packages/collectors/camara/index.ts) | collectionUrl, download, parsePage |
| [API](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/apps/api/app.ts) | search, api.get('/api/records'), bind |
| [Interface](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/apps/web/src/ui.js) | read e response.ok |
| [Testes Câmara](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/tests/camara.test.ts) | URLs válidas, parâmetros recusados, fixtures |
| [Testes API](https://github.com/Meng0la/ObservaBR/blob/9cb692731e763b082230733b6461b09242b4d997/tests/api.test.ts) | Filtros inválidos, parâmetros SQL e CSV |

Use Ctrl+F para localizar os nomes. Não precisa compreender todos os imports agora.

No teste da Câmara, um nome com & é usado para conferir a construção segura de parâmetros. No teste da API, filtros inválidos devem receber 400 e valores são conferidos separadamente da estrutura SQL.

Se possuir um checkout isolado e as dependências aprovadas, os testes direcionados podem ser examinados e executados localmente conforme a documentação. Para o iniciante, a leitura já é suficiente nesta aula.

Não configure OBSERVABR_LIVE=1 nesta prática: esse modo habilita contratos externos ao vivo. Não utilize DATABASE_URL de produção, workflows, tarefas de coleta ou comandos de escrita.

## 30. Guia de diagnóstico: onde olhar quando a consulta falha?

| Sintoma | Primeira verificação | Próximo passo |
| --- | --- | --- |
| Site não abre | Rede, endereço, disponibilidade HTTP | Conferir serviço e logs autorizados |
| Nome não resolve | DNS e nome do domínio | Conferir configuração legítima da rede |
| Certificado inválido | Nome, data do computador, cadeia de confiança | Administrador responsável; não desativar TLS |
| GET devolve 400 | Parâmetros e contrato | Corrigir a solicitação |
| GET devolve 429 | Ritmo e Retry-After | Suspender ou reduzir consultas |
| GET devolve 503 | Disponibilidade do serviço | Registrar falha e aguardar política |
| Status 200, mas não há JSON | Content-Type e corpo | Verificar contrato ou erro intermediário |
| JSON válido, mas estrutura errada | Campos e tipos | Não publicar; encaminhar para validação |
| Lista vazia | Filtros, período e cobertura | Não concluir ausência de atividade |
| Gasto sem valor válido | Campos, competência e conciliação | Manter pendência, não substituir por zero |
| Interface mostra dado antigo | Datas e cabeçalhos de réplica | Conferir atualização e contexto |

Aprenda a formular a hipótese antes de alterar qualquer configuração. Um bom diagnóstico reduz o número de coisas desconhecidas, em vez de modificar tudo ao mesmo tempo.

---

## 31. Avaliação — responda antes de abrir o gabarito

1. Explique a diferença entre internet, web e HTTP usando a analogia da cidade.
2. Qual é a função do DNS? Ele garante a autenticidade do conteúdo?
3. O que HTTPS protege e o que não protege?
4. Qual a diferença entre cliente e servidor? O Scout desempenha qual papel perante a Câmara?
5. O que é uma API? Toda API utiliza HTTP?
6. Separe esquema, host, caminho e query da URL didática da seção 7.
7. Qual a diferença entre Accept e Content-Type?
8. O que significa GET ser seguro e idempotente?
9. Um servidor respondeu 200 com HTML quando esperávamos JSON. O coletor deve aceitar? Por quê?
10. Qual a diferença entre 400, 429 e 503?
11. O cliente excedeu o timeout. Isso significa que o servidor não processou a operação?
12. Qual é a diferença entre JSON válido e contrato válido?
13. Como acessar o nome da segunda pessoa do JSON da seção 11.2 em JavaScript?
14. Diferencie null, zero e lista vazia.
15. Por que um identificador do TSE não pode substituir automaticamente um ID da Câmara?
16. Qual a diferença entre paginação e checkpoint?
17. O processo recebeu a página 4, mas não confirmou a gravação. Qual página deve ser retomada?
18. Desenhe o fluxo da API oficial e da API do ObservaBR sem consultar a seção 15.
19. Por que search.parse e a função bind são controles diferentes?
20. Por que o coletor não aceita destinos arbitrários?
21. Por que fetch precisa verificar response.ok?
22. O que um hash comprova? Ele prova que um documento oficial é verdadeiro?
23. O índice retornou zero despesas. É possível afirmar que o parlamentar não gastou?
24. Cite dois motivos para não copiar chaves e cabeçalhos de autenticação em um relatório.

<details>
<summary>Gabarito comentado — abra apenas depois de responder</summary>

### Respostas 1 a 6: comunicação

1. Internet é a infraestrutura de redes, web é um serviço que usa a infraestrutura, e HTTP define regras para mensagens web. Uma rua não é um ônibus nem um conjunto de regras de trânsito.
2. DNS resolve nomes em informações como endereços IP. A resolução não comprova que o conteúdo é verdadeiro; TLS verifica a identidade do servidor conforme sua cadeia de confiança.
3. HTTPS protege a comunicação em trânsito e autentica o servidor quando a validação funciona. Não protege automaticamente o banco, arquivos salvos nem a veracidade do conteúdo.
4. Cliente inicia a comunicação; servidor recebe pedidos e oferece serviços. Scout é cliente da Câmara e pode ser escritor perante o banco por outro protocolo.
5. API é uma interface contratual para software. Bibliotecas também têm APIs; HTTP é apenas uma forma de disponibilizá-las.
6. Esquema https; host dadosabertos.camara.leg.br; caminho /api/v2/deputados/123/despesas; query ano=2025&itens=100&pagina=1. 123 é fictício.

### Respostas 7 a 12: HTTP e contratos

7. Accept indica preferência de resposta; Content-Type descreve a representação efetivamente enviada.
8. GET pretende consultar, não modificar o estado do recurso em nome do cliente. Repetir um GET mantém o efeito pretendido, embora o conteúdo possa mudar.
9. Não. O conector espera JSON e valida o tipo declarado e o corpo. HTTP 200 não é aprovação dos dados.
10. 400 indica pedido inválido: corrija. 429 indica limite: espere e reduza frequência. 503 indica indisponibilidade: investigue e aplique a política de recuperação.
11. Não. O cliente desistiu de esperar; a operação pode ter iniciado ou até terminado no servidor.
12. JSON válido respeita a sintaxe. Contrato válido também exige estrutura, tipos e valores conforme o esperado. {"dados":42} é JSON válido, mas não satisfaz o envelope de lista.

### Respostas 13 a 18: engenharia de dados

13. resposta.dados[1].nome. A segunda posição tem índice 1.
14. Null representa um campo nulo; zero é um valor; lista vazia indica ausência de entradas naquela resposta. As interpretações dependem do contrato e da cobertura.
15. Cada instituição mantém seu espaço de identificadores. A equivalência requer resolução de identidade sustentada por evidências.
16. Paginação divide respostas; checkpoint guarda o progresso confirmado do processo de coleta.
17. Página 4. Não avance com base apenas na recepção dos bytes.
18. Coleta: Scout -> Câmara -> Scout -> armazenamento. Consulta: navegador -> Fastify -> índice -> Fastify -> navegador. As duas podem ocorrer em momentos diferentes.

### Respostas 19 a 24: segurança e evidências

19. search.parse verifica forma e regras de entrada. bind separa valores da estrutura SQL. Um não substitui o outro nem substitui autorização.
20. Para impedir que a coleta use privilégios de rede para alcançar destinos indevidos e para respeitar contratos oficiais. Origem fixa, validação de destino e limites reduzem a superfície de SSRF.
21. fetch pode devolver uma resposta de erro HTTP sem rejeitar a Promise. Verificar response.ok distingue sucesso HTTP da simples chegada de uma resposta.
22. SHA-256 ajuda a verificar correspondência de bytes a uma referência confiável. Não certifica a verdade do documento nem a autoria por si só.
23. Não. Zero registros no recorte pode resultar de cobertura parcial, falha ou filtros. A afirmação deve respeitar a informação disponível.
24. Credenciais podem permitir acesso indevido e permanecer no histórico do relatório ou repositório. Registre somente metadados necessários e remova segredos.

</details>

## 32. Critérios de domínio: você já está pronto para a próxima aula?

Atribua a si mesmo um ponto por resposta correta e explicada com suas palavras. Uma resposta decorada não conta. O resultado é uma autoavaliação pedagógica, não uma certificação.

| Pontos | Interpretação |
| --- | --- |
| 0 a 11 | Releia as sessões 1 e 2 |
| 12 a 17 | Entendeu parte da comunicação; pratique com JSON e erros |
| 18 a 21 | Boa compreensão; revise as fronteiras e a evidência |
| 22 a 24 | Base suficiente, se conseguir realizar ou explicar o laboratório |

Além dos pontos, você deverá conseguir desenhar os dois fluxos, interpretar uma resposta e explicar por que um 200 não é prova de qualidade.

### Desafio final: ensine outra pessoa

Em cinco minutos, explique a uma pessoa que nunca programou:

> Quando procuro despesas no ObservaBR, como a informação chegou até minha tela e como posso saber de onde veio?

Use as palavras cliente, servidor, API, HTTPS, JSON, índice, paginação e evidência. Se precisar, desenhe a biblioteca e seus balcões.

### Glossário para consulta rápida

| Termo | Definição curta |
| --- | --- |
| API | Interface contratual para software |
| HTTP | Protocolo de comunicação de pedidos e respostas |
| HTTPS | HTTP protegido por TLS |
| Endpoint | Ponto de acesso a uma operação |
| Header | Metadado de uma mensagem |
| Body | Conteúdo de uma mensagem |
| JSON | Formato textual estruturado de dados |
| DNS | Sistema de nomes de domínio |
| Buffer | Representação de bytes em memória no Node.js |
| Timeout | Limite de espera de uma operação |
| Retry | Nova tentativa |
| Backoff | Estratégia de intervalo entre tentativas |
| Rate limit | Limite de frequência |
| Paginação | Divisão de uma coleção em respostas menores |
| Checkpoint | Ponto de progresso confirmado |
| Schema | Definição da estrutura e regras esperadas |
| SSRF | Requisição indevida realizada pelo servidor |
| Proveniência | Origem e histórico do dado |
| SHA-256 | Função hash criptográfica |
| Cobertura | Parcela conhecida do universo de dados |

### Referências e leituras complementares

- [Dados Abertos da Câmara — API e arquivos](https://dadosabertos.camara.leg.br/swagger/api.html).
- [RFC 9110 — semântica HTTP](https://www.rfc-editor.org/rfc/rfc9110).
- [RFC 8259 — formato JSON](https://www.rfc-editor.org/rfc/rfc8259).
- [MDN — Using the Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch).
- [Documentação interna da Câmara](../CAMARA.md).
- [Modelo de ameaças do ObservaBR](../THREAT_MODEL.md).
- [Fontes de enriquecimento](../ENRICHMENT_SOURCES.md).
- [Código de referência completo](https://github.com/Meng0la/ObservaBR/tree/9cb692731e763b082230733b6461b09242b4d997).

As referências técnicas foram consultadas durante a preparação da aula. Os exemplos fictícios foram produzidos para ensino. As verificações práticas da aplicação pública e os experimentos no computador do aluno não foram executados como parte da entrega documental; execute somente os laboratórios delimitados quando estiver estudando.

**Próxima aula:** JavaScript, TypeScript, Node.js e Fastify. Vamos aprender como o código representa valores, executa funções e espera por operações, usando os conceitos de comunicação adquiridos aqui.

[Voltar à grade curricular](README.md) · [Revisar Aula 01](aula-01-arquitetura.md)
