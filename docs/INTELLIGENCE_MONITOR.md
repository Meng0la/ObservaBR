# ObservaSocial · monitor local de discursos da Câmara

A leitura privada usa somente o recurso oficial de discursos por ID institucional. Sem credenciais de redes, extração de páginas arbitrárias, módulo judicial ou envio de dados a terceiros. O monitor não substitui autorizações para uso de conteúdo. Não expõe manifestações no site. Os resultados são uma fila de conferência local por versão.

```sh
node scripts/intelligence/monitor.ts once 2025-11-04 204534
node scripts/intelligence/monitor.ts watch 2 204534
node scripts/intelligence/monitor.ts history
```

Escolha apenas um modo de coleta por vez. once recebe dia e IDs. watch recebe número de ciclos e IDs, faz a primeira leitura e repete após uma hora, recalculando o dia de Brasília. O teto é dez IDs distintos, até 24 ciclos e 24 consultas no total por execução. Uma página de dez por pessoa e dia, com pelo menos 1,5 s de intervalo entre pessoas. Em HTTP 200, o cabeçalho Retry-After pode ampliar o intervalo. Se houver outra pessoa e a espera superar 60 segundos, o ciclo para. A existência de outra página ou uma ambiguidade interrompe o acompanhamento após o ciclo para revisão. Falha da fonte interrompe a execução. O processo não se instala no sistema, não cria agendamento ou serviço e termina ao esgotar os ciclos. Para suspender antes, interromper o processo. O modo history não acessa a rede.

O SQLite privado em .tools/intelligence/speeches.sqlite registra uma reserva de uma hora antes da leitura, inclusive em falha. Outra execução na mesma base durante o período é recusada. Não distribuir a carga entre bases. A reserva é compartilhada apenas por este monitor. Respeitar qualquer intervalo maior indicado pela fonte. O arquivo herda ACL no Windows. Usar conta individual e disco protegido. Não anexar a artefatos de CI.

O log guarda versão do coletor, URL, campo, ID, hash da resposta, hash da projeção de discurso, instantes de coleta e verificação e tipo de mudança. Não persiste a transcrição, o resumo ou o áudio. Um novo hash de projeção para a mesma chave cria outra versão. A sequência A → B → A preserva as três observações. Alteração em outro item da página não gera mudança no discurso. A chave por ID e instante é provisória. Dois discursos no mesmo minuto ficam em quarentena. Uma mudança do horário pode criar uma nova chave. Uma omissão na página não equivale a remoção ou ausência de atividade. history retorna as últimas cem versões.

Cada alteração requer conferência do texto, das referências de autoria, do tipo de intervenção e da permissão de uso. O acompanhamento não conclui posição política nem correspondência com promessa. Para reverter, suspender os comandos e preservar a base sob a política de revisão. Sem migration de produção.

## Ensaio de 23/12/2026

A execução inicial acusou limite. A Câmara também fornecia Retry-After de 30 segundos em respostas válidas HTTP 200. O coletor passou a distinguir a espera para a próxima consulta de uma recusa. Um novo ensaio de contrato, respeitado o intervalo, leu quatro discursos do ID 204534 em 04/11/2025. O monitor em SQLite de memória registrou quatro versões e nenhuma duplicata ao reprocessar os mesmos bytes. SHA-256 da página 0093b09c1412c1b6142c7f4deaba924b90bca1763cf69525315f1f1498ee3475. Sem publicação. O relógio da execução de múltiplos ciclos e a mudança de dia foram simulados nos testes. Não foi mantido processo de monitoramento nem instalado cron.

## Avaliação de uma rede social

**Planejamento em 23/12/2026.** Nenhuma rede admitida. A CLI de discursos não aceita URLs de contas. O modo watch acompanha exclusivamente discursos da Câmara em ciclos limitados. Se a API oficial de uma rede estiver indisponível ou depender de serviço pago, interromper o piloto. Não substituir a API por raspagem de páginas ou consulta a perfis parecidos.

Para o primeiro ensaio, registrar uma única conta institucional e uma única plataforma. Manter o acesso desativado enquanto faltar um item da ficha.

| Evidência a conferir | Condição para avançar |
|---|---|
| Identidade | Um canal institucional identifica a conta. Conferir o ID estável na plataforma, a data e a vigência do vínculo. Distinguir conta do gabinete, do órgão e da pessoa. |
| Uso autorizado | Documentar API oficial, versão, termos aplicáveis, atribuição, retenção, exclusão e custo permitido. Registrar quem revisou e quando. Segredos ficam fora da ficha. |
| Escopo | Incluir apenas publicações próprias permitidas. Excluir mensagens privadas, dados de seguidores, comentários e perfis de terceiros. Separar republicações e citações de falas do titular. |
| Limites de acesso | Homologar domínio e caminho, esquema, tipo de conteúdo, bytes, timeout, páginas e frequência. Parar em bloqueio, redirecionamento não autorizado, quota ou contrato inesperado. |
| Revisão | Testar offline duplicata, edição, retirada, troca de titular, homônimo, falha temporária e resposta parcial. Uma falha de leitura não comprova retirada. |
| Saída | Guardar apenas os metadados autorizados com origem, identificador, campo, hash, versão e datas distintas. Revisar a autoria antes de qualquer exibição e aplicar as regras de retirada. |

Uma ficha completa permite avaliar um ensaio limitado. A ativação de coleta permanente e a publicação são decisões separadas. Para interromper, suspender o coletor da plataforma sem afetar a leitura de discursos e aplicar a política de retenção aprovada.
