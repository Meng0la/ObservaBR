# Automação da coleta geral

## Operação proposta

O workflow `.github/workflows/collection.yml` preserva `workflow_dispatch` e acrescenta quatro disparos por hora, nos minutos 0, 15, 30 e 45. Execuções agendadas só entram no job quando a variável do repositório `OBSERVABR_COLLECTION_ENABLED` for exatamente `true`. A variável deve permanecer `false` durante a revisão do PR.

O lote automático usa todas as categorias, anos `2026,2025,2023,2024`, até dez tarefas, doze requisições oficiais, três MiB de respostas e 180 segundos. O limite externo do processo é 240 segundos para permitir encerramento e checkpoint. O orçamento conservador do banco continua em 500.000.000 bytes, com bloqueio preventivo em 95%, e a fila permanece limitada a 10.000 trabalhos.

O Scout geral e o complementar compartilham o grupo de concorrência `scout-production` no GitHub Actions e o advisory lock PostgreSQL `6211501`. O complementar dispara nos minutos 7, 22, 37 e 52; o geral, nos minutos 0, 15, 30 e 45. Se um consumidor ainda estiver ativo, o outro aguarda no Actions e continua protegido pelo lock no banco.

A seleção existente preserva justiça entre categorias e reserva uma oportunidade de refresh a cada cinco por categoria. A classificação do ciclo permanece entre páginas, retries e reinicializações. Estados `dead` e `quarantined` não voltam à seleção automática; falhas temporárias usam backoff e `max_attempts`.

Cada execução registra no PostgreSQL as métricas já existentes de tarefas, páginas, registros observados, falhas, bytes, requisições, estado, ciclos, recibos e cobertura. O resultado e o resumo do GitHub Actions acrescentam registros novos, atualizações, novas evidências, falhas permanentes acumuladas e intervalos de datas observados por categoria. Intervalos vazios não são apresentados como ausência de atividade.

## Ativação e interrupção

Depois do merge e de uma autorização operacional separada:

```powershell
gh variable set OBSERVABR_COLLECTION_ENABLED --body true --repo Meng0la/ObservaBR
```

Para interromper novos agendamentos imediatamente, sem perder checkpoints:

```powershell
gh variable set OBSERVABR_COLLECTION_ENABLED --body false --repo Meng0la/ObservaBR
```

A alteração impede que disparos futuros executem o job. Uma execução já iniciada deve ser cancelada pelo GitHub Actions somente se houver necessidade operacional; o processo trata `SIGTERM` e mantém o checkpoint. O Scout complementar usa a variável independente `OBSERVABR_SCOUT_ENABLED` e não deve ser desabilitado como efeito colateral.

## Cotas gratuitas verificadas em 30/11/2026

- GitHub Actions: runners standard são gratuitos em repositórios públicos. O workflow usa `ubuntu-24.04`, não usa runner maior e não publica artifacts de dados. Fonte: https://docs.github.com/en/actions/concepts/billing-and-usage
- Supabase Free: 500 MB de tamanho de banco por projeto e 5 GB de egress incluído; o disco físico do Free é fixo e o WAL também consome espaço. A aplicação mantém o teto operacional conservador de 500.000.000 bytes e lotes pequenos. Fontes: https://supabase.com/pricing e https://supabase.com/docs/guides/platform/database-size
- Render Free: o agendamento não executa no Render. A API existente continua no serviço gratuito, sujeito a suspensão por inatividade e sem SLA; não foram criados novos serviços. Fonte: https://render.com/docs/free

Agendamentos do GitHub Actions não têm garantia de início exato. A coleta é incremental e idempotente; atrasos não autorizam aumentar limites automaticamente.

## Rollback

Antes da ativação, o rollback é apenas fechar o PR ou remover o schedule em nova revisão. Depois do merge, definir `OBSERVABR_COLLECTION_ENABLED=false` interrompe novos lotes sem deploy. Uma reversão do YAML deve manter a execução manual, o grupo de concorrência e o Scout complementar. Nenhuma migration ou reversão de dados é necessária.
