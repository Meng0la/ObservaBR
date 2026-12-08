# Piloto de candidaturas do Distrito Federal

O painel reúne as candidaturas a deputado federal do DF no primeiro turno de 2022. O histórico compara apenas 2018, no mesmo cargo e circunscrição. O vínculo histórico exige nome civil completo após normalizar caixa, espaços e acentos, mais a mesma data de nascimento. Essa combinação precisa ser única nas duas amostras. A projeção contém somente identificador de candidatura do TSE, ano, nome de urna, número, partido, situação, resultado e total nominal quando disponível. Nome civil e data de nascimento são descartados na projeção, assim como CPF, endereço, contato e outros campos fora desse recorte.

Os nove atalhos para perfis parlamentares foram conferidos pela composição da 57ª legislatura do DF, pelas fichas oficiais e pelos resultados divulgados pela Câmara. Para Rodrigo Rollemberg e Gilvan Maximo, o painel apresenta também a documentação da recontagem. Resultado eleitoral e exercício posterior do mandato são apresentados separadamente.

- [Candidaturas de 2022 do TSE](https://dadosabertos.tse.jus.br/dataset/candidatos-2022)
- [Resultados de 2022 do TSE](https://dadosabertos.tse.jus.br/dataset/resultados-2022)
- [Candidaturas de 2018 do TSE](https://dadosabertos.tse.jus.br/dataset/candidatos-2018)
- [Resultados de 2018 do TSE](https://dadosabertos.tse.jus.br/dataset/resultados-2018)
- [Resultado inicial na Câmara](https://www.camara.leg.br/internet/agencia/infograficos-html5/tabelasEleicoes/df.html)
- [Composição da 57ª legislatura no DF](https://www.camara.leg.br/deputados/quem-sao/resultado?legislatura=57&partido=&search=&sexo=&uf=DF)
- [Reprocessamento de votos documentado pela Câmara](https://www.camara.leg.br/noticias/1180409-corregedoria-notifica-deputados-sobre-processo-de-recontagem-de-votos/)

## Reprodução

Em Windows, coloque `consulta_cand_2022.zip` e `consulta_cand_2018.zip`, obtidos nos catálogos oficiais acima, em um diretório local ignorado pelo Git. Execute na raiz do repositório:

```powershell
./scripts/import-candidate-pilot.ps1 -InputDirectory .tools/candidate-pilot-input -Output apps/web/src/candidate-pilot-data.json -CollectedAt '2026-12-08'
```

Para a votação nominal, o script usa intervalos HTTP e baixa somente a entrada DF dos ZIPs do TSE. A soma usa `QT_VOTOS_NOMINAIS_VALIDOS` quando disponível na fonte e `QT_VOTOS_NOMINAIS` no layout anterior, com chave por candidato, município e zona. A ausência de total permanece nula. A data de coleta descreve a captura local, e o SHA-256 identifica os bytes de cada membro CSV. Uma nova coleta deve registrar sua data real, comparar os totais com a fonte e revisar os vínculos antes de publicação.

O módulo é estático e importado ao abrir a rota. Publicação pelo PR, sem Supabase, R2 ou migration. Para desfazer, reverta o commit e publique a versão anterior.
