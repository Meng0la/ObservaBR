# Intelligence · integração local de 23/12/2026

## Versão pública e escopo

O [PR 51](https://github.com/Meng0la/ObservaBR/pull/51) incorporou a primeira versão em ef9b057. O conteúdo da árvore é idêntico a 01712cc, que foi o único push desta rodada. As três execuções de verificação do PR terminaram com sucesso. O Render indicou deploy live de ef9b057. Após timeout inicial, /api/health respondeu HTTP 200 com status ok. A home respondeu 200, a API rejeitou um tema sem titular com 400 e aceitou a consulta temática com titular. Não se comprovou cobertura documental por essa verificação de funcionamento.

A integração posterior está apenas na branch local feat/intelligence-validation, a partir de origin/main em ef9b057. As branches de preparação são feat/intelligence-roster, feat/intelligence-ocr, feat/intelligence-sources e feat/intelligence-monitor. Não houve outro push, merge, deploy, escrita remota, alteração de cron ou serviço contratado.

## Objetivos, implementação e critérios

| Entrega | Evidência real | Limite |
|---|---|---|
| [Cadastro nacional](INTELLIGENCE_ROSTER.md) | Scout, PostgreSQL 17 e API local com os 513 IDs oficiais. Chrome com resposta real, consulta e CSV do ID 238160 | 512 IDs em comum com o índice publicado de 515 registros. Revisar divergências sem eliminar pessoas. Atividades em escala nacional continuam fora da rodada |
| [OCR](DOCUMENT_PROCESSING.md) | PDF sem texto, rasterização e reconhecimento de português com Tesseract local. Testes de rejeição de arquivo | Material sintético. Contêiner sem execução nesta máquina. Não enviar originais externos até validar isolamento e qualidade |
| [Fontes](INTELLIGENCE_SOURCES.md) | 98 pedidos do Congresso ao TCU aceitos, dois em quarentena, dez contratos do PNCP e uma edição do Diário do Legislativo de Minas Gerais verificada por hash | Triagem privada. Sem interpretação de acórdãos, autoria presumida, captura nacional de diários ou pagamento inferido |
| [Manifestações](INTELLIGENCE_MONITOR.md) | Quatro discursos oficiais processados, zero repetição no segundo processamento | Ciclos temporais testados com relógio simulado. Sem cron remoto ou monitoramento de redes privadas |

O censo reutiliza o Scout, o esquema e a API existentes para medir diferenças de registro. A fila local registra mudanças sem transcrição. A separação do extrator e dos conectores impede que a aplicação web receba dependências de OCR ou credenciais de escrita novas. Os módulos e as respectivas rotas de execução estão em packages/intelligence, scripts/intelligence e scripts/documents/ocr. A opção honorSuccessDelay no coletor compartilhado está desligada por padrão e ativada no censo. Os ensaios de contrato não são autorização de uso editorial ou comercial.

## Testes e riscos

- `npm test` com banco local isolado passou de 137 para 155 casos aprovados. Zero falhas. Permaneceram ignorados os dois contratos oficiais ao vivo da suíte geral. Os ensaios limitados desta rodada são separados.
- Typecheck e build aprovados. Permanecem avisos de chunks do Vite acima de 500 kB e depreciações de Fastify e pg. Três testes Playwright de regressão passaram e foi executado adicionalmente o cenário de diretório com o cadastro importado.
- Dois testes do pacote OCR e quatro testes Python aprovados. A rota Python de OCR é simulada. O teste Node executa reconhecimento real. O isolamento Docker não foi homologado.
- Auditorias npm do projeto e do pacote OCR com zero vulnerabilidades conhecidas no escopo de produção. Isso não cobre bibliotecas do sistema operacional ou falhas desconhecidas. Permanecem riscos de formatos externos hostis, quotas entre processos, direitos de uso, deriva do contrato, revisão de identidade e acesso local à base de evidências.
- Nenhum provedor pago, escrita R2 ou mudança de plano. Custos de CPU, banda e equipe não foram aferidos. Os dados brutos das seis páginas oficiais ficam restritos ao banco de homologação local. Nenhum arquivo bruto ou banco foi incluído nos commits.

## Reversão e publicação futura

Sem nova migration. Para reverter os complementos, suspender as CLIs e usar a revisão ef9b057, mantendo o banco e as revisões sob acesso restrito. O serviço público já usa essa revisão. Não descartar históricos ou substituir o cadastro remoto pelos dados de teste. Em uma futura publicação revisada, manter os coletores isolados e testar a API antes da interface. Os scripts de ensaio são exclusivos da máquina local. O próximo ponto de controle é conferir os quatro IDs divergentes por contexto temporal, aprovar uma rodada limitada para atualizar o cadastro público e validar o OCR isolado com corpus autorizado. Não habilitar coleta massiva, rotinas externas ou redistribuição dos trechos por consequência desse deploy.
