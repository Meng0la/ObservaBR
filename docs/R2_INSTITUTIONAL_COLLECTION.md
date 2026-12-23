# Coleta institucional R2 — primeira etapa, em revisão

Objetivo: retomar a varredura da Câmara sem reativar a escrita no Supabase. O pipeline de despesas existente permanece intacto. Esta etapa arquiva páginas oficiais de **cadastro corrente e por período, proposições globais e vínculos por autor, votações mensais e votos nominais por votação**. Não importa registros já gravados, não reprocessa fontes experimentais e não publica automaticamente registros não financeiros.

## Contrato e limites

- Fila isolada com cursor condicional em `control/institutional-r2-only-v1.json`; nunca altera o cursor financeiro.
- Recorte inicial: 2026, 2025, 2023, 2024, nesta ordem; os meses começam pelo mais recente aplicável. Cadastro histórico não determina partido atual. Votações descobertas geram fila nominal limitada à página oficial (até 100 IDs), e novos autores são descobertos pelo cadastro anual.
- Até quatro páginas por execução, 12 requisições oficiais incluindo tentativas, 6 MiB de respostas e prazo interno de quatro minutos; sem chamadas arbitrárias. Orçamento acumulado de 128 MiB e 16.384 páginas confirmadas, separado do limite do coletor financeiro. Não é garantia de franquia gratuita do provedor nem limite de objetos abandonados após interrupção.
- Bytes originais em base64 e projeção tipada do coletor existente ficam em objeto **privado** content-addressed. O SHA-256 da fonte é sobre os bytes originais, e o SHA-256 do objeto cobre o envelope. Preserva campos e posições, vínculos e revisões. Nada é enviado a artifacts públicos ou ao navegador.
- Escrita condicional, releitura byte a byte, manifesto por rodada, depois atualização do checkpoint via ETag. Cada confirmação aponta para o manifesto por revisão/hash. Se falhar a escrita, não avança a página; os objetos não confirmados não são publicados. Falha de origem retém o recorte e permite progresso de outros tipos no mesmo lote; falhas continuam visíveis no resumo. A fila não afirma cobertura integral, nem ausência de dados.
- O mesmo lock de Actions `scout-production` impede sobreposição com o Scout e a coleta de despesas. O cron separado está condicionado a `OBSERVABR_R2_INSTITUTIONAL_ENABLED=true` e ao modo R2 exclusivo, não habilitado por este PR.

## Homologação operacional

Após CI e revisão do mantenedor, disponibilizar na main; verificar primeiro a privacidade do bucket e a franquia de operações/armazenamento. Executar manualmente **Coleta institucional R2**, ler o resumo e conferir as confirmações de cada tipo, repetindo apenas após sucesso/diagnóstico. A primeira rodada pode não contemplar todos os tipos porque a fila nominal depende das votações. Só ativar a variável de agendamento após homologação; acompanhar a cadência real e a concorrência no GitHub.

A etapa seguinte precisa implementar catálogo publicado dos novos tipos com validação independente de identidade, retenção de versões, reconciliação de divergências cadastrais, vínculos e semântica dos votos; comparar ao índice Supabase e construir leitura eficiente (sem repetir o problema de latência da projeção financeira). Até lá, os registros ficam exclusivamente no acervo privado. **Não** instruir a API a contar as linhas arquivadas como novos registros únicos.

Rollback: não ativar ou desativar apenas `OBSERVABR_R2_INSTITUTIONAL_ENABLED`; preservar objetos e checkpoint. Reverter PR para remover o coletor. Sem migration, escrita no Supabase, alteração de infraestrutura, exposição de credenciais ou deploy obrigatório. O financeiro continua independente. O workflow exige aprovação antes da primeira execução produtiva.

## Validação local

Typecheck, build, auditoria npm de produção e 21 testes focados passaram; a suíte padrão teve 144 aprovados e 27 ignorados (integrações condicionais sem banco/contratos externos). A validação simulada cobre os quatro tipos, hash e bytes, retomada, gate e falhas de origem, arquivo e ETag. A tentativa de amostra oficial nesta máquina foi inconclusiva por falha de resolução DNS EAI_AGAIN e orçamento de requisições; não houve nominal real, chamada R2, alteração de produção ou depuração de credenciais. O CI em banco isolado permanece necessário.
