export const educationSources = {
  constitution: {label:'Constituição Federal',url:'https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm'},
  process: {label:'Processo legislativo · Câmara',url:'https://www.camara.leg.br/entenda-o-processo-legislativo/'},
  offices: {label:'Atribuições dos cargos · TSE',url:'https://www.tse.jus.br/comunicacao/noticias/2022/Maio/confira-as-atribuicoes-dos-cargos-em-disputa-nas-eleicoes-2022'},
  localOffices: {label:'Prefeito e vereador · TSE',url:'https://www.tse.jus.br/comunicacao/noticias/2024/Novembro/o-que-fazem-o-prefeito-e-o-vereador-confira-quais-sao-as-funcoes-desses-cargos'},
  glossary: {label:'Glossário eleitoral · TSE',url:'https://www.tse.jus.br/servicos-eleitorais/glossario'},
  senate: {label:'Glossário legislativo · Senado',url:'https://www12.senado.leg.br/manualdecomunicacao/glossario'}
}

export const powers = [
  {id:'executivo',name:'Executivo',verb:'Administra',summary:'Transforma leis e orçamento em serviços e políticas públicas.',example:'É como a equipe que organiza a escola: planeja, contrata serviços e faz o dia a dia funcionar.',who:'Presidente, governadores e prefeitos, com suas equipes.'},
  {id:'legislativo',name:'Legislativo',verb:'Cria regras e fiscaliza',summary:'Debate e aprova leis e orçamentos. Também acompanha o uso do dinheiro público.',example:'É como um conselho que combina as regras e confere se a direção cumpriu o que foi aprovado.',who:'Congresso Nacional, assembleias legislativas e câmaras municipais.'},
  {id:'judiciario',name:'Judiciário',verb:'Julga conflitos',summary:'Aplica a Constituição e as leis quando existe um conflito concreto.',example:'É como quem analisa uma reclamação usando regras já existentes — não administra a escola.',who:'Juízes e tribunais. Seus integrantes não são escolhidos nas eleições comuns.'}
]

export const federation = [
  {id:'uniao',name:'União',scale:'País inteiro',examples:['relações com outros países','moeda','Forças Armadas','serviços federais'],executive:'Presidência da República',legislative:'Congresso Nacional'},
  {id:'estados',name:'Estados',scale:'Cada estado',examples:['polícia militar e civil','rede estadual de ensino','rodovias estaduais'],executive:'Governo estadual',legislative:'Assembleia Legislativa'},
  {id:'municipios',name:'Municípios',scale:'Cidade',examples:['iluminação de ruas locais','transporte coletivo municipal','creches e postos municipais'],executive:'Prefeitura',legislative:'Câmara Municipal'},
  {id:'df',name:'Distrito Federal',scale:'Brasília e regiões administrativas',examples:['reúne competências estaduais e municipais','não é dividido em municípios'],executive:'Governo do Distrito Federal',legislative:'Câmara Legislativa do DF'}
]

export const offices = [
  {id:'presidente',name:'Presidente da República',sphere:'União',power:'Executivo',term:'4 anos',represents:'O país na chefia do Executivo federal',does:['administra o governo federal','propõe o orçamento da União','sanciona ou veta projetos aprovados pelo Congresso'],not:['não cria uma lei sozinho no processo comum','não administra prefeituras ou governos estaduais'],example:'Se o assunto é um ministério ou um serviço federal, a cobrança pode chegar ao governo federal.',source:'offices'},
  {id:'governador',name:'Governador',sphere:'Estado ou DF',power:'Executivo',term:'4 anos',represents:'A administração estadual ou distrital',does:['administra serviços estaduais','propõe o orçamento estadual','sanciona ou veta projetos da assembleia'],not:['não comanda a prefeitura','não vota leis no Congresso Nacional'],example:'Polícia estadual e muitas escolas estaduais passam pelo governo do estado.',source:'offices'},
  {id:'prefeito',name:'Prefeito',sphere:'Município',power:'Executivo',term:'4 anos',represents:'A administração da cidade',does:['administra serviços municipais','propõe o orçamento municipal','sanciona ou veta projetos da Câmara Municipal'],not:['não comanda as polícias estaduais','não aprova sozinho leis municipais'],example:'Iluminação de uma rua municipal e ônibus urbanos costumam chegar à prefeitura.',source:'localOffices'},
  {id:'senador',name:'Senador',sphere:'União',power:'Legislativo',term:'8 anos',represents:'Seu estado ou o Distrito Federal no Senado',does:['vota leis nacionais','fiscaliza o Executivo federal','analisa indicações e exerce competências exclusivas do Senado'],not:['não executa obras públicas','não administra o governo estadual'],example:'Um senador vota regras nacionais, mas não manda consertar diretamente uma rua.',source:'offices'},
  {id:'deputado-federal',name:'Deputado federal',sphere:'União',power:'Legislativo',term:'4 anos',represents:'A população na Câmara dos Deputados',does:['propõe e vota leis nacionais','fiscaliza o Executivo federal','discute o orçamento da União'],not:['não administra ministérios','não cria uma lei sozinho'],example:'É uma das pessoas a cobrar sobre projetos de lei e fiscalização do governo federal.',source:'offices'},
  {id:'deputado-estadual',name:'Deputado estadual ou distrital',sphere:'Estado ou DF',power:'Legislativo',term:'4 anos',represents:'A população no Legislativo estadual ou distrital',does:['propõe e vota leis estaduais','fiscaliza o governo estadual','discute o orçamento estadual'],not:['não administra secretarias estaduais','não vota leis federais no Congresso'],example:'Pode fiscalizar como o governo estadual usa recursos da educação estadual.',source:'offices'},
  {id:'vereador',name:'Vereador',sphere:'Município',power:'Legislativo',term:'4 anos',represents:'A população na Câmara Municipal',does:['propõe e vota leis municipais','fiscaliza a prefeitura','discute o orçamento municipal'],not:['não executa diretamente serviços da prefeitura','não vota leis estaduais ou federais'],example:'Pode cobrar explicações da prefeitura e discutir regras locais, como uso do espaço urbano.',source:'localOffices'}
]

export const lawSteps = [
  {title:'Uma proposta é apresentada',text:'Parlamentares, comissões e outras autoridades previstas na Constituição podem propor. Cidadãos também podem apresentar projeto de iniciativa popular, seguindo requisitos próprios.'},
  {title:'As comissões analisam',text:'Grupos especializados verificam o tema, a constitucionalidade e, quando necessário, o impacto financeiro.'},
  {title:'A casa iniciadora vota',text:'Dependendo do projeto, a decisão pode ocorrer nas comissões ou no plenário.'},
  {title:'A outra casa revisa',text:'Em leis federais, Câmara e Senado participam. Se a casa revisora mudar o texto, ele volta para a casa onde começou.'},
  {title:'Sanção ou veto',text:'O presidente pode sancionar ou vetar, total ou parcialmente. O Congresso pode analisar o veto.'},
  {title:'Publicação',text:'Depois de concluído o processo, a norma é publicada. Tipos diferentes de proposta podem seguir caminhos diferentes.'}
]

export const glossary = [
  ['Bancada','Grupo de parlamentares ligado por partido, estado ou interesse comum.'],
  ['Comissão','Grupo menor de parlamentares que analisa assuntos específicos antes de muitas decisões.'],
  ['Constituição','Conjunto de regras fundamentais do país. Todas as outras leis devem respeitá-la.'],
  ['Emenda','Proposta de alteração em um texto que está sendo discutido.'],
  ['Federação','Forma de organização em que União, estados, Distrito Federal e municípios têm autonomia nos limites da Constituição.'],
  ['Mandato','Período em que uma pessoa eleita exerce o cargo.'],
  ['Orçamento público','Plano que estima receitas e autoriza despesas do governo por um período.'],
  ['Plenário','Reunião ou espaço em que o conjunto de parlamentares debate e vota.'],
  ['Projeto de lei','Proposta que ainda precisa passar pelo processo legislativo para poder virar lei.'],
  ['Sanção','Concordância do chefe do Executivo com um projeto aprovado pelo Legislativo.'],
  ['Veto','Discordância do chefe do Executivo com todo ou parte de um projeto aprovado. O Legislativo pode analisar essa decisão.'],
  ['Voto nominal','Votação em que fica registrado como cada parlamentar votou.']
]

export const quiz = [
  {question:'O poste da sua rua está apagado há semanas.',answer:'prefeito',options:['prefeito','governador','presidente'],explanation:'Iluminação de via municipal costuma ser um serviço da prefeitura. Também é possível cobrar fiscalização dos vereadores.'},
  {question:'Uma escola da rede estadual está sem manutenção.',answer:'governador',options:['prefeito','governador','senador'],explanation:'A gestão da rede estadual cabe ao governo do estado. Deputados estaduais podem fiscalizar o Executivo estadual.'},
  {question:'Você quer acompanhar uma proposta de lei nacional.',answer:'deputado-federal',options:['vereador','deputado-estadual','deputado-federal'],explanation:'Deputados federais e senadores debatem leis nacionais. O caminho exato depende de onde a proposta tramita.'},
  {question:'Você quer cobrar fiscalização da prefeitura.',answer:'vereador',options:['vereador','senador','presidente'],explanation:'Vereadores fiscalizam o Executivo municipal e discutem o orçamento da cidade.'},
  {question:'A reclamação é sobre atendimento de um órgão federal.',answer:'presidente',options:['prefeito','governador','presidente'],explanation:'O primeiro caminho é o próprio órgão federal e seus canais de ouvidoria. Politicamente, a administração federal integra o Executivo da União.'}
]
