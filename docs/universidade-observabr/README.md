# Universidade ObservaBR

> Curso aberto de engenharia de software, dados e cibersegurança, utilizando o código real do ObservaBR como laboratório.

O objetivo é formar pessoas capazes de explicar, operar, investigar e manter o sistema, e não apenas reproduzir comandos ou pedir código a uma IA. Não é uma instituição de ensino credenciada nem oferece certificação acadêmica.

## Como estudar

1. Leia a explicação intuitiva; desenhe o conceito com suas próprias palavras.
2. Leia a explicação técnica e abra os arquivos indicados no GitHub.
3. Faça o laboratório sem alterar serviços ou dados de produção.
4. Responda às perguntas antes de abrir o gabarito.
5. Registre o que não entendeu; avance quando conseguir explicar o fluxo sem consultar a aula.

Cada módulo terá objetivos, analogias, termos técnicos, motivos das decisões, código de referência, laboratório seguro, erros comuns, revisão e critérios de domínio. As analogias são recursos didáticos, não descrições literais do sistema. As aulas identificam o commit de referência e distinguem implementação, teste, piloto e planejamento.

## Grade curricular

| Aula | Tema | Competência esperada | Estado |
| --- | --- | --- | --- |
| 01 | [Arquitetura completa do ObservaBR](aula-01-arquitetura.md) | Explicar o caminho de um dado da fonte até a tela | Integrada à main |
| 02 | [APIs governamentais e HTTP](aula-02-apis-http.md) | Ler contratos, JSON, paginação e erros | Disponível para revisão |
| 03 | JavaScript, TypeScript, Node.js e Fastify | Entender módulos, assincronismo e rotas | Planejada |
| 04 | PostgreSQL e modelagem de dados | Interpretar chaves, tabelas, joins e índices | Planejada |
| 05 | Scout e automação de coleta | Entender filas, locks, checkpoints e retries | Planejada |
| 06 | Engenharia de dados e pipelines ETL | Validar, transformar e medir cobertura | Planejada |
| 07 | Armazenamento de objetos e Cloudflare R2 | Escolher armazenamento e verificar recuperação | Planejada |
| 08 | OSINT e resolução de identidade | Distinguir menção, vínculo e evidência | Planejada |
| 09 | Hashes, evidências e integridade | Verificar bytes, revisões e proveniência | Planejada |
| 10 | RLS, segurança de APIs e privilégios | Explicar os limites de confiança e acesso | Planejada |
| 11 | Git, GitHub Actions e DevSecOps | Revisar código, CI e cadeia de entrega | Planejada |
| 12 | OCR e processamento documental | Extrair texto com segurança e validar qualidade | Planejada |
| 13 | Grafos e correlação de entidades | Modelar conexões comprovadas e seus limites | Planejada |
| 14 | Inteligência artificial, busca e RAG | Projetar respostas fundamentadas sem inventar fatos | Planejada |
| 15 | Diagnóstico, manutenção e recuperação | Investigar incidentes e demonstrar domínio integral | Planejada |

## Regras dos laboratórios

- Use leitura do código, dados sintéticos e ambientes descartáveis. Consultas públicas devem ser pontuais e respeitar limites.
- Nunca copie segredos, credenciais ou documentos privados para exercícios, prints, commits ou ferramentas de terceiros.
- Não execute coletores, migrations, rotinas de backup, OCR de arquivos externos, deploys ou alterações de configuração de produção como exercício.
- Dados ausentes, indisponíveis ou não homologados não significam ausência de atividade pública.
- Compare o commit indicado com a versão atual antes de aplicar qualquer comando.

## Situação do curso

As aulas 01 e 02 compõem as entregas iniciais. A Aula 01 foi integrada à main; a Aula 02 aprofunda os fundamentos com cinco laboratórios delimitados e gabarito comentado. Os módulos 03 a 15 serão escritos progressivamente após revisão pedagógica do mantenedor. Não há aulas vazias simulando entregas concluídas.

Voltar ao [README do projeto](../../README.md).
