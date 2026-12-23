# Aula 01 — Arquitetura completa do ObservaBR

**Universidade ObservaBR | Fundamentos | Nível iniciante, com aprofundamento técnico**

**Referência do código:** [ba7ce8a9 — 23/12/2026](https://github.com/Meng0la/ObservaBR/tree/ba7ce8a9f1e52efc94ffb87b0eb69779db5d0229). Esta aula explica esse recorte. O código e a operação podem evoluir; ter código no Git não comprova que uma função esteja habilitada em produção.

**Tempo sugerido:** 2 a 3 horas, incluindo o laboratório. Divida em duas sessões se for seu primeiro contato com programação.

**Pré-requisitos:** saber navegar em um site e abrir arquivos de texto. Não é necessário saber programar, usar Linux, conhecer SQL ou entender política.

[Voltar à grade curricular](README.md)

---

## 1. O que você deverá conseguir explicar

Ao concluir a aula, você deverá ser capaz de:

- Desenhar a arquitetura do ObservaBR em uma folha, sem consultar a documentação.
- Explicar a diferença entre frontend, backend, API, banco de dados, coletor, armazenamento e infraestrutura.
- Seguir um registro da Câmara dos Deputados até a tela, identificando os arquivos envolvidos.
- Distinguir o caminho de coleta (escrita) do caminho de consulta (leitura).
- Explicar por que usamos PostgreSQL, Node.js, Vite, Fastify, Render, R2 e GitHub Actions.
- Identificar onde investigar uma falha sem sair modificando componentes.
- Distinguir fato documentado, integridade, cobertura e veracidade.

O objetivo não é decorar nomes de tecnologias. É formar um modelo mental: uma representação simples, mas correta, de como as peças se comunicam.

## 2. Antes de falar de computadores: imagine uma biblioteca

Imagine que uma cidade criou uma biblioteca onde qualquer cidadão pode investigar o que seus representantes fizeram. Os documentos estão espalhados em vários prédios públicos.

Para funcionar, a biblioteca precisa de pessoas e estruturas diferentes:

| Na biblioteca | No ObservaBR |
| --- | --- |
| Órgãos que produzem documentos | Fontes públicas, inicialmente a Câmara |
| Funcionário que busca documentos | Scout e coletores |
| Mesa de conferência e organização | Validação, transformação e Intelligence |
| Catálogo de fichas numeradas | PostgreSQL |
| Arquivo de caixas com documentos | Armazenamento de objetos, como R2 |
| Balcão de atendimento | API Fastify |
| Salão onde o cidadão pesquisa | Frontend |
| Prédio onde o serviço funciona | Render |
| Planta e histórico das reformas | Git e GitHub |
| Relógio e lista de tarefas dos funcionários | GitHub Actions e filas |

Uma pessoa entra e pergunta: "Quero ver as despesas deste deputado em 2025". O atendente não precisa correr até todos os prédios públicos. Ele consulta o catálogo já organizado e entrega as referências disponíveis.

**Esta separação é a ideia central da arquitetura.**

A analogia tem limites: o PostgreSQL também pode guardar bytes brutos; R2 não é necessariamente a fonte de todas as consultas; e o Scout não é uma pessoa que entende a verdade de um documento. Ele executa regras escritas por desenvolvedores.

### 2.1 O que é arquitetura?

Arquitetura de software é a organização das responsabilidades, das conexões e dos limites de um sistema. Ela responde quem faz o quê, onde o código é executado, como a informação atravessa o sistema e o que acontece se algo falhar.

Um sistema pode ter milhares de linhas e uma arquitetura simples. Também pode ter poucas linhas e uma arquitetura confusa. Complexidade não se mede apenas pela quantidade de arquivos.

## 3. O mapa que você deve memorizar

O fluxo abaixo representa responsabilidades, não uma promessa de que todos os recursos estão operacionais.

~~~mermaid
flowchart TD
    A["Câmara: fonte oficial"] -->|HTTPS e JSON| B["Scout: coleta e validação"]
    C["GitHub Actions: agendamento condicionado"] --> B
    B -->|Escrita controlada| D["PostgreSQL / Supabase"]
    B -.->|Fluxos específicos e pilotos| E["Cloudflare R2 privado"]
    F["Conectores externos / OCR / monitor"] -.->|Triagem privada e revisão| G["Intelligence experimental"]
    D -->|Consulta parametrizada| H["API Fastify no Render"]
    E -.->|Leituras específicas, se habilitadas| H
    H -->|JSON e arquivos do site| I["Navegador: frontend Vite"]
    I -->|Requisição de consulta| H
    J["GitHub: código versionado"] -->|Build e deploy autorizado| H
~~~

Se o seu leitor Markdown não exibir Mermaid, use esta representação:

~~~text
COLETA:    fonte oficial -> coletor -> validação -> banco
CONSULTA:  navegador -> API -> banco -> API -> navegador
OPERAÇÃO:  GitHub Actions -> Scout; GitHub -> build -> Render
PILOTOS:   fontes externas -> triagem/revisão privada
ARQUIVO:   R2 privado, conforme o fluxo homologado
~~~

A seta pontilhada identifica uma integração condicionada, experimental ou específica, e não um caminho universal de todos os registros.

### 3.1 Quatro perguntas fundamentais

- Quem produz a informação? A instituição de origem, não o ObservaBR.
- Quem organiza a informação? Os coletores e os componentes de processamento.
- Quem autoriza e entrega a consulta? A API, sujeita a seus contratos e permissões.
- Quem apresenta a informação? O navegador do usuário.

## 4. A arquitetura é um monólito modular

Um **monólito** é uma aplicação cujas funções principais são mantidas como uma unidade de software. **Modular** significa que as responsabilidades estão organizadas em partes separadas do código.

No ObservaBR, a API e o frontend compilado são servidos pelo mesmo serviço web. O Scout pode executar em um processo separado. Há também tarefas de automação e ferramentas privadas. Assim, monólito modular não significa um único processo para tudo, nem significa que o banco está embutido no servidor.

### Conceitos que não são sinônimos

| Termo | Definição simples | Exemplo |
| --- | --- | --- |
| Módulo | Parte do código com responsabilidade delimitada | packages/scout/evidence.ts |
| Processo | Programa em execução com memória e ciclo de vida próprios | node apps/api/index.ts |
| Serviço | Capacidade disponibilizada a outros componentes | API HTTP |
| Servidor | Ambiente que executa ou atende programas | Serviço web hospedado no Render |
| Dependência | Componente utilizado por outro | Biblioteca pg |
| Repositório | Histórico versionado de arquivos | GitHub/Meng0la/ObservaBR |

Por que não iniciar com dezenas de microsserviços? Cada serviço adicional exige comunicação, autenticação, logs, implantação, recuperação e monitoramento. A separação em processos e módulos já permite isolar responsabilidades importantes. A evolução deve ser baseada em evidências de necessidade, não na aparência de sofisticação.

Exemplo: processamento de PDFs não confiáveis pode justificar isolamento adicional. Mas trocar o PostgreSQL por um banco de grafos apenas porque existe um diagrama de conexões não é automaticamente necessário.

## 5. O mapa do repositório

Abra o [repositório no commit desta aula](https://github.com/Meng0la/ObservaBR/tree/ba7ce8a9f1e52efc94ffb87b0eb69779db5d0229). Não tente entender tudo de uma vez.

~~~text
ObservaBR/
  apps/
    web/                    Interface e testes de navegador
    api/                    Servidor HTTP, rotas e leitura
    worker/                 Processo consumidor do Scout
  packages/
    collectors/camara/      Contratos e coleta da Câmara
    database/               Conexão e operações de banco
    scout/                  Persistência, filas e evidências
    intelligence/           Descoberta, triagem e identidade
    security/               Minimização de respostas públicas
  scripts/
    intelligence/           Ferramentas privadas de homologação
    documents/ocr/          Processamento OCR separado
    storage/                Ferramentas de armazenamento
  supabase/migrations/      Evolução versionada do banco
  .github/workflows/        Automação e verificações
  tests/                    Testes de aplicação e integração
  docs/                     Decisões, limites e continuidade
  package.json              Dependências e comandos
  Dockerfile                Construção da imagem do serviço
  render.yaml               Referência de implantação
~~~

Leia primeiro os arquivos abaixo, nesta ordem:

| Arquivo | Pergunta que responde |
| --- | --- |
| [package.json](../../package.json) | Quais tecnologias e comandos existem? |
| [apps/api/index.ts](../../apps/api/index.ts) | Como o servidor começa a funcionar? |
| [apps/api/app.ts](../../apps/api/app.ts) | Quais rotas são oferecidas ao navegador? |
| [apps/web/src/connections.js](../../apps/web/src/connections.js) | Como a tela de conexões consulta os dados? |
| [packages/database/index.ts](../../packages/database/index.ts) | Como o servidor conversa com o PostgreSQL? |
| [apps/worker/index.ts](../../apps/worker/index.ts) | Como a coleta e o enriquecimento são coordenados? |
| [packages/scout/store.ts](../../packages/scout/store.ts) | Como uma página é persistida? |
| [packages/scout/evidence.ts](../../packages/scout/evidence.ts) | Como são registradas as evidências? |
| [docs/PROJECT_STATE.md](../PROJECT_STATE.md) | O que foi feito, testado e o que falta? |

Esses links são relativos à revisão que estiver aberta no GitHub; para reproduzir os trechos desta aula, use o commit indicado no início.

## 6. Entendendo a camada visível: frontend

Frontend é o código que roda no navegador e permite a interação com o sistema.

- **HTML:** estrutura da página. Pense nas paredes e divisões da biblioteca.
- **CSS:** aparência, organização, cores e tamanhos. Pense na sinalização e na disposição dos móveis.
- **JavaScript:** comportamento. Pense nos botões, nos filtros e nas ações do atendente.
- **Vite:** ferramenta de desenvolvimento e construção. Agrupa e prepara os arquivos para serem entregues ao navegador.

O Vite não é o banco nem o servidor de API. Neste projeto, o frontend é desenvolvido em JavaScript nativo, HTML e CSS, usando módulos ES. Não é necessário aprender React para entender essa interface.

No desenvolvimento, [apps/web/vite.config.js](../../apps/web/vite.config.js) encaminha requisições de /api para uma API configurada, por padrão em http://127.0.0.1:3000. Em produção, Fastify pode entregar tanto o build estático quanto as rotas da API.

Por que usar o Vite? Para ter ferramentas de desenvolvimento, tratamento de dependências e geração de arquivos de distribuição sem implementar manualmente todo o processo de build.

Por que carregar módulos sob demanda? Mapas, gráficos e outros componentes podem ser grandes. Carregar apenas quando necessários reduz trabalho inicial do navegador. O projeto ainda possui avisos de chunks grandes: isso é um ponto de melhoria, não uma falha automaticamente fatal.

## 7. O backend: o balcão que atende pedidos

O backend é o código que roda do lado servidor. Ele recebe pedidos, aplica regras, conversa com o banco e devolve respostas.

### 7.1 Node.js, TypeScript e Fastify

Node.js é um ambiente de execução de JavaScript fora do navegador. TypeScript acrescenta tipos ao código, ajudando a detectar incompatibilidades durante o desenvolvimento. No recorte desta aula, o projeto declara Node 24 e executa arquivos TypeScript diretamente por meio de Node compatível; o comando typecheck usa o TypeScript para verificar tipos.

Fastify é o framework HTTP utilizado para registrar rotas, processar requisições e enviar respostas. O projeto também usa Zod para validação, Helmet para cabeçalhos de segurança e mecanismos de rate limiting. Tipagem não substitui validação de entrada: a informação enviada pelo navegador ainda pode ser inválida ou hostil.

### 7.2 O que é uma API?

API significa Application Programming Interface. Aqui estamos falando principalmente de uma API HTTP: um contrato de comunicação entre programas.

Imagine que o menu de um restaurante informa quais pedidos o cliente pode fazer. A cozinha pode possuir equipamentos complexos, mas o cliente pede algo pelo menu. Uma rota de API define uma entrada reconhecida pelo sistema, e a resposta tem um formato previsto.

Exemplo didático, baseado na rota existente:

~~~text
GET /api/records?kind=expense&owner=160508
~~~

- GET: método HTTP utilizado para leitura.
- /api/records: caminho da rota.
- kind=expense: pede registros de despesas.
- owner=160508: restringe a consulta ao identificador utilizado no índice.

A existência de um ID e da rota não garante que haja despesas no recorte. O retorno pode ser vazio ou a consulta pode falhar.

A resposta possui itens e total. A API consulta páginas de até 25 registros, como pode ser observado em [apps/api/app.ts](../../apps/api/app.ts). Paginar evita transferir todo o acervo em uma requisição.

Exemplo de estrutura JSON fictícia e reduzida (não é uma resposta capturada):

~~~json
{
  "total": 1,
  "items": [
    {
      "kind": "expense",
      "id": "exemplo-001",
      "owner": "160508",
      "title": "Despesa demonstrativa"
    }
  ]
}
~~~

JSON é um formato textual para representar objetos, números, listas e outros valores. Ele não é a API: é um dos formatos que uma API pode entregar.

### 7.3 Como o servidor inicia de verdade

Em [apps/api/index.ts](../../apps/api/index.ts), o código chama database(), cria leitores auxiliares, monta a aplicação Fastify e executa server.listen() na porta configurada por PORT ou 3000.

Em [apps/api/app.ts](../../apps/api/app.ts), a rota /api/records é registrada com api.get(). O código constrói os filtros, usa valores parametrizados para consultar records e retorna os resultados delimitados. O mesmo arquivo registra a entrega de arquivos estáticos quando o diretório de build existe.

O servidor não deveria confiar em uma consulta SQL escrita pelo visitante. Ele decide a estrutura da consulta e recebe valores validados. Parametrização reduz o risco de SQL injection.

## 8. PostgreSQL e Supabase: a memória do sistema

Um banco de dados relacional organiza informações em tabelas e permite buscar relações entre elas.

Imagine uma planilha de representantes e outra de despesas. A coluna de identificação permite consultar quais despesas pertencem a determinado representante sem depender do nome digitado.

PostgreSQL é o sistema gerenciador de banco. Supabase é a plataforma utilizada para hospedar e administrar o PostgreSQL do projeto. Não são dois bancos separados.

No ObservaBR, o esquema privado observabr inclui estruturas como:

| Estrutura | Responsabilidade |
| --- | --- |
| records | Projeções de registros que podem ser consultados |
| source_documents | Bytes de origem preservados com hash |
| api_snapshots | Snapshots e metadados de recursos da API |
| data_revisions | Histórico de alterações |
| collection_jobs | Fila e progresso de tarefas |
| collection_cycles / collection_receipts | Controle e comprovação de ciclos de coleta |

Uma projeção é a representação selecionada de um documento para um propósito específico. Ela pode omitir campos privados e conservar os campos necessários à publicação.

Por que PostgreSQL? Precisamos relacionar registros por identificador, executar filtros, preservar consistência e controlar acessos. O banco suporta JSONB para campos flexíveis e NUMERIC para valores monetários sem os erros típicos de arredondamento de ponto flutuante. Também fornece índices e pesquisa textual; ainda não há necessidade comprovada de substituir o banco por outro apenas para fazer pesquisa ou grafos.

### 8.1 Identidade não é nome

Dois deputados ou pessoas podem ter nomes iguais. Por isso, os identificadores institucionais são fundamentais. O nome ajuda a encontrar candidatos à identificação; não comprova identidade.

O registro de uma despesa e o registro de um deputado podem compartilhar um identificador de titular, mas isso não significa que qualquer documento com aquele nome pertença à mesma pessoa.

### 8.2 Conexão e transação

Em [packages/database/index.ts](../../packages/database/index.ts), database() cria um pool de conexões PostgreSQL, exige DATABASE_URL e valida requisitos TLS para conexões remotas. Pool é um conjunto reutilizável de conexões, evitando abrir uma nova a cada operação.

O mesmo arquivo define transaction(), que executa BEGIN, COMMIT ou ROLLBACK.

Imagine depositar uma ficha no catálogo e guardar o documento na caixa. Se guardar apenas a ficha e perder o documento, o catálogo ficará inconsistente. Uma transação permite que operações relacionadas no banco sejam confirmadas juntas ou desfeitas em caso de falha. Não é, porém, uma transação distribuída automática com serviços externos como R2.

As migrations em [supabase/migrations](../../supabase/migrations) são arquivos versionados que descrevem mudanças na estrutura do banco. Não são backups dos dados.

## 9. O Scout: a equipe de coleta

O Scout é um conjunto de componentes do próprio ObservaBR, não um produto contratado. Ele executa coleta e enriquecimento, registra progresso e aplica regras de persistência.

Uma **fonte** é onde o dado nasce ou é publicado. Um **coletor** é código que sabe consultar uma fonte específica. Uma **fila** registra tarefas para processamento. Um **worker** é o processo que consome tarefas.

### 9.1 Uma página de despesas, do começo ao fim

1. Uma tarefa de coleta identifica o tipo de registro e o recorte.
2. O coletor da Câmara consulta o recurso autorizado por HTTPS.
3. A resposta é validada e convertida em registros do formato interno.
4. O Scout calcula SHA-256 dos bytes e registra o snapshot.
5. A projeção pública passa pelo mecanismo de minimização de dados.
6. Os registros e o progresso da página são gravados no banco, conforme as regras do ciclo.
7. Se houver próxima página, o checkpoint registra o ponto de continuação.

Este é o caminho relacional de persistência observado em [packages/scout/store.ts](../../packages/scout/store.ts). Fluxos R2-only e pilotos possuem regras próprias e não devem ser tratados como se gravassem automaticamente no índice.

### 9.2 Por que existem tantas regras?

Suponha que uma coleta tenha 500 páginas. Se parar na página 400, reiniciar sempre na primeira página desperdiçaria requisições. O checkpoint permite retomar. A idempotência procura garantir que repetir a mesma operação não crie efeitos duplicados indevidos. O retry permite uma nova tentativa após falha transitória, dentro de limites. O lock evita que consumidores concorrentes disputem a mesma fila.

Em [apps/worker/index.ts](../../apps/worker/index.ts), o processo tenta obter um advisory lock PostgreSQL antes de trabalhar. Esse lock é uma coordenação entre processos; não criptografa dados.

O worker possui modos diferentes, como processamento de enriquecimento em lote. Não execute esses modos para aprender a aula: eles podem gravar dados quando configurados com credenciais reais.

### 9.3 A palavra ETL

ETL significa Extract, Transform, Load: extrair, transformar e carregar. No exemplo, extrair é ler a Câmara; transformar é validar e organizar; carregar é persistir. Evidência, revisão e checkpoint acrescentam garantias específicas do projeto. A Aula 06 aprofundará esse tema.

## 10. Cloudflare R2: arquivo de objetos

Imagine um arquivo com caixas numeradas. Um objeto é um conjunto de bytes acompanhado de uma chave e metadados. O armazenamento de objetos é adequado a arquivos e grandes conteúdos que não exigem consultas relacionais diretamente sobre cada campo.

O R2 é a alternativa utilizada pelo projeto em fluxos de arquivo privado, réplicas e pilotos. PostgreSQL mantém o índice consultável, e o código também possui caminhos de leitura auxiliares específicos. Não é correto afirmar que todo documento do ObservaBR está no R2, que toda coleta de R2 foi publicada, ou que a API sempre lê de lá.

Por que não guardar tudo no R2? Um objeto não substitui de maneira direta as consultas SQL, transações e relacionamentos do PostgreSQL. Por que não guardar tudo no PostgreSQL? Grandes arquivos podem consumir armazenamento e aumentar a pressão sobre o banco. A decisão deve considerar volume, custo, recuperação, privacidade e integridade.

Um objeto armazenado não é necessariamente um backup recuperável. Backup exige cópia protegida, retenção e teste de restauração. Veja [estratégia de armazenamento](../STORAGE_STRATEGY.md) e [backup e recuperação](../BACKUP_RECOVERY.md). A Aula 07 aprofundará as diferenças.

## 11. Git, GitHub, Docker, Render e GitHub Actions

Essas tecnologias se relacionam, mas não são a mesma coisa.

| Tecnologia | Função | Motivo |
| --- | --- | --- |
| Git | Versiona alterações de arquivos | Permite comparar, revisar e voltar a revisões |
| GitHub | Hospeda o repositório e facilita colaboração | Pull requests, histórico e automação |
| Docker | Empacota ambiente e aplicação em uma imagem | Reduz diferenças entre ambientes e delimita dependências |
| Render | Executa o serviço web em infraestrutura hospedada | Permite acesso sem manter o computador pessoal ligado |
| GitHub Actions | Executa jobs definidos em workflows YAML | Automatiza verificações e tarefas de coleta |

Build é a preparação do artefato; deploy é a disponibilização de uma versão em um ambiente; runtime é o período em que o programa está executando. Um commit pode existir sem deploy. Um deploy pode existir sem coleta habilitada. Uma coleta bem-sucedida pode terminar sem promoção de todos os dados ao índice público.

O [Dockerfile](../../Dockerfile) prepara dependências, executa o build do frontend e define a execução de node apps/api/index.ts, com usuário não root. O [render.yaml](../../render.yaml) descreve o serviço de referência e a rota /api/health.

Os workflows [collection.yml](../../.github/workflows/collection.yml) e [scout.yml](../../.github/workflows/scout.yml) possuem horários e condições de execução. Cron é uma expressão de agendamento. A presença de cron no arquivo não prova que a execução está ativa: há condições, variáveis, limites e resultados reais que devem ser conferidos. Não confunda GitHub Actions com um servidor permanentemente executando o Scout.

## 12. Intelligence e os módulos investigativos

O ObservaBR está evoluindo da consulta legislativa para inteligência de fontes abertas (OSINT). Isso significa localizar e contextualizar informações publicamente acessíveis relevantes à atuação pública.

| Componente | O que faz ou pretende fazer | Situação no recorte |
| --- | --- | --- |
| Acervo e Timeline | Organizam registros e acontecimentos | Primeira versão no índice existente |
| Conexões / Graph | Apresentam relações e caminhos de consulta | Interface implementada; aba Conexões organizada por despesas, votos e propostas |
| Radar | Apresenta regras de conferência de despesas | Primeiras regras, não detecção automática de crimes |
| Workspace | Coleções, anotações e exportação | Primeira versão local à sessão, sem sincronização |
| Discovery OSINT | Planeja buscas e triagem documental | Preparação offline e pilotos limitados |
| OCR | Extrai texto de imagem | Reconhecimento em português testado em PDF sintético; isolamento pendente |
| Novas fontes | TCU, PNCP e ALMG | Consultas experimentais, sem publicação massiva |
| Monitor / Social | Acompanha manifestações públicas | Piloto privado de discursos, sem cron social amplo |
| RAG | Recupera evidências para fundamentar respostas geradas | Planejado, não operacional |

Em 23/12, a validação registrou 513 IDs oficiais em uma base isolada. A leitura anterior do índice publicado continha 515 IDs, sendo 512 em comum. A diferença deve ser investigada por contexto e identidade, não corrigida apagando registros. O piloto anterior mediu 277 associações de proposições e votos a 160 identificadores distintos. Não verificou independentemente todos os vínculos nem abriu os originais.

Por que um acervo documental é mais difícil que uma busca por nome? Um resultado de pesquisa pode ser repetido, desatualizado, referir-se a um homônimo ou apresentar uma alegação sem decisão. OCR pode errar caracteres. Uma menção não comprova participação, responsabilidade ou irregularidade. Casos ambíguos precisam de revisão. O sistema deve separar evidência, associação e interpretação.

Leitura de aprofundamento: [relatório de validação Intelligence](../INTELLIGENCE_VALIDATION_2.md), [piloto documental](../INTELLIGENCE_PILOT.md) e [registro de fontes](../OSINT_SOURCE_REGISTRY.md).

## 13. Segurança: onde estão os limites de confiança?

Um limite de confiança é uma fronteira onde os dados ou permissões mudam de contexto. O navegador é controlado pelo visitante, fontes externas são independentes, e o banco guarda recursos que não podem ser expostos integralmente.

~~~text
Público                 Backend controlado          Dados restritos
Navegador -- HTTPS --> API de leitura -----------> PostgreSQL
Fonte externa -------> Coletor de escrita -------> Bruto / evidências
                       | revisão e minimização |
                       +---- projeção pública ----+
~~~

### 13.1 Conceitos fundamentais

| Conceito | Explicação | Por que existe |
| --- | --- | --- |
| Confidencialidade | Impedir acesso indevido | Proteger segredos e dados não publicáveis |
| Integridade | Detectar ou impedir alteração indevida | Preservar evidências |
| Disponibilidade | Manter serviço acessível | Permitir fiscalização contínua |
| TLS | Proteção e autenticação do canal conforme configuração | Reduzir interceptação e adulteração em trânsito |
| RLS | Políticas de acesso por linha no PostgreSQL | Restringir acesso de acordo com o papel |
| Menor privilégio | Cada serviço recebe somente permissões necessárias | Reduzir impacto de comprometimento |
| Validação | Verificar entradas e formatos | Rejeitar entradas inválidas ou hostis |
| Rate limiting | Limitar frequência de requisições | Reduzir abuso e saturação |

O desenho separa credenciais de leitura e escrita, mas a efetividade depende dos privilégios reais, das políticas e da configuração. RLS não substitui autenticação, autorização na API ou a revisão de funções privilegiadas.

### 13.2 Hash não é criptografia de sigilo

SHA-256 produz um resumo de 256 bits, comumente escrito em 64 caracteres hexadecimais. Alterar bytes altera, com probabilidade extremamente alta, o resumo.

Em [packages/scout/evidence.ts](../../packages/scout/evidence.ts), encontra-se:

~~~typescript
const sha=createHash('sha256').update(document.raw).digest('hex')
~~~

O hash é calculado sobre document.raw, isto é, os bytes da resposta, e não sobre uma opinião sobre seu conteúdo. Uma comparação com um hash de referência confiável ajuda a verificar se os bytes são os mesmos. Se um atacante puder substituir tanto o documento quanto o hash, a comparação isolada não garante autenticidade. Hash não esconde informações e não prova que a fonte falou a verdade.

O mesmo componente chama publicResponse() após interpretar JSON. Portanto, não devemos enviar um PDF binário para essa função esperando que ela execute OCR. Há ferramentas separadas para outros formatos.

### 13.3 Proveniência e revisão

Proveniência responde de onde veio o registro, quando foi coletado, que campo o sustenta e qual versão está sendo utilizada. A projeção pública pode ter supressões. Preservar origem e contexto permite verificar o que foi publicado sem divulgar dados privados desnecessários.

A [política permanente](../../AGENTS.md) exige referências, presunção de inocência, minimização e critérios uniformes. O [modelo de ameaças](../THREAT_MODEL.md) é a referência para aprofundamento. Este curso não autoriza invasões, buscas de dados privados, bypass de autenticação ou testes ativos contra terceiros.

## 14. Jornada completa: o cidadão abre a aba Conexões

Agora siga um caminho real de código.

**Cenário:** um cidadão abre o perfil institucional 160508, utilizado nos testes documentados, e escolhe despesas. Não faremos afirmações sobre a pessoa ou valores reais.

~~~mermaid
sequenceDiagram
    actor C as Cidadão
    participant W as Navegador
    participant A as Fastify
    participant P as PostgreSQL
    C->>W: Abre Conexões
    W->>A: GET /api/records?owner=160508&kind=expense
    A->>P: Consulta parametrizada e paginada
    P-->>A: Registros e total do índice
    A-->>W: JSON
    W-->>C: Lista e acesso à evidência
~~~

O diagrama mostra uma categoria; na implementação atual são iniciadas três consultas independentes (despesas, votos e propostas), com estado de erro separado e cache local da tela. O voto nominal também pode pedir contexto da votação.

Abra [connections.js](../../apps/web/src/connections.js) e procure a função load(kind). O trecho real é:

~~~javascript
query.set('owner',person.id)
query.set('kind',kind)
if(kind==='ballot')query.set('includeVoting','1')
~~~

Em seguida, o código chama read('/api/records?'+query, ...), recebe itens e verifica tipo e evidência. A função hasEvidence é importada de [archive.js](../../apps/web/src/archive.js). A interface não consulta diretamente o PostgreSQL e não precisa ter a senha do banco.

Abra [app.ts](../../apps/api/app.ts), procure api.get('/api/records' e localize a consulta com limit 25. É o elo entre a requisição recebida e a página devolvida.

Agora imagine uma despesa fictícia de R$ 150,00. Antes de aparecer nessa tela, ela precisaria existir no índice ou em um caminho de leitura autorizado. A fonte, o titular, o período, a referência e o hash são diferentes da forma como a interface formata o valor. Não altere o número na interface para corrigir a origem: investigue primeiro qual camada produziu a divergência.

## 15. Quando algo falha, onde investigar?

Um engenheiro não tenta corrigir tudo ao mesmo tempo. Primeiro delimita a falha, registra o sintoma e faz hipóteses verificáveis.

| Sintoma | Primeira hipótese a conferir | Não concluir precipitadamente |
| --- | --- | --- |
| Site não abre | Disponibilidade do serviço, rede ou inicialização | Banco destruído |
| Página abre, consulta retorna 503 | API, banco, timeout ou capacidade | O deputado não tem registros |
| Consulta retorna lista vazia | Filtros, titular, período, cobertura | Não houve gasto ou atividade |
| Dado novo não aparece | Coleta, checkpoint, projeção ou promoção do índice | Fonte oficial não publicou |
| Dois valores para um documento | Identidade, competência, revisões, estorno ou conciliação | Fraude |
| Documento não é associado | Identidade, formato, OCR ou revisão | O nome não existe no documento |
| Deploy foi bem-sucedido | Testar saúde e função específica | Todas as integrações estão operacionais |

Os códigos HTTP são pistas: 200 indica sucesso daquela requisição; 400 geralmente indica entrada inválida; 429 indica limite de frequência; 503 indica indisponibilidade. Nenhum deles, sozinho, certifica toda a plataforma.

O endpoint /api/health testa a disponibilidade básica por uma consulta select 1. Um retorno ok não mede a completude do acervo, a validade de todos os documentos ou a qualidade de OCR.

## 16. Laboratório 01 — aprenda investigando o próprio código

**Este laboratório é de leitura.** Não precisa instalar dependências, fornecer senha, executar migrations, iniciar worker, criar tabelas ou alterar produção. Os comandos opcionais são consultas públicas pontuais.

### Parte A — desenhe

Em uma folha, escreva sete caixas: fonte, Scout, banco, API, navegador, GitHub Actions e Render. Desenhe o caminho de coleta e o caminho de consulta com cores diferentes. Acrescente R2 como armazenamento específico e Intelligence como triagem em expansão.

**Resultado esperado:** não coloque o navegador gravando diretamente no banco nem o R2 como etapa obrigatória de todas as consultas.

### Parte B — leia o código

1. Abra package.json. Identifique o comando que inicia o servidor e o comando que inicia o worker.
2. Abra apps/api/index.ts. Localize database() e server.listen().
3. Abra apps/web/src/connections.js. Localize query.set('owner',person.id).
4. Abra apps/api/app.ts. Localize /api/records e a paginação.
5. Abra packages/scout/store.ts. Localize transaction() e collection_jobs.
6. Abra packages/scout/evidence.ts. Localize createHash('sha256').

Escreva para cada trecho: o que entra, o que sai, quem é responsável e o que pode dar errado. Não precisa entender toda a sintaxe. O objetivo é reconhecer responsabilidades.

### Parte C — observe uma requisição no navegador

Abra https://observabr.onrender.com e use F12 (Ferramentas do desenvolvedor), aba Network/Rede. Filtre por Fetch/XHR. Entre em um perfil público e abra Conexões uma vez.

Procure uma requisição /api/records e anote:

- Método HTTP, caminho e parâmetros.
- Status da resposta.
- Tipo de registro pedido.
- Diferença entre total e quantidade de itens na página.

Não compartilhe cabeçalhos, cookies ou tokens; não exporte HAR com dados de sessão. Se o serviço não estiver acessível, faça a parte B e use o exemplo JSON da aula.

### Parte D — consulta opcional no terminal

No PowerShell do Windows:

~~~powershell
Invoke-RestMethod -Uri "https://observabr.onrender.com/api/health" -TimeoutSec 60
~~~

No Linux/macOS:

~~~bash
curl --max-time 60 -i https://observabr.onrender.com/api/health
~~~

Escolha apenas o comando correspondente ao seu sistema. A resposta esperada, quando saudável, contém status ok. Em caso de falha, registre o erro sem executar requisições repetidas ou aumentar carga. Estes comandos são somente leitura e não exigem credenciais.

### Entrega do aluno

Produza um arquivo de anotações privado com seu desenho, a rota observada, o significado de cada tecnologia e uma explicação de 10 linhas do caminho de um registro. Se desejar contribuir com a documentação pública, retire quaisquer dados privados antes de abrir um PR.

## 17. Erros comuns de iniciantes

- Confundir o site com o sistema inteiro: a interface é uma parte do sistema.
- Confundir Supabase com R2: consulta relacional e armazenamento de objetos têm finalidades distintas.
- Pensar que TypeScript impede toda entrada inválida: tipos não substituem validação em runtime.
- Achar que o cron garante atualização: o job pode estar desabilitado, falhar ou não publicar registros.
- Pensar que SHA-256 prova a verdade: ele verifica integridade em relação a uma referência.
- Pensar que todo código integrado está ativo: ferramentas privadas e pilotos podem permanecer desativados.
- Confundir uma conexão em grafo com prova de irregularidade: a relação precisa de contexto.
- Tentar corrigir um sintoma sem investigar a camada responsável.

## 18. Avaliação — responda sem consultar o texto

1. Qual a diferença entre frontend e backend?
2. Por que a API não entrega as credenciais do PostgreSQL ao navegador?
3. O que acontece quando o cidadão abre uma lista de despesas?
4. O que acontece se uma coleta falhar na página 400?
5. Por que usamos identificadores oficiais em vez de nomes como chave?
6. Qual a diferença entre PostgreSQL e Supabase?
7. Por que não substituir PostgreSQL por R2?
8. O que o SHA-256 comprova e o que não comprova?
9. O que diferencia um commit de um deploy?
10. Por que uma API saudável não comprova cobertura completa?
11. Por que um piloto OCR não equivale a processamento nacional em produção?
12. Um documento menciona o nome de um deputado. Podemos afirmar que ele é parte do assunto? Justifique.

<details>
<summary>Gabarito comentado — abra somente depois de responder</summary>

1. Frontend executa e apresenta interação no navegador; backend executa regras e acesso a recursos do servidor.
2. Para impedir acesso direto e preservar o menor privilégio; a API valida pedidos e limita o que é devolvido.
3. O navegador chama /api/records com filtros, a API consulta a fonte de leitura permitida e devolve JSON; a interface organiza os registros e evidências.
4. O checkpoint permite retomar o progresso confirmado, sujeito às regras do ciclo e à validação da fonte. Idempotência reduz duplicações; não se pula página sem confirmação.
5. Nomes podem ser iguais, variar e mudar; IDs institucionais e contexto ajudam a confirmar identidade.
6. PostgreSQL é o gerenciador relacional; Supabase é a plataforma que o hospeda e fornece ferramentas.
7. R2 guarda objetos; não substitui diretamente SQL, transações e relacionamentos. Os dois podem cooperar.
8. Permite comparar integridade dos bytes com referência confiável; não prova veracidade, autoria nem sigilo.
9. Commit é revisão do código; deploy disponibiliza uma revisão para execução em um ambiente.
10. Saúde mede funcionamento básico daquela verificação, não presença, precisão ou completude do acervo.
11. Testar OCR em material sintético comprova um caminho limitado. Ainda faltam isolamento, corpus autorizado, métricas de qualidade, revisão e operação controlada.
12. Não. É preciso resolver a identidade, identificar o papel e ler o contexto documental. Menção não prova responsabilidade ou irregularidade.

</details>

## 19. Critérios de domínio

Atribua 0, 1 ou 2 pontos a cada questão: 0 = não sei; 1 = resposta parcial ou dependente da leitura; 2 = explicação correta com exemplo. Total de 24 pontos.

| Faixa | Orientação |
| --- | --- |
| 0–12 | Releia as seções 2 a 11 e refaça o desenho |
| 13–19 | Revise os conceitos que confundiu e refaça o laboratório |
| 20–24 | Pronto para avançar, desde que consiga explicar os dois fluxos sem consultar o texto |

A pontuação é um instrumento de autoavaliação, não uma certificação. O verdadeiro teste é conseguir ensinar outra pessoa.

## 20. Resumo e próximo encontro

Se você guardar apenas uma coisa desta aula, guarde isto: a fonte produz, o Scout coleta, a validação organiza, o armazenamento preserva, a API entrega e o navegador apresenta. Cada componente tem sua responsabilidade, limites e formas de falhar.

O ObservaBR é uma infraestrutura em evolução. Uma boa arquitetura não elimina toda complexidade, mas torna possível localizar problemas, verificar evidências e evoluir sem comprometer o trabalho existente.

A Aula 02 será sobre APIs governamentais e HTTP: como um computador faz perguntas a outro, como interpretar JSON, métodos, códigos de resposta, paginação e contratos da Câmara.

**Pergunta para reflexão:** se amanhã a Câmara ficar indisponível, qual parte da arquitetura deve continuar funcionando com o acervo já disponível, e por quê?

[Voltar à grade curricular](README.md)
