# Leitura institucional limitada · 23/12/2026

Complemento local posterior à primeira versão. O registro de fontes da primeira rodada continua descrevendo o piloto anterior. Estes adaptadores de leitura privada não alteram o índice, os perfis públicos, o Scout agendado, a lista de instituições aptas à republicação ou o banco. Nenhuma licença de redistribuição é presumida.

## Contratos verificados

| Recurso | Recorte | Referência e interpretação |
|---|---|---|
| [Pedidos do Congresso ao TCU](https://sites.tcu.gov.br/dados-abertos/webservices-tcu/) | Primeira página de 100 itens. Data de aprovação no Congresso, tipo, número e processo | Não é acórdão, condenação ou vínculo pessoal. Identificador ambíguo vai para revisão em todas as posições |
| [Contratos do PNCP](https://pncp.gov.br/manual-consulta/pt-br/latest/catalogo_de_servicos/consultar_contratos_por_data_de_publicacao.html) | Um dia de publicação e uma página de até dez contratos. Identificador de controle e data | Não comprova pagamento. O leitor descarta fornecedor, documentos pessoais e objeto livre. A revisão considera os campos minimizados e atualização |
| [Diário do Legislativo de Minas Gerais](https://www.almg.gov.br/transparencia/diario-do-legislativo/index.html) | PDF diário no domínio oficial com data na URL. Confere assinatura inicial, término e SHA-256 dos bytes | O dia é o da edição solicitada. Conferir capa e atos antes de atribuir fatos. O arquivo não é aberto, enviado ao OCR ou salvo |
| [Discursos da Câmara](https://dadosabertos.camara.leg.br/swagger/api.html) | ID de deputado, dia e página. Instante inicial e resumo criptográfico de campos do discurso | Sem texto no relatório. Mesma pessoa e instante repetidos geram revisão. Confirmar autoria, papel e inteiro teor na fonte |

## Uso local com Node 24

```sh
node scripts/intelligence/source.ts --dry-run tcu
node scripts/intelligence/source.ts --dry-run pncp 2025-12-01 1
node scripts/intelligence/source.ts --dry-run almg 2025-12-02
node scripts/intelligence/source.ts --dry-run speech 2025-11-04 204534 1
```

Uma execução faz um GET, prazo de 20 s, máximo de 512 KiB JSON ou 2 MiB PDF, sem redirecionamento, descompressão, retry, credencial ou link externo recebido da resposta. A conexão direta verifica e fixa IPv4 público. Com OBSERVABR_HTTPS_PROXY, assegurar também a política de DNS e saída do proxy. HTTP 429 encerra a rodada. Em HTTP 200, respeitar retryAfterMs antes de consultar novamente. O monitor aplica essa espera entre pessoas. O intervalo para datas de entrada é 2023–2026. Páginas informadas entre 1 e 100. more indica outra página anunciada. Nunca usar a ausência de resultados para inferir ausência de atividade. Sem orçamento distribuído, executar sequencialmente.

Cada saída identifica URL, versão, instante da coleta e verificação, SHA-256 do corpo, quantidade de bytes e posições aceitas ou em quarentena. A revisão de um registro não substitui o hash da resposta original. O código 2 indica resultado parcial com posições pendentes. O código 1 indica falha ou entrada inválida. Nenhum candidato está aprovado para publicação.

## Medições

- TCU retornou 79.700 bytes. Dos 100 itens, 98 passaram e as duas posições da mesma chave foram segregadas. O serviço separado de acórdãos sinalizou HTTP 429 e não foi contornado.
- PNCP retornou dez contratos em 16.515 bytes na reexecução após um timeout. Outras páginas ficaram fora do recorte.
- A [edição mineira de 02/12/2025](https://diariolegislativo.almg.gov.br/2025/L20251202.pdf) retornou 380.969 bytes. SHA-256 2e01631f18d30cec4ae7c74eccd543549222bd2208a747b6d4876729c034188b.
- O endpoint da Câmara retornou quatro registros na inspeção do contrato. A primeira execução pela CLI recusou o cabeçalho Retry-After, também observado em respostas HTTP 200. O tratamento foi corrigido para respeitar o prazo sem descartar o conteúdo válido. Não há homologação de cobertura de todos os parlamentares.

A consulta ao DOU redirecionou para um portal genérico. O INLABS depende de acesso próprio. A tentativa de consultar o agregador municipal não produziu resposta utilizável. Não houve autenticação, coleta em massa ou promoção desses serviços. Este recorte comprova a integração com o diário legislativo mineiro. Reversão por suspensão das CLIs, sem migration ou restauração de banco.
