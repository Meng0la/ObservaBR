# Registro de fontes, decisões de uso e custo

Revisão documental de 22/12/2026. Consultar as referências antes de ativar cada fonte. A lista de instituições em packages/intelligence/discovery.ts não é uma lista de destinos de rede. O piloto de busca usa o índice público do ObservaBR. O monitor local de discursos tem limites próprios e consulta a Câmara. Ver [protocolo e medições](INTELLIGENCE_PILOT.md).

## Contratos e admissão

| Fonte | Escopo e identificador | Estado e impedimentos |
|---|---|---|
| [Câmara](https://dadosabertos.camara.leg.br/) via índice | ID de deputado, proposição e votação. Página de 25, HTTPS e JSON. | Piloto de leitura manual e parcial. Originais sujeitos às regras existentes de retenção e minimização. |
| [Senado](https://legis.senado.leg.br/dadosabertos/api-docs/swagger-ui/index.html) | Matéria, autoria, código do parlamentar | Candidato. Validar versão e paginação e não misturar IDs de Casas. |
| [TSE](https://dadosabertos.tse.jus.br/) | Eleição, município, cargo e sequencial da candidatura | Mantido o piloto DF existente. Patrimônio e contas aguardam dicionário por exercício, limites de reprodução e revisão de identidade. |
| [Portal da Transparência](https://portaldatransparencia.gov.br/api-de-dados) e CGU | Emendas por exercício, fase da despesa e beneficiário institucional | Contrato de acesso, token e quotas a verificar. Sem inferência de pagamento por empenho. |
| [DOU e Imprensa Nacional](https://www.gov.br/imprensanacional/pt-br/acesso-a-informacao/dados-abertos) | Edição, seção, página, ato e retificações | Validar acesso autorizado ao [INLABS](https://inlabs.in.gov.br/acessar.php). Não contornar cadastro. |
| [TCU](https://portal.tcu.gov.br/) | Colegiado, número, exercício e teor da decisão | Revisão obrigatória de papel, recursos e efeitos. Consulta pública não implica licença de indexação. |
| [PNCP](https://pncp.gov.br/manual-consulta/pt-br/latest/index.html) | Número de controle, órgão contratante, data e itens | Validar contrato e atualização por período. Contrato não comprova pagamento ou vínculo com parlamentar. |
| [Querido Diário](https://queridodiario.ok.org.br/) e SAPL | Município, identificador da publicação e instância | Depende de termos e cobertura locais, sem generalização nacional. |
| [IBGE](https://servicodados.ibge.gov.br/api/docs/) | Código e edição da divisão territorial | Apenas contexto da malha já existente. |
| [DataJud](https://datajud-wiki.cnj.jus.br/api-publica/), STF, STJ, TJs e Ministérios Públicos | Somente metadados permitidos | Bloqueados para atribuição nominal e publicação automática. Não presumir partes no DataJud. Revisão jurídica e institucional específica. |
| Discursos da Câmara | ID de deputado e data, página e hash da fonte | [Monitor local experimental](INTELLIGENCE_MONITOR.md). Sem rotina permanente, transcrição armazenada ou publicação. |
| Redes sociais | Plataforma, ID estável da conta e ID da publicação | Nenhuma plataforma admitida. [Critérios para um piloto](INTELLIGENCE_MONITOR.md#avaliação-de-uma-rede-social). Sem requisições ou agendamento. |
| Assembleias, imprensa e outros canais oficiais | ID institucional, autor, URL, data e versão | Sem captura automática. Avaliar separadamente os direitos de reprodução, atribuição e retirada de cada fonte. |

Para toda fonte candidata a cadência é desativada, orçamento de rede zero, sem retenção, sem exibição e sem fallback. Antes de ativar, registrar titular, base de acesso, licença e prazo de retenção, exemplo sanitizado, esquema, ID, versão, cota, timeout, MIME, regra de atualização e retirada. Testar contrato, falha, respostas truncadas e duplicação em isolamento. Decisão pendente quando faltar qualquer evidência. RSS e sitemaps são pistas, sem autorização implícita. Não consultar serviços por URLs recebidas de usuários.

## Descoberta e alternativas

Os modelos public-context-v1, mandate-v1, speech-pdf-v1 e reference-v1 combinam variantes oficiais, domínio institucional, contexto, ano, filtro PDF e referência legislativa quando fornecida. A impressão digital inclui ID, UF e partido. Os modelos ficam sem envio. O provedor do índice usa parâmetros estruturados. A busca pública se apoia em FTS, trigramas e unaccent já disponíveis, sem um segundo índice vetorial.

A [documentação de operadores do Brave](https://api-dashboard.search.brave.com/documentation/resources/search-operators) e a [tabela Search](https://api-dashboard.search.brave.com/documentation/pricing) indicavam US$ 5 por mil consultas, crédito mensal de US$ 5 e capacidade anunciada de 50 requisições por segundo. A [regra contratual de armazenamento](https://api-dashboard.search.brave.com/terms-of-service) exige checar direitos específicos antes de reter resultados. Não contratar, usar créditos ou enviar nomes. Não há integração Google ou Brave ativa. APIs institucionais com autorização e IDs estáveis têm prioridade sobre resultados genéricos.

## Modelo financeiro

O piloto consultou infraestrutura existente, sem chamada comercial e sem escrita R2. Não foi aferido custo marginal de CPU, banda ou banco. Registrar separadamente operações, tráfego, armazenamento médio e retenção de versões. Referência [R2 Standard](https://developers.cloudflare.com/r2/pricing/) de 10 GB-mês, 1 milhão de operações A e 10 milhões B por mês na franquia compartilhada. Acima dela, US$ 0,0185 por GB-mês, US$ 4,50 por milhão A e US$ 0,36 por milhão B, com arredondamento do fornecedor. Não inferir saldo da conta pela tabela pública. Sem extrapolação dos dez deputados para a Câmara inteira.

## Uso privado, sem rede

Na raiz, com Node 24, passe um objeto JSON UTF-8 por stdin, até 16 KiB. Em PowerShell configure a codificação do pipeline como UTF-8. Não use diretórios públicos ou logs compartilhados. Exemplos de leitura local em shell POSIX, somente para registros autorizados.

```sh
node scripts/intelligence/prepare.ts plan < sujeito.json
node scripts/intelligence/prepare.ts statement "$ID_CAMARA" < manifestacao.json
```

O plano aceita id decimal como texto, name, officialAliases com até quatro variantes públicas oficiais, uf, party e year entre 2023 e 2026. reference é opcional, no padrão de sigla legislativa, número, barra e ano. Use uma entrada por contexto temporal verificado. Um cadastro atual não comprova filiação histórica. As consultas saem com dispatch falso. Não há submissão automática dos modelos a provedores. A referência filtra documentos da Câmara e não prova autoria.

A triagem privada recebe o ID esperado separadamente. O contrato estrito de statement em packages/intelligence/discovery.ts exige id, authorId, source da seção de notícias da Câmara, published, verified com fuso, kind, sha256, excerpt, context, field, availability, authorVerified e reuseReviewed. As duas últimas declarações precisam de conferência humana prévia. O programa valida o formato e a correspondência, sem atestar os fatos. A retirada suprime trecho, contexto e temas da saída. Não há histórico público automático, repositório de falas, atribuição por nome ou cruzamento de promessas. A saída em stdout é privada e a aplicação não grava cópias.
