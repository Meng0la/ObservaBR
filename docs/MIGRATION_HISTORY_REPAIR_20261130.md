# Reparo do histórico de migrations — 30/11/2026

## Resultado

A codificação de `observabr.keep_cycle_identity()` foi corrigida por migration isolada e o histórico remoto foi reconciliado com a CLI oficial Supabase 3.4.0. Nenhuma migration funcional foi reaplicada. Não houve `db push` efetivo, merge, deploy, alteração de dados da aplicação ou aplicação de `security_hardening`.

## Diagnóstico e correção

Servidor, banco e cliente remoto declaravam `UTF8`. A corrupção ocorreu antes do envio: o arquivo UTF-8 original foi lido pelo Windows PowerShell sem `-Encoding utf8`, convertendo a mensagem antes de chegar ao PostgreSQL. O mojibake estava tanto na definição executada da função quanto no SQL arquivado no registro operacional da migration.

A definição anterior foi preservada privadamente em `.tools/migration-repair/keep-cycle-identity-pre-correction.sql`, com metadados em `diagnostic-20261127.json`. A CLI criou `20261127155134_fix_keep_cycle_identity_encoding.sql`. O `CREATE OR REPLACE FUNCTION` alterou somente a mensagem textual. Validação isolada e remota confirmou preservação do OID, proprietário `postgres`, ACL `{postgres=X/postgres}`, assinatura sem argumentos, retorno `trigger`, PL/pgSQL, `search_path`, volatilidade, modo security invoker e trigger `cycle_identity`.

## Identificadores

| Migration | Antes | Depois |
|---|---:|---:|
| data_engineering | `20261127152654` | `20261126160503` |
| backfill_coverage | `20261127152727` | `20261126171500` |
| persistent_cycle_mode | `20261127152747` | `20261127110000` |
| correção de encoding | ausente | `20261127155134` |

O repair oficial foi executado com `migration repair --status reverted` para os três identificadores operacionais e `--status applied` para os três canônicos e a migration corretiva. A execução não foi atômica entre os dois comandos: a primeira tentativa com TLS válido concluiu o `reverted`, mas o `applied` exigiu também `UPDATE` na tabela de histórico. A recuperação mínima executou apenas o `applied`. Privilégios temporários do writer sobre `supabase_migrations` foram revogados e validados como ausentes.

## Validação

`supabase migration list` alinhou local e remoto para todas as migrations aplicadas. Somente `20261127123000_security_hardening.sql` aparece local e ausente no remoto, como exigido.

`supabase db push --dry-run --skip-vault` não aplicou nada e encerrou com código 1 porque a migration de hardening é anterior à última migration remota; a saída indicou exclusivamente `20261127123000_security_hardening.sql` com necessidade de `--include-all`. Nenhuma das três migrations reparadas ou a corretiva apareceu como pendente.

Integridade remota após o repair: 2.764 registros, 2.616 jobs, 63 documentos de evidência, 1.996 revisões, zero hashes inválidos e 17/17 tabelas com RLS. O crescimento de um documento e uma revisão desde o baseline decorre do Scout complementar; as contagens publicadas permaneceram estáveis. Smoke HTTPS aprovou saúde, índice, filtros, CSV, placar 402/404, evidências e validação de entradas.

O backup cifrado `observabr-production-20261127.obr` e seu manifesto foram preservados. O banco local usado para validar a migration contém somente schema vazio; a remoção ficou pendente porque o PostgreSQL portátil não reiniciou neste ambiente, sem exposição de dados de produção.

## Estado de publicação

O reparo não autoriza merge ou deploy. O workflow operacional temporário foi removido da branch. A coleta geral continua exclusivamente manual.

## Adendo: convergência com o hardening

A ordem cronológica revelou que `20261127155134_fix_keep_cycle_identity_encoding.sql`, embora correta para o estado remoto no momento do reparo, substituiria o corpo de `keep_cycle_identity()` endurecido pela migration anterior. A correção foi feita sem alterar o histórico: `20261130104943_secure_keep_cycle_identity_utf8.sql` redefine ao final a função com o corpo integral do hardening e mensagens UTF-8 válidas.

Dois bancos locais descartáveis comprovaram convergência: instalação cronológica completa e atualização desde o estado atual de produção, no qual o hardening permanece pendente. Ambos apresentaram a mesma definição segura e os mesmos metadados. Este adendo não altera o reparo remoto já realizado; nenhuma operação remota foi executada nesta correção.
