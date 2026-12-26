# Changelog

Todas as mudanças notáveis deste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

## [1.52.0] - 2026-12-26

### Adicionado

- **Backup:** botão para ver a senha digitada em todas as janelas.
- **Backup diário em vários destinos** (Ferramentas › Admin › Backup): MEGA, Google Drive e servidor FTP ou FTPS, até 9 contas de cada, com horário e quantidade de cópias próprios. Fazer agora, testar, conectar de novo e desconectar pela tela, com última cópia, próximo envio e espaço livre. Nova tentativa a cada hora quando um destino falha, até 4 no dia, sem repetir os demais.
- **Finalizar OS:** a janela mostra o texto completo que vai para a OS (causa, solução, sinal, material e recolhidos), atualizado enquanto o técnico escreve.
- **Estoque do técnico:** o depósito é reconhecido pelo usuário vinculado a ele no Controllr, sem escolher no Setor de estoque, mesmo que o técnico não tenha permissão para ver os vínculos. A escolha manual vale, menos quando o Controllr já dá o depósito a outro usuário.

### Alterado

- **Aba Fotos da OS** passa a se chamar **Finalizar**.
- **Material usado na OS, botões − e +:** pressionados, mudam a quantidade até soltar.
- **Material usado na OS, lista:** só o que tem saldo no depósito de quem está no app, em qualquer nível de acesso. Sem depósito, a lista padrão não aparece mais.
- **Material usado na OS:** a quantidade é digitada (ex.: 88 m), e os botões somam de 1 em 1 também na fibra, que ia de 10 em 10.
- **Barra de atalhos do atendimento** (Cliente, OS, Conexão, ONU e Financeiro): sem a seta de voltar.
- **Meu estoque:** material zerado aparece como "Sem saldo", não "Acabando".
- **Backup diário no MEGA:** com o primeiro destino conectado na tela, o envio anterior (`deploy/backup-mega.sh`) para sozinho. As cópias dele continuam na pasta do MEGA. Firmwares seguem em arquivo separado, só quando mudam.

### Removido

- **Pedido de material** pelo app, em Meu estoque e no Setor de estoque. O abastecimento continua no Setor de estoque.

### Corrigido

- **Estoque do técnico:** OS reaberta e baixa excluída direto no Controllr: finalizar de novo com a mesma quantidade não saía do estoque.
- **Material usado na OS:** sem internet e sem cópia do estoque no aparelho, a tela avisa que ele não foi carregado, em vez de dizer que falta depósito. Em "Outro item", o nome de um material do estoque agora sai do saldo.
- **Backup no Google Drive:** trocar de aplicativo para digitar o código não interrompe mais a conexão.
- **Pedir apoio e demais janelas:** os botões ficam sempre à vista, acima da barra de navegação do Android.

### Segurança

- **Contas do backup:** ficam com um usuário próprio do sistema. O app só repassa o que foi digitado e não consegue ler as senhas depois. Conectar, alterar e desconectar pedem a senha do Controllr e ficam na Auditoria.

## [1.51.0] - 2026-12-25

### Adicionado

- **Backup** (Ferramentas › Admin, só admin): baixar os dados do app num arquivo só (`.bkp`) e importar depois de reinstalar. Mostra o que há no arquivo antes de confirmar, guarda uma cópia do estado anterior e reinicia o serviço sozinho.
- **Senha de backup:** o arquivo é cifrado e recusado se tiver sido alterado ou estiver incompleto. Baixar, importar e trocar a senha pedem a senha do Controllr e ficam na Auditoria.
- **Instalador:** pergunta o usuário administrador na primeira instalação.
- **Rompimento pelo OTDR, medição na rota do cabo:** em "Medido em", a localização do técnico ou um ponto escolhido no mapa (pino que se arrasta sobre o cabo), até a caixa de destino. A precisão do GPS entra na faixa provável; longe do cabo, não calcula.
- **Rompimento pelo OTDR, dois na mesma rota:** quando as leituras dos dois lados não fecham com o projeto, marca os dois pontos e avisa. As marcas ficam no mapa até apagar ou fechar o app, e cada uma é registrada separadamente.

### Alterado

- **Rompimento pelo OTDR, conferências:** leitura que passa do fim mas cabe na reserva pode ser marcada no fim do cabo; leituras que somam mais que o cabo geram aviso; a marca sai do mapa quando o registro é concluído ou excluído.
- **Backup diário no MEGA:** com a senha definida, os dados vão no mesmo `.bkp` cifrado, com cópia íntegra do banco de campo mesmo com o app em uso. Firmwares seguem em arquivo separado.

## [1.50.0] - 2026-12-24

### Adicionado

- **Foto da câmera com carimbo:** número da OS, data, hora (HH:mm:ss) e coordenadas do GPS com a precisão no rodapé da foto, no chamado e na aba Fotos da OS. Sem GPS, o carimbo informa "Localização indisponível". Galeria e arquivo seguem sem carimbo.
- **Chamado e aba Fotos da OS:** botão para excluir mensagem ou anexo enviado pelo próprio técnico, com confirmação e só com o chamado aberto; o admin exclui de qualquer um. Nova ação em Permissões ("Excluir mensagem e anexo"), bloqueada até o admin liberar, e registro na Auditoria.
- **Fotos obrigatórias:** foto excluída do chamado volta a faltar na aba Fotos, e a OS não finaliza sem ela.
- **Rompimentos:** registro com ponto, causa, três fotos e andamento até o reparo; histórico com aviso de cabo que rompe com frequência; lista dos clientes afetados, por CTO, para ligar ou enviar ao escritório.
- **Vizinhos da CTO na OS:** quem está online na mesma caixa, com o sinal, para separar problema do cliente e problema da CTO.
- **OS anteriores:** causa, solução e sinal das últimas, com aviso de cliente reincidente em 60 dias.
- **Finalizar:** causa e solução por botões em suporte e troca de endereço; material usado (menos em retirada); roteiro obrigatório na instalação, sem repetir as fotos obrigatórias, que seguem no cartão delas.
- **Retirada:** equipamentos recolhidos, do contrato, pela etiqueta ou incluídos à mão, no texto da finalização e na Auditoria. Não altera o estoque do Controllr.
- **Conferir cadastro:** telefone, endereço, localização, ONU, CTO e porta, item a item.
- **Pedir apoio:** aviso no celular de outro técnico ou do escritório, com cliente, CTO e localização.
- **Rota do dia:** OS na melhor ordem, respeitando os horários marcados, com ordem manual e abertura no Maps.
- **Sem internet:** OS salvas no celular; etapas e finalização ficam em fila e são enviadas quando a conexão volta, com o horário em que foram feitas.
- **Ficha da CTO e da caixa de emenda:** fotos, observações, serviços e histórico.
- **Potência por porta:** medidas da CTO contra o esperado e contra as outras portas.
- **Sinal piorando:** leitura diária às 5h, com CTOs e clientes em queda.
- **Preventivas:** sugestões pelo sinal e pelos rompimentos, com clientes, o que fazer, o que falta registrar e última visita, agendadas para um técnico. Ficam no app, sem OS no Controllr.
- **Indicadores (admin):** OS, tempo médio, retornos, causas, rompimentos e CTOs com mais OS.
- **Meu estoque** (Ferramentas): saldo do depósito do técnico no Controllr, item acabando e pedido de material.
- **Setor de estoque** (permissão nova, fechada por padrão): pedidos, abastecimento por transferência entre depósitos, depósito e consumo de cada técnico, baixas não lançadas.
- **Material usado** na OS lista o estoque do técnico e dá baixa no Controllr ao finalizar, com ou sem saldo; desfazer a finalização devolve o material. Técnico sem depósito segue com a lista padrão.
- **Voltar** no topo das telas fora do rodapé (Ferramentas, mapas, estoque, preventivas e demais), na OS, no cliente e no chamado, para o iPhone, que não tem botão do sistema.
- **Rede óptica**: edição de cabo de fibra (ramal, fibras, metragem, destinos e traçado no mapa), com permissão nova ("Editar cabos de fibra"), fechada por padrão, auditoria e desfazer.

### Alterado

- **Rede óptica, rompimento pelo OTDR:** faixa provável destacada no mapa, conforme as reservas do cabo; leitura que passa do fim continua no cabo seguinte, escolhido pelo técnico; segunda leitura opcional (caixa identificada no traço ou medição pelo outro lado) para estreitar a faixa; aviso quando a metragem do nome difere do traçado; envio do local pelo WhatsApp. Distância aceita ponto de milhar ("1.234").
- **Início** com atalhos em grade, na ordem atendimento, rede e manutenção: estoque, potência, rompimentos, preventivas, sinal piorando e firmwares a um toque, com o número do que pede atenção.
- **Ferramentas**: a aba Campo virou Rede e Estoque.
- **Clientes offline**: aviso de queda em PON na própria tela (saiu do Início) e lista sem os títulos de período, que repetiam o filtro.

### Corrigido

- **Leitor de etiqueta:** usa a câmera traseira principal, com foco automático, em alta resolução; ignora o código comercial do produto (EAN/UPC), que não identifica o aparelho.
- **OS feita sem internet:** duração e deslocamento usam a hora em que cada etapa foi feita; antes ficavam zerados e fora da média dos Indicadores.
- **Auditoria:** ação recusada no projeto da rede aparece com o nome da ação.

## [1.48.0] - 2026-12-24

### Adicionado

- **Rede óptica:** tela nova para a infraestrutura, com o projeto da rede (KMZ) no mapa: backbone, derivação, emendas, splitters, reservas e POP. Tem permissão própria e começa bloqueada.
- **Rede óptica, cabos e caixas:** o toque mostra fibras com cor e destino, metragem, descrição e rota; há busca por CTO, caixa e cabo, e destaque do ramal da CTO escolhida.
- **Rede óptica, rompimento pelo OTDR:** o técnico informa onde mediu, o sentido e a distância, e o mapa marca o local aproximado, com rota.
- **Rede óptica, quedas por fibra:** CTOs do mesmo ramal que perderam sinal juntas, com o trecho de cabo suspeito no mapa (falta de energia não conta).
- **Rede óptica, emendas e reservas próximas:** as mais perto do técnico, só ao tocar em "Buscar".
- **Rede óptica, caixas de emenda:** cadastrar, mover, editar e excluir pelo app, com a permissão "Editar CEO do projeto" (começa bloqueada).
- **Rede óptica, conferência com o Controllr (só admin):** CTOs com posição, portas, cor ou nome diferentes, em só um dos lados ou a mais de 20 m do cabo, com "Atualizar projeto".
- **Rede óptica, projeto (só admin):** enviar e baixar o KMZ, "Desfazer" a última alteração e cópia das 30 últimas versões; o envio é recusado se o projeto mudou no app depois do último download.
- **Rede óptica, CTO:** cadastrar, editar ou excluir no app também grava no projeto do servidor.
- **Rede óptica, sem internet:** abre a cópia salva no aparelho, sem a imagem de satélite; a cópia sai ao deslogar, ao perder a permissão ou em 7 dias.
- **Log do Controllr (só admin):** log geral do sistema em Ferramentas e log de cada cliente na aba Log do cadastro, com filtro por período, área, origem, usuário e texto.
- **Equipamentos do contrato:** a aba Contratos do cliente mostra os equipamentos vinculados (roteador, ONU etc.), com MAC, número e comodato.
- **Permissões de firmware:** "Enviar firmware" (enviar, criar pasta e renomear) e "Excluir firmware" podem ser liberadas por perfil ou por técnico em Permissões; começam bloqueadas e o admin continua com tudo.
- **Mover firmware:** arquivos e pastas mudam de lugar pelo menu do item, com registro na auditoria.
- **Observação do firmware:** texto curto (até 200 caracteres) abaixo do arquivo, como a versão de hardware atendida; acompanha o arquivo ao mover ou renomear.
- **OS, anexos do chamado:** a aba Fotos mostra os anexos já enviados e os que estão na fila, mesmo de outra visita.
- **OS, foto do atendimento:** novo aviso em "Antes de finalizar", sem impedir a finalização.
- **OS, Ler sinal:** botão na aba Conexão atualiza só a sessão e o sinal da ONU.
- **Lista de OS, técnico:** quem vê OS de mais de um técnico passa a ver o responsável e a filtrar por ele.
- **Selos nos firmwares:** Beta e Intermediário aparecem na lista, lidos do nome do arquivo.
- **Potência óptica, preencher pelo cliente ou pela CTO:** busca o sinal lido, a distância medida pela OLT, a potência da PON e os splitters; o que não for encontrado fica indicado para conferir.
- **Teste de conexão:** em Ferramentas, tempo de resposta, variação e consultas sem resposta deste aparelho até o servidor do app.
- **Suportes fechados:** nova tela do admin em Ferramentas, com período, busca, conversa, anexos e OS.

### Alterado

- **Buscar e lista do Início:** resultados por grupo, clientes primeiro, em ordem alfabética, com leitor de código; avisa quando há mais de 15 clientes com o nome.
- **Demais buscas (Mapa de CTOs, Rede óptica, Conexão, CTO, ONU, Registrar cliente e cálculo de potência):** mesma lista por grupo, com a quantidade.
- **Lista de OS:** filtros em uma linha, dia da semana e tempo parado em cada data; o cartão abre também pelo teclado e pelo leitor de tela.
- **OS:** mesmo título e mesmo selo da lista; a aba "Acesso" passa a "Conexão".
- **Chamado:** mostra quem escreveu, separa por dia e põe as mensagens do técnico à direita; explica quando está fechado ou não carregou.
- **Telefone e observação de fatura:** fechar com texto digitado pede confirmação.
- **Cliente e Financeiro:** atualizar não apaga a tela.
- **Sair:** o celular deixa de receber os avisos de OS; voltam no próximo login. Sessão expirada mantém os avisos.
- **Avisos informativos:** não aparecem mais em vermelho, como erro.
- **Toque:** áreas maiores em copiar, link do roteador e Auditoria.
- **Lista de OS:** o vermelho fica no tempo parado e na hora; "Perto de mim" ordena pela distância em linha reta e mostra as sem localização no fim.
- **OS:** números da OS e do protocolo no fim do cartão, com cópia; etapas e botões sobem.
- **CTOs nas buscas:** portas livres ou "Lotada".
- **Conexões PPPoE nas buscas:** aviso quando há mais de 15.
- **Chamado:** categoria igual ao título não se repete.
- **CTO da conexão:** campo "Nome da CTO"; a lista não tem mais a seta.
- **Computador:** conteúdo em coluna central de 720 px; os mapas usam a tela toda.
- **Código:** cerca de 800 linhas sem uso retiradas, sem mudança nas telas; saíram as chamadas do cliente do Controllr que o app não usava, entre elas criar cliente e contrato.
- **Ferramentas:** guias Campo, Testes e Admin; Meu IP mais curto, com botão de copiar e "Ver detalhes"; saíram os atalhos do teste de Bufferbloat e do verificador de porta aberta.
- **Mapa de CTOs:** só as CTOs, sem o traçado dos cabos; de longe, os marcadores diminuem.
- **Download de firmware:** tocar no arquivo mostra nome, tamanho e observação antes de baixar.
- **Busca de firmwares:** também encontra pastas.
- **Descrição do problema:** fica no topo da OS, visível em todas as abas.
- **Anexo no chamado:** sem internet, vai para a fila e sai quando a conexão voltar, como na OS.
- **Formulários:** campos de endereço, telefone e observação de fatura com rótulo associado, para leitores de tela.
- **Lista de OS:** cliente e endereço em linhas separadas, quantidade no título do dia, selo "Atrasada" sem repetir a data; se a atualização falhar, a última lista continua na tela.
- **Clientes offline:** cartões mais baixos, tempo offline e última conexão na mesma linha, "Sem CTO gravada" junto do contrato, aviso quando a leitura do motivo falha e rótulo "Conexão" inteiro em celular estreito.
- **Fonte única:** PPPoE, IP, serial, protocolo e coordenadas usam a mesma fonte do restante do app; só a senha à mostra segue monoespaçada.
- **Dependências do app** atualizadas, incluindo o TypeScript 7.1.
- **Clientes offline e Auditoria:** a lista mostra 20 por vez, com "Ver mais"; ao voltar para a tela, continua de onde estava.

### Corrigido

- **Lista de OS:** tocar em qualquer parte do cartão abre a OS.
- **OS certa:** chamado com duas OS abre a que foi tocada (lista, Início, aviso, barra e histórico); chamado com mais de 5 OS mostra todas ao app.
- **OS e chamado fechados no Controllr:** aparecem com a tela aberta, em até 1 minuto.
- **CTO da conexão:** não salva sem escolher a CTO na lista; a porta não vai mais para a CTO antiga.
- **Porta 0:** conta como sem porta no fechamento da OS e nas telas.
- **Histórico da conexão:** falha não aparece mais como "Nenhuma sessão"; trocar o período rápido mostra só o último.
- **Conexão:** mostra "Bloqueado" como a tela do cliente.
- **Histórico de OS do cliente:** OS finalizada não aparece mais como "Aberta".
- **Telefones da OS:** os mesmos do Início.
- **WhatsApp "Concluído":** só diz que a internet funciona com a conexão online.
- **Versão nova:** o aviso aparece mesmo com anexos na fila.
- **Login:** se as permissões não chegarem, o app tenta de novo sozinho.
- **Barra do atendimento, OS:** não reabre mais uma OS já finalizada ou fechada; procura outra OS aberta do cliente ou avisa que não há.
- **Quedas por fibra:** avisa quando a atualização falha e as quedas na tela são da última leitura.
- **Financeiro sem cliente:** informa que falta o cliente, em vez de "Nenhuma fatura encontrada".
- **Meu IP:** mostra o IP mesmo quando a consulta de provedor e cidade falha, e informa quando a rede não tem IPv4 ou IPv6 detectado.
- **Auditoria de firmwares:** excluir ou renomear uma pasta aparece como ação em pasta, e não em arquivo.
- **Sinal ao finalizar a OS:** a leitura é refeita ao abrir a janela e mostra a hora em que foi feita.
- **Consulta que falha na OS:** aparece como "Não foi possível consultar", com nova tentativa, e não como defeito do cliente nem como pendência na auditoria.
- **Endereço, contrato e conexão da OS:** o app não troca mais pelo primeiro do cadastro sem avisar.
- **Mensagem "Concluído":** em OS de retirada, informa a retirada do equipamento em vez de dizer que a internet está funcionando.
- **Conexão, busca por PPPoE:** abre direto só o usuário idêntico; com parte do nome, mostra a lista em vez de abrir o primeiro parecido.
- **Projeto da rede no mapa:** cabos e caixas aparecem no mapa inteiro, e não só a 1,5 km do centro.
- **Mapa de CTOs:** "Usar esta CTO" não fica mais com a conexão do cliente anterior.
- **ONU e Conexão:** resposta demorada de outro cliente não volta para a tela.
- **Fila de anexos:** recusa do servidor não apaga a foto na hora; nova tentativa por até 24 horas e aviso em qualquer tela se for retirada.
- **Abrir o app sem internet:** mostra "Sem conexão com o servidor" em vez do login; volta sozinho.
- **Sessão:** erro momentâneo do Controllr não desconecta mais o técnico.
- **Consultas que falham:** cadastro do cliente, diagnóstico da conexão, buscas e Minhas OS avisam a falha em vez de mostrar "nenhum" ou "nada encontrado".
- **ONU por PPPoE:** usuário curto ou comum não aparece mais como sem ONU.
- **Início, próxima OS:** usa o endereço da OS e avisa quando ela não informa um.
- **CEP:** depois de uma falha, digitar o mesmo CEP consulta de novo.
- **Permissões:** exceção igual ao perfil não aparece mais como exceção.

### Segurança

- **Servidor:** o serviço não altera mais o próprio código; grava só em configuração, firmwares, registros e dados.
- **Backup diário:** configuração, projeto da rede, permissões, auditoria e firmwares, no MEGA (`deploy/backup-mega.sh`).

## [1.46.0] - 2026-12-19

### Adicionado

- **Editar CTO:** sigla, hub e número da CTO podem ser alterados no Mapa de CTOs; o nome é refeito no padrão e a troca vai para a auditoria.

### Alterado

- **Sinal da OLT:** faixa do RX da OLT passou a ser boa até −27 dBm, atenção até −29 dBm e crítica abaixo disso.
- **Pendências ao finalizar a OS:** só itens pendentes entram na lista; sinal em atenção aparece apenas no quadro "Antes de finalizar".
- **Sessão do técnico:** o backend renova o lease do Controllr a cada 5 minutos; o técnico fica conectado até 30 minutos sem uso, sem novo login (`SESSAO_INATIVIDADE_MINUTOS`, `CONTROLLR_RENOVACAO_SEGUNDOS`).

### Corrigido

- **Janelas fora da tela:** as janelas de template da ONU, de ONU aguardando registro e de fotos da OS (ver foto e sem foto) abriam abaixo da área visível; agora abrem sobre a tela, como as demais.

## [1.45.0] - 2026-12-16

### Adicionado

- **Auditoria mais detalhada:** cada ação registra a versão do app e o aparelho; início e fim da OS registram a distância até o endereço do cliente e o tipo de serviço; a finalização registra deslocamento, duração, conexão online ou offline e as pendências do quadro "Antes de finalizar".
- **Ações recusadas na auditoria:** tentativa que o Controllr recusou aparece com o que foi tentado e a resposta.
- **Busca da auditoria:** ignora acentos, aceita várias palavras e procura só nos valores.
- **Auditoria leva à tela:** tocar no cliente, no chamado, no serial ou no PPPoE abre a tela correspondente (registros antigos ganham o cliente pela conexão, quando o nome confere); tocar na CTO filtra por ela.
- **Limite de sinal crítico configurável:** o sinal da ONU é crítico abaixo do limite do Coletor de OLTs; sem ele, do RX mínimo do plano no Controllr; sem os dois, −25 dBm. Vale nas cores de sinal do app e no filtro da auditoria, que guarda o limite usado na finalização.
- **Todas as OS do cliente (só admin):** aba "OS" na tela do cliente com as OS abertas, encerradas e canceladas, mais novas primeiro; tocar abre a OS.
- **Filtros de problema e agrupamento:** sem localização, longe do cliente, finalizada com sinal crítico ou offline; "Agrupar por chamado" junta as etapas num cartão com deslocamento e duração.
- **Tirar a CTO da conexão:** o X no campo da CTO deixa a conexão sem CTO ao salvar (antes só dava para limpar a porta).
- **Firmwares:** Ferramentas › Firmwares lista os arquivos por pasta (fabricante e modelo), com busca por fabricante, modelo ou versão; o técnico baixa pelo app. O admin envia arquivos (com progresso), cria pastas, renomeia e exclui. Permissão própria em Permissões; envios, exclusões e downloads ficam na Auditoria.

### Corrigido

- **Sinal na finalização:** o servidor lê a ONU pelo PPPoE da conexão da OS, inclusive a ONU ativada depois de abrir a OS; ONU sem leitura não aparece mais como 0 dBm.
- **Finalização protegida:** falha ao ler os dados extras da auditoria não devolve mais erro com a OS já finalizada.
- **OS do cliente:** a data mostrada segue a situação (cancelada, encerrada ou agendada) e a lista não mostra a do cliente anterior ao trocar.

## [1.44.0] - 2026-12-16

### Adicionado

- **Permissões numa janela só:** após o login, localização e avisos de OS são pedidos juntos, só os que faltam.
- **Assinatura sem digitar:** "Assinar contrato agora" abre a página de assinatura com o documento e o código já conferidos.
- **Copiar código do contrato:** botão de copiar ao lado do código de assinatura em Cliente › Contratos.

### Corrigido

- **Ícone dos avisos na barra do Android:** chave de boca no lugar do quadrado branco.
- **Lista de OS mais rápida:** com muitas OS, vêm em páginas de 200, e as páginas depois da primeira são buscadas ao mesmo tempo.
- **Localização na auditoria:** com a permissão pendente, a ação de campo pede a localização e a janela de permissão volta a cada abertura do app; a auditoria mostra por que a ação ficou sem local.

## [1.43.0] - 2026-12-16

### Adicionado

- **Motivo do cliente offline:** a lista e o mapa de Clientes Offline mostram por que cada cliente está fora (queda na
  PON, sem energia/DGI, sem sinal/LOS, falha OMCC, ONU online sem PPPoE, sem ONU vinculada), com o passo a verificar.
  Os dados vêm do Controllr e do Coletor de OLTs. Os filtros por motivo e por CTO ficam em dois botões que abrem
  janelas de escolha; o botão CTO indica quantas CTOs têm mais de um cliente offline.
- **Situação do cliente na OS:** o topo da OS mostra como está o cliente naquele momento e o que verificar: contrato
  bloqueado (pendência financeira), conectado, conectado com sinal crítico ou o motivo do offline (o mesmo do Clientes
  Offline). Some com a OS encerrada.
- **Queda na PON no Início:** quando 3 ou mais ONUs da mesma porta caem em 15 min, o atalho Clientes offline avisa em
  vermelho e abre a lista já filtrada. Só são consultados os clientes que caíram na última hora.
- **Posição da CTO sem GPS:** no cadastro e na edição, a posição pode ser marcada com toque no mapa de satélite ou
  informada em coordenadas (aceita o formato e o link do Google Maps). A auditoria registra a origem, e o ponto a mais
  de 5 km da CTO mais próxima ganha aviso.
- **Pedido de localização no primeiro acesso:** após o login, uma janela pede a permissão de localização uma vez por
  aparelho (Permitir / Agora não). Sem ela, as ações de campo ficam sem local na auditoria.

### Alterado

- **Causas de queda com o mesmo nome e orientação em todo o app:** diagnóstico da conexão, histórico de quedas da ONU e
  Clientes Offline usam "Sem energia (DGI)", "Sem sinal (LOS)" e "Falha de gerência (OMCC)", com o mesmo texto
  "Causa: … Verificar …" e os mesmos ícones.
- **Tela de erro:** ícone do app no lugar do emoji.
- **Cadastrar CTO:** a janela informa o que falta preencher enquanto o botão está desativado.
- **Endereço da OS:** mostra o complemento, sem precisar abrir o Editar.
- **Financeiro:** atrasadas primeiro, depois a vencer e pagas; filtro com contagem (Todas, Atrasadas, A vencer, Pagas),
  total em atraso no topo e "Em aberto" passa a "A vencer".
- **ONU sem vínculo:** a tela informa a causa e oferece "Buscar ONU pelo serial".
- **OS:** número da OS, protocolo e endereço copiáveis com um toque; botão "Mapa" do topo retirado (fica "Rota").
- **Cliente:** complemento no endereço e idade dos dados da ONU ("Dados da ONU coletados há X").
- **Lista de OS:** filtro "Hoje" passa a "Até hoje", porque inclui as atrasadas.
- **Instalador (Nginx):** vhost com `http2 on;` no lugar de `listen ... http2`, que gera aviso desde o Nginx 1.25.1;
  em Nginx mais antigo o instalador volta para a forma anterior.
- **Configurações › Localização:** virou interruptor, como o de Avisos de OS nova. Ligar pede a permissão; desligar só
  nas permissões do navegador.

### Corrigido

- **Financeiro:** lia só as 30 faturas de vencimento mais distante; com carnê longo, atrasadas ficavam fora da lista.
  Agora lê todas as páginas (até 300).
- **Barra de baixo:** Cliente e Financeiro abertos pelo atendimento mantêm marcada a aba de origem, em vez de "Início".
- **Localização na auditoria:** com o app recém-aberto, a ação de campo (iniciar OS, registrar etapa, salvar conexão,
  ONU, CTO ou endereço) saía antes da primeira leitura do GPS e ficava sem local. Agora a ação espera a leitura por até
  8 segundos.

## [1.42.0] - 2026-12-08

### Corrigido

- **Senha do Wi-Fi com "|":** sem o nome da rede, a senha com "|" era lida como nome e senha separados; agora volta
  inteira. Espaços no início e no fim da senha são mantidos.
- **Janela de etapa da OS:** tocar fora ou arrastar não fecha mais a janela com texto digitado (o texto se perdia).
- **OS nova no mesmo chamado:** a OS finalizada e ainda não fechada no Controllr passava na frente; agora o chamado
  abre na OS em andamento.

### Alterado

- **Abas da OS:** Resumo, Acesso (antes Conexão), Fotos e Histórico (só as etapas); contato e
  contrato no Resumo, em "Cliente e contrato".
- **Finalizar a OS:** a janela mostra os itens de "Antes de finalizar" ainda sem conferir, com atalho para
  a aba Fotos. A caixa de texto da janela de etapa não encolhe mais com o teclado aberto.
- **CTO e ONU pelo "Antes de finalizar":** depois de salvar a CTO e a porta, ou de registrar o cliente na ONU, o app
  volta para a OS, como já acontece ao marcar a localização.
- **Retirada de equipamento:** OS de desinstalação ou recolhimento não cobra ONU, sinal, PPPoE, CTO nem localização.
- **Abas lembradas por registro:** outra OS, cliente, conexão ou ONU abre na primeira aba.
- **Textos:** cada etapa da OS explica o que registra ("Respondida" confirma ao escritório o recebimento da OS);
  "Offline desde hoje" em Clientes offline; "CTO" no lugar de "Splitter (DP)" na ONU; "Concluídas" no Início sem
  aparência de botão.
- **Dependências:** fastapi 0.165.2, uvicorn 0.56, cryptography 51.0.1, vite 8.4.2 e oxlint 1.97; teto do
  opentelemetry-api retirado (o erro 500 foi corrigido no fastapi e no opentelemetry). Removidos pacotes sem uso
  (@testing-library/user-event e sharp).
- **Interface:** cores fixas trocadas pelas do tema, títulos das janelas em 17 px e arredondamento igual em campos de
  busca, listas e cartões.

## [1.41.0] - 2026-12-07

### Alterado

- **Wi-Fi do roteador:** nome da rede (SSID) e senha seguem em campos separados, mas são gravados juntos na senha do
  Wi-Fi do Controllr, no formato `SSID | SENHA`. O QR Code e o envio pelo WhatsApp separam os dois pelo "|".
- **Sinal óptico:** sem o TX da OLT no Controllr (que manda 0,0 quando não lê), mostra o TX da porta PON lido pelo
  Coletor de OLTs.

### Corrigido

- **Conexão da OS:** em contrato com mais de uma conexão (PPPoE), a OS mostra a conexão indicada nela, e não a
  primeira do contrato.

### Removido

- **Nome da rede no servidor do app:** o arquivo `wifi_nomes.json` deixou de ser lido e gravado.

## [1.40.0] - 2026-12-02

### Mudado

- **Registrar cliente na ONU:** novo layout. Topo em uma linha (fechar, título e "1 de 3 · Cliente"), ONU em uma
  linha e passos em traços finos. Na busca, a folha ocupa a tela e só a lista rola, em grupos (Conexões e Clientes,
  com contagem). O atalho do PPPoE da ONU ficou menor, e o botão Cancelar saiu (o "X" fecha).
- **Teclado:** "Buscar" no teclado fecha o teclado para mostrar a lista inteira; com o campo em foco, um aviso
  mostra quantos resultados há.

### Corrigido

- **Folhas atrás do teclado:** no Android, as janelas que sobem de baixo (Registrar cliente, CTO, Financeiro,
  Cliente, OS, Permissões, ações da ONU) e a tela Editar endereço ficavam em parte atrás do teclado. Agora ocupam só
  a área acima dele e rolam por dentro.

## [1.39.1] - 2026-12-02

### Corrigido

- **Conexão após associar ONU:** o atalho "Conexão" da barra do atendimento abria com o erro "Informe client_pk,
  contract_pk, cpe_pk, username ou dp_pk". A ONU sem vínculo vem com conexão 0, e a tela não atualizava esse valor
  depois de associar. Agora usa a conexão escolhida, e pk 0 não gera atalho.
- **Conexão com pk 0 ou inválido no endereço:** a tela abre vazia, sem o erro do servidor.
- **Detalhes da ONU:** não consulta a conexão quando a ONU não tem vínculo.

## [1.39.0] - 2026-12-02

### Adicionado

- **Excluir CTO:** botão na edição da CTO (Mapa de CTOs), com deslizar para confirmar. Só exclui CTO sem conexão
  gravada nas portas; com conexão, pede para liberar as portas antes. Registra na Auditoria ("Excluiu CTO").
- **Permissão "Excluir CTO":** nova ação na tela Permissões, começa bloqueada em todos os perfis. Sem ela, o botão
  não aparece e o servidor recusa.

### Segurança

- **Mapa da API fechado:** o backend não publica mais `/docs`, `/redoc` e `/openapi.json`. O app não usa essas
  páginas.
- **Varreduras recebem 404:** pedidos a arquivos sensíveis (`.env`, `.git`, `.php`, `wp-*` e afins) não caem mais no
  index.html com 200; o vhost responde 404. `/.well-known` segue liberado para o certificado.
- **Avisos de OS:** um aparelho não toma mais o endereço de notificação de outro técnico (chaves diferentes = 409).
- **Parâmetros com tamanho máximo:** busca, datas, serial, PPPoE e IP recusam textos longos (422).
- **Exemplo do nginx:** `/assets/` e `/api/` repetem os cabeçalhos de segurança, que o `add_header` local anulava.

### Corrigido

- **Conexão com o Controllr:** uma só conexão HTTP reaproveitada pelo backend, sem cookie guardado entre técnicos.
- **Meu IP:** tempo esgotado na consulta de geolocalização responde 502, não erro interno.
- **Sessões gravadas:** uma entrada malformada é descartada e não impede o serviço de subir.
- **Resumo do dia:** lê todas as páginas de OS do dia (até 1000), não só as 200 primeiras.
- **Memória:** limite de chaves no bloqueio de login e no cache da auditoria.
- **Avisos de OS:** aviso que falhou em todos os aparelhos volta no ciclo seguinte, em vez de ser dado como visto.

### Alterado

- **Dependências:** vite 8.4.1, @vitejs/plugin-react 6.3.1 e @testing-library/user-event 14.6.14.

## [1.38.0] - 2026-12-02

### Adicionado

- **Conexão › Roteador:** nome da rede (SSID) guardado no app por conexão, porque o Controllr não tem esse campo,
  com QR Code e envio pelo WhatsApp. A troca do nome entra na auditoria.
- **Portas LAN da ONU** (aba Sinal): lidas pelo Coletor de OLTs ao abrir a ONU (C-DATA, Datacom, ZTE e VSOL): porta
  conectada ou sem cabo, velocidade e duplex, com a causa e o que verificar quando há problema. ONU offline mostra a
  última leitura; sem o Coletor ou com fabricante sem suporte, o cartão não aparece.
- **ONU › Equipamento:** última subida, última falta de energia, tempo online e distância lidos na OLT pelo Coletor.
- **ONU › Histórico do sinal:** uma lista só de quedas, com as do Coletor no período e as últimas que a própria OLT
  guarda (ZTE: 10), sem repetir a mesma queda: resumo por causa, linha do tempo, tempo da volta e quanto tempo a ONU
  estava online antes de cair. Substitui "Última queda registrada na OLT".

### Alterado

- **ONU › Sinal:** um só "Atualizar agora", que lê pelo Controllr e pelo Coletor ao mesmo tempo; cada cartão se
  atualiza quando a sua leitura chega. Liberado a todo técnico (a permissão "Coletor de OLTs" vale só para /olt/).
- **Sessão online:** tempo conectado e consumo em destaque, campos agrupados (Endereços, Concentrador), uma regra de
  fonte para identificadores, tempo em "d h min s" e volume com vírgula; Porta NAS e Circuit ID iguais numa linha.
- **Telas padronizadas:** sinal como "−19,7 dBm" em todas as telas; "Down/Up" vira "Offline/Online"; motivo da queda
  com o mesmo texto da lista; distância e temperatura 0 viram "—"; última queda é a mais recente entre Controllr e
  Coletor; quedas próximas no gráfico viram um selo ("6–9") e os limites vão para a legenda.
- **Textos:** "52 clientes offline", "Atualizado" na mesma linha da contagem na Auditoria, títulos "Acesso PPPoE"
  iguais, linguagem formal em avisos e diagnóstico; dicas dos campos com a mesma fonte e cor e exemplos como "ex.:".
- **Observação da CPE:** uma linha só (Enter não quebra), com a altura acompanhando o texto e sem alça de
  redimensionar.
- **Editar telefone:** permite alterar também a identificação.
- **Auditoria:** "Atualizou dados da ONU" deixa de ser registrado (só consulta, sem impacto).
- **Instalador:** atualiza o projeto antes das perguntas e recomeça sozinho quando o próprio instalador muda; atualiza
  todo o backend para a versão mais nova, como o CI instala e testa.
- **Dependências:** vite-plugin-pwa 2, vitest 5, TypeScript 7, jsdom 31, jest-dom 8, qrcode-generator 2 e
  @types/node 26; backend com mínimos fastapi 0.165, uvicorn 0.55, cryptography 51 e pywebpush 2.5.

### Corrigido

- **Anexos da OS:** nome com espaço, acento ou `#` abria o anexo errado ou falhava.
- **Controllr:** a limpeza do JSON apagava `\/` (barra escapada), cortando URLs e textos com barra.
- **Lista de quedas:** "Offline agora" só na queda mais recente e só com a ONU fora; nas outras, "Volta não registrada".
- **QR do Wi-Fi:** nome e senha com acento em UTF-8.
- **Sessão online:** tempo conectado longo (muitos dias) não é mais cortado em tela estreita.
- **Instalador:** erro em repositório de terceiros no apt não para mais a atualização, e em qualquer erro o serviço
  volta a subir com a versão anterior (antes ficava parado).

### Segurança

- **Auditoria com dados do Controllr:** cliente, PPPoE, OLT, nome da ONU, template e senhas anteriores passam a ser lidos no Controllr antes da ação, nunca aceitos do
  app. Etapa de OS de outro chamado e serial de ONU em outra posição são recusados antes de agir. Reiniciar, remover,
  renomear e associar ONU e as etapas de OS registram cliente e PPPoE.
- **Fila de anexos sem internet:** cada técnico só envia os próprios anexos (antes, outro técnico no mesmo celular
  enviava os do anterior com a própria sessão); rascunhos da finalização somem ao sair pelo botão.
- **Dependências:** `npm audit` e `pip-audit` sem alertas (cross-spawn, glob, minimatch e react-router corrigidos).

## [1.37.0] - 2026-11-30

### Adicionado

- **Histórico do sinal (Coletor de OLTs):** botão "Ler agora pelo Coletor", que lê só esta ONU na OLT e atualiza
  o cartão, e "Última queda registrada na OLT" com horário e causa, para qualquer OLT que informe esses dados
  (aparece mesmo quando a queda é anterior ao Coletor). Queda por OMCC com o passo de reiniciar ou trocar a ONU.

### Corrigido

- **Causa da queda:** "Unknown" informado pela OLT aparece como "Desconhecido".
- **Ler agora pelo Coletor:** a falha mostra o motivo informado pelo Coletor (ex.: ONU trocada ou removida da
  OLT, erro da OLT) em vez de "Sem resposta da OLT".
- **Diagnóstico da conexão:** ONU offline mostra a causa da última queda lida pelo Coletor de OLTs quando o
  Controllr não a traz; "OMCC problem" vira "ONU com falha de gerência (OMCC)", com o passo de reiniciar ou trocar a ONU.

## [1.36.0] - 2026-11-30

### Adicionado

- **Permissões:** tela em Ferramentas, só para admin (`ADMIN_USUARIOS` no servidor, com todos os acessos).
  Perfis com exceção por técnico, perfil padrão para quem entra pela primeira vez, inclusão antes do
  primeiro acesso e registro das alterações (também na Auditoria). Ações: Coletor de OLTs, Auditoria,
  remover/associar/reiniciar e renomear ONU, cadastrar/editar CTO, ver Financeiro, liberação de confiança,
  desfazer etapa da OS, Clientes offline e Mapa de CTOs. O bloqueio vale no servidor do app (o Controllr
  não muda): ação bloqueada aparece com cadeado e avisa ao tocar; tela bloqueada sai do menu. Guarda em
  `config/permissoes.json`; na primeira subida importa `AUDITORIA_USUARIOS` e `COLETOR_USUARIOS`.
- **Aviso com Desfazer:** os avisos do app aceitam um botão de ação.
- **Histórico do sinal (ONU › Sinal):** gráfico de 24 horas, 7 dias e 30 dias da ONU e da OLT vindo do Coletor
  de OLTs, com média, pior e melhor valor, quedas numeradas com o motivo e o tempo até voltar, e aviso de queda
  brusca que não voltou (fibra dobrada, conector, emenda). A leitura atual continua a do Controllr; sem o Coletor
  a tela fica como antes. No servidor: `COLETOR_URL` e `COLETOR_SERVICO_TOKEN` no `backend.env`.
- **Diagnóstico com queda geral na PON:** com a ONU sem link e 3 ou mais ONUs da mesma PON caindo nos últimos
  15 minutos, a Conexão avisa que o problema é na rede, mostra a PON em quadrados e oferece "Avisar o escritório"
  pelo WhatsApp.
- **Sinal antes × depois na OS:** o servidor lê o sinal no Controllr ao iniciar a OS (como já fazia ao finalizar)
  e a janela de finalizar compara as duas leituras.

### Alterado

- **Janelas padronizadas:** todas as folhas de baixo usam a mesma base (largura, alça, desfoque, animação
  e margem da área de gestos do iPhone).
- **Leitura:** nenhum texto abaixo de 12 px (fora a barra de baixo), rótulos sem caixa alta, títulos de
  lista vazia sem ponto final e foco do teclado na cor do app em todo o app.
- **Barra de baixo:** o marcador desliza sem o quique.
- **OS atrasada:** a faixa vermelha à esquerda virou borda inteira e selo com o tempo de atraso
  ("Atrasada há 2 h", "desde ontem"), também em Minhas OS de hoje e no detalhe da OS.
- **Barra do atendimento:** nova ordem Cliente, OS, Conexão, ONU, Financeiro.
- **Filtros:** mesmo desenho das abas (trilho cinza, opção ativa com borda) e opção ativa com mais
  contraste nos dois.
- **Interruptor:** 40×24, o mesmo tamanho do Coletor de OLTs.
- **Acessos do técnico:** buscados uma vez, ao entrar (antes, a cada tela).
- **Configuração em /opt:** `backend.env`, `install.conf` e `projeto.kmz` passam de `/etc/supersonic-tecnico` para
  `/opt/supersonic-tecnico/config/` (fora do git). O instalador move os arquivos e apaga a pasta antiga.
  O vhost inclui o Coletor de OLTs de `/opt/coletor-olt/config/web/`.

### Segurança

- **Coletor de OLTs só para liberados:** o atalho e o acesso a /olt/ valem só para os usuários em
  `COLETOR_USUARIOS` no servidor (vírgulas; `*` = todos; vazio = ninguém), como na Auditoria.

### Corrigido

- **Portas da CTO:** os pontos de situação do contrato seguem o tema; o preto (cancelado) sumia no escuro.
- **Configurações:** o avatar mostra as iniciais do nome do Controllr, igual ao Início.
- **Busca de cliente:** campo com letra de 16 px (no iPhone, menor que isso dá zoom ao tocar).

## [1.35.0] - 2026-11-29

### Adicionado

- **Clientes offline no mapa:** aba Mapa na tela Clientes offline, com os mesmos filtros da lista. Cliente com coordenada (endereço ou GPS do equipamento) em bolinha vermelha, ligado por tracejado à CTO; CTO na cor da fibra com a contagem de offline. Tocar abre a CTO (Rota, Ver portas e os offline dela) ou o cliente (Rota e Conexão). Clientes sem localização são contados abaixo do mapa.

### Alterado

- **Cadastro do cliente:** contratos desativados, as conexões ligadas a eles e as conexões desabilitadas não aparecem mais (cancelados e bloqueados continuam).
- **Puxar para atualizar:** não dispara mais ao arrastar ou pinçar um mapa.
- **Atualização do app:** versão nova que chega até 15 s depois de abrir ou voltar ao app recarrega na hora (sem campo em uso); com o app na tela, procura versão nova a cada 5 minutos. Não é mais preciso sair e entrar para pegar a versão nova.

### Removido

- **Início:** atalho "Continuar atendimento" (a barra do atendimento já liga as telas do cliente).

## [1.34.0] - 2026-11-28

### Adicionado

- **Mapa de CTOs:** campo Descrição no cadastro e na edição da CTO (gravado na descrição do Controllr; vazio fica como antes).

### Alterado

- **Cadastro de CTO:** o nome montado e o aviso "Escolha o setor e informe o hub e o número." usam a mesma fonte do restante da janela; botão do mapa agora diz "Cadastrar CTO".
- **Mapa de CTOs:** retirado o filtro "Só com porta livre" (a lista das mais próximas já mostra as portas livres de cada CTO).
- **Títulos padronizados com o menu:** "OS" (antes "OS / Suporte") e "Clientes offline".
- **Código revisado:** comentários reduzidos a notas curtas, sem código morto nem estilos sem uso.

### Corrigido

- **Rolagem travada nas janelas:** as janelas da OS (escolha de OS), do chamado, do QR do Wi-Fi e da CTO agora travam a rolagem da tela de trás, como as demais.

### Removido

- **Rotas do servidor sem uso no app:** criar e excluir endereço, localização do equipamento, cancelar e reabrir OS e lista de chamados.

## [1.33.0] - 2026-11-28

### Adicionado

- **Abrir o roteador pelo IP:** ícone ao lado do IP do cliente (Sessão online, Rede, cliente, OS e ONU) que abre o roteador no navegador, na porta gravada no acesso ao roteador (443 e 8443 abrem em https).
- **Auditoria:** as ações de campo (OS, conexão, ONU e endereço) gravam a localização do técnico, com a precisão e a idade da leitura, e a tela Auditoria mostra o local com link para o mapa. Usa a última leitura do GPS (não atrasa a ação) e só com a permissão de localização já concedida.
- **Conexão › Resumo:** cartão "Por que está sem internet?" no topo, que cruza contrato, conexão, sessão PPPoE, estado e sinal da ONU e quedas dos últimos 7 dias e mostra o veredito, o próximo passo e um atalho para ele.
- **ONU › Credenciais › Wi-Fi:** QR Code para o cliente conectar pela câmera e botão para enviar a rede e a senha pelo WhatsApp.
- **Anexos na fila:** aviso no topo com a quantidade de anexos aguardando envio (junto do "Sem conexão com a internet" ou sozinho).
- **Configurações:** estado da permissão de localização (permitida, negada com o caminho para liberar, ou toque para permitir).
- **Auditoria:** busca por cliente, PPPoE, serial ou número da OS, e exportação do que está na tela em CSV (abre no Excel).
- **Barra do atendimento:** no topo de Cliente, Conexão, ONU, OS e Financeiro, com as cinco telas do cliente atendido (no lugar do título da tela). Trocar por ela não empilha telas, então um Voltar devolve à lista de onde o técnico veio. OS abre direto a OS aberta do cliente ou mostra a escolha quando há mais de uma.
- **Início:** "Continuar atendimento" volta direto à última tela do cliente que estava aberto (até 12 horas; some ao sair da conta).
- **Ferramentas › Potência óptica:** sinal esperado na ONU pela potência da porta PON, splitters, distância, conectores e emendas, comparado com o sinal lido.
- **Mapa de CTOs:** cartão da CTO tocada com ocupação, cor da fibra, distância, conexões online e offline, Rota, grade de portas e "Usar esta CTO" para o cliente buscado (abre a Conexão dele na aba CTO com a CTO e a porta escolhidas, faltando salvar).
- **Mapa de CTOs:** ponto na cor da fibra da CTO (tom ABNT); filtro "Só com porta livre"; "Mostrar mais"; distância "em linha reta"; mapa ampliado em tela cheia; busca de CTO pelo nome no mesmo campo do cliente.
- **Mapa de CTOs:** cadastrar CTO nova (setor, hub, número, capacidade 8 ou 16, cor e posição pelo GPS, nome no padrão do setor) e editar posição, cor e capacidade. As cores ficam nas 12 do código ABNT; as cores antigas, escolhidas à mão, são reconhecidas pela mais próxima. Depende da liberação de ACL do técnico no Controllr. CTOs sem localização aparecem numa lista para gravar a posição.

### Alterado

- **Atalhos duplicados:** os atalhos que a barra do atendimento substitui saíram das telas (nome do cliente na Conexão, na ONU e na OS, "Detalhes" da ONU e ícones de ONU/Conexão ao lado do PPPoE, "Ver conexão completa" na OS, OS e Financeiro no topo do cliente).

### Corrigido

- **Login:** bloqueio de tentativas erradas por IPv6 conta o prefixo /64 (trocar de endereço não zera mais o bloqueio), teto de 15 erros por usuário somando todos os endereços e bloqueio de 5 minutos.
- **Controllr fora do ar:** o login com o Controllr fora do ar ou respondendo errado mostra "Servidor indisponível" e não conta como senha errada.
- **Anexo do chamado com sinal ruim:** tempo-limite de 60 segundos em vez de deixar a tela presa.
- **Erros em português:** os erros do Controllr aparecem em português claro (sem permissão, porta em uso, campo obrigatório etc.), sem a lista crua.

## [1.32.3] - 2026-11-28

### Corrigido

- Instalador: recria o venv do backend quando ele foi criado com outra versão do Python (ex.: depois de atualizar o Debian 12 para o 13). Antes, o venv antigo era mantido e o serviço do backend não subia.

## [1.32.2] - 2026-11-25

### Alterado

- Editar endereço: o Complemento virou campo de três linhas, para descrições longas não ficarem cortadas.

### Corrigido

- OS transferida de técnico: a tela da OS mostrava "Responder" mesmo com a OS já respondida e iniciada pelo técnico anterior. Sem evento da etapa no chamado, vale a data gravada na própria OS, como a lista de OS já fazia.

## [1.32.1] - 2026-11-24

### Alterado

- **Técnico identificado nas mensagens ao cliente:** "A caminho", "Cheguei" e "Concluído" passam a dizer quem é o técnico, pelo primeiro nome do cadastro no Controllr (ex.: "Olá, Maria! Sou Edson, técnico da SUPERSONIC, e estou a caminho do seu endereço."). Se o usuário não tiver nome no Controllr ou não puder consultar a lista de usuários, vale o usuário de acesso com a inicial maiúscula. O login continua sem buscar a lista de usuários: o nome é consultado uma vez por sessão, logo depois de entrar.
- **Nome do técnico no Início e no login:** a saudação do Início, as iniciais do avatar e o "Olá" do login com usuário lembrado passam a usar o mesmo primeiro nome, em vez do usuário de acesso.
- **Vários telefones na OS:** com mais de um número, Ligar e WhatsApp saem da grade do topo (os botões ficavam estreitos e o número cortava) e vão para uma lista logo abaixo, uma linha por número, com o número escrito por inteiro e os dois botões ao lado. Com um número só, nada muda.

## [1.32.0] - 2026-11-23

### Adicionado

- **Registrar ONU nova na OLT:** a tela ONU lista as ONUs ligadas na fibra e ainda não registradas nas OLTs ZTE (C610-01 e C610-02), com serial, OLT, PON e modelo. Tocar numa abre o registro com o nome sugerido ONU_<serial>, que pode ser editado, e a escolha do template de WAN (já marcado o da OLT). Depois de registrar, o app aguarda a OLT confirmar (cerca de 1 minuto), aplica o template na ONU e abre ela direto no "Registrar cliente". As OLTs VSOL (Sapé e Lagoa Seca) registram a ONU sozinhas e não aparecem na lista. Fica na auditoria como "Registrou ONU na OLT".
- **Template de WAN da ONU:** nas OLTs ZTE, a aba Equipamento mostra o template da ONU, com o lápis para trocar, com ou sem cliente registrado. A configuração da ONU é reaplicada mantendo cliente e PPPoE. A lista traz os templates de WAN ativos do fabricante da OLT, então um template novo criado no Controllr (para um perfil de cliente específico) aparece sem atualizar o app. Fica na auditoria como "Alterou template da ONU" (antes → depois). O "Registrar cliente" mantém o template da ONU; na ONU sem nenhum, ela continua sem. Nas VSOL nada muda.
- **Mensagens prontas para o cliente:** na aba Resumo da OS, três botões lado a lado ("A caminho", "Cheguei" e "Concluído") abrem o WhatsApp do cliente com o texto e o primeiro nome já preenchidos. Aparecem só quando o cliente tem celular e a OS está em aberto.
- **Rascunho da finalização da OS:** o texto de "O que foi feito" fica salvo no aparelho enquanto o técnico digita e volta ao reabrir a finalização, mesmo se o app recarregar por versão nova ou for fechado pelo sistema. É apagado ao finalizar.

### Alterado

- **Login novo:** cabeçalho na cor da marca com "SUPERSONIC", o selo "Área do Técnico" e o logotipo grande no centro; cartão branco sobreposto com campos com ícone, "Lembrar meu usuário", "Esqueci minha senha", botão Entrar com seta e rodapé com "Fale com o suporte" e a versão. Em duas etapas: com o usuário lembrado, abre em "Olá, usuário" pedindo só a senha (o ícone de troca ao lado do nome muda o usuário); sem usuário lembrado, pede o usuário e depois a senha. Feita para o polegar: senha, opções e Entrar ficam na metade de baixo da tela. Com o teclado aberto, a tela rola até o Entrar ficar logo acima dele. "Esqueci minha senha" e "Fale com o suporte" abrem o WhatsApp do suporte com mensagem pronta.
- **Uma cor para agir e cores por função:** botão principal sempre na cor da marca. Os demais botões de ação ganham fundo suave na cor do que fazem, igual em todo o app: verde para falar com o cliente (Ligar, WhatsApp), azul para ir até o lugar (Rota, Mapa), verde-azulado para a rede do cliente (Conexão, ONU) e laranja-escuro para registros (Chamado, OS, Financeiro, Cliente).
- **Cor de área só no ícone do cabeçalho:** abas e barra de baixo usam a cor da marca em todas as telas.
- **Cabeçalho compacto:** título em uma linha, sem a frase explicativa abaixo.
- **Barra de baixo sempre marcada:** o detalhe da OS marca "OS"; cliente, mapa, offline, ferramentas e as demais telas abertas pelo Início marcam "Início".
- **Detalhe da OS:** data, serviço, número da OS e do chamado em lista rótulo/valor (uma linha cada), com "Atrasada" em vermelho na data; a próxima etapa na cor da marca.
- **Cliente:** ícone do cliente na cor da marca; o botão "ONU" some quando a conexão não tem ONU (antes levava a uma tela vazia).
- **Sessão online:** IP e tempo conectado primeiro, depois concentrador, equipamento, consumo e contrato; códigos em fonte de código, uma linha por campo, sem o usuário PPPoE repetido.
- **Textos sem quebra:** descrições de Ferramentas encurtadas para caber em uma linha; no Início, "Nenhuma OS hoje.".
- **Teclado certo:** porta do roteador, porta da CTO e período do financeiro abrem o teclado numérico; a busca de "Registrar cliente" na ONU não põe maiúscula nem corrige o texto (aceita PPPoE).
- **Sinal fraco:** consultas que passam de 30 segundos sem resposta param e mostram "O sinal está fraco… Tente de novo", em vez de carregar sem fim. Envios e anexos não têm esse limite.
- **Servidor em atualização:** durante o reinício do servidor, a mensagem passa a ser "Servidor em atualização. Tente de novo em alguns segundos." em vez de "Erro 502 ao chamar …".

### Corrigido

- **Sinal da ONU 0 dBm:** passa a ser "Sem leitura", com selo cinza, em todo o app (OS, Cliente, Conexão, ONU e "Antes de finalizar"). Antes aparecia "0 dBm" com selo verde de sinal bom.
- **Etapas da OS e chat do chamado:** as consultas de eventos ao Controllr passam a pedir um limite explícito. Sem ele, a resposta podia vir cortada, e uma OS já finalizada continuaria aparecendo como aberta, ou o chat de um chamado longo ficaria incompleto.

## [1.31.1] - 2026-11-19

### Corrigido

- **Lista de OS sem limite de 100:** a tela OS / Suporte e o bloco "Minhas OS de hoje" buscam todas as páginas de OS em aberto (de 100 em 100, até o total do Controllr). Antes, com mais de 100 OS abertas, as agendadas mais recentes não apareciam e os filtros não as encontravam.

## [1.31.0] - 2026-11-06

### Adicionado

- **Liberar porta:** no detalhe de uma porta ocupada por contrato cancelado ou desativado, o botão "Liberar porta N" limpa a CTO e a porta do ocupante (grava 0 nas duas, com confirmação em dois toques) e já escolhe a porta para esta conexão.
- **Limpar porta:** apagar o campo "Porta da CTO" (ou digitar 0) e salvar limpa a porta gravada; o "X" vermelho dentro do campo apaga a porta digitada.
- **Mapa de CTOs:** ao tocar numa CTO, aparecem as conexões gravadas nela, com linha tracejada até o endereço de cada cliente (verde online, vermelha offline), e um resumo com o total e quantas estão online.

### Alterado

- **Conexão › CTO:** as portas viraram uma grade fixa com todas as posições da CTO (até 16 não empurram mais o mapa). Porta ocupada fica preenchida, com uma bolinha na cor da situação do contrato (as mesmas cores do Controllr: cinza desativado, verde ativado, amarelo alertado, laranja pendente, vermelho bloqueado e preto cancelado) e legenda abaixo; tocar nela mostra quem está ali e se está online. A da própria conexão fica na cor da Conexão e porta com duas conexões, em vermelho.
- **Quem ocupa a porta:** a conexão habilitada, com contrato ativado, bloqueado ou cancelado. O Controllr recusa gravar a mesma porta para outra conexão, e o detalhe mostra a situação do contrato. Porta de conexão desabilitada (contrato desativado) conta como livre e aparece com borda tracejada; ao tocar, mostra o antigo ocupante e avisa se ele ainda estiver online.
- **Salvar CTO:** o erro "duplicate" do Controllr virou uma mensagem dizendo que a porta já está em uso.
- **Porta ocupada:** o detalhe tem o botão "Abrir conexão de …", que leva à aba CTO do ocupante. Para usar a porta de um contrato cancelado, basta mudar ou apagar a porta dele por lá e salvar.

## [1.30.2] - 2026-11-06

### Corrigido

- **Editar endereço › Localização:** arrastar ou fazer pinça no mapa movia a tela inteira (o gesto de fechar a janela arrastando); agora mexe só no mapa.
- **Janelas que fecham arrastando para baixo:** a pinça cancela o arrasto; "Deslizar para confirmar" (reiniciar/remover ONU) não move nem fecha a janela se o dedo descer; e listas com rolagem própria (edição de endereço, registrar cliente na ONU, janela do cliente) voltam a rolar para cima em vez de arrastar a janela.

## [1.30.1] - 2026-11-06

### Alterado

- **OS › Antes de finalizar** (antes "Pronto para fechar"): novo nome do quadro. Cada atalho abre a tela já no item: CTO → Conexão › CTO, Conexão → Conexão › Resumo, Sinal → ONU › Sinal, ONU → ONU › Equipamento (registrar cliente).
- **OS › Fotos:** os grupos "Na CTO" e "No cliente" viram uma faixa em destaque, com ícone, nome e quantas fotos do grupo já estão resolvidas ("2 de 4"); grupo completo fica com check verde.

### Corrigido

- **ONU pelo PPPoE (OS, Conexão, Cliente e ONU):** a busca do Controllr é por trecho e trazia a ONU de outro cliente quando um PPPoE contém o outro (ex.: "silva@x" e "mariasilva@x"), mostrando sinal e "Registrada para" de outra pessoa no Antes de finalizar. Agora só vale o PPPoE exato.

## [1.30.0] - 2026-11-06

### Adicionado

- **Editar endereço:** miniatura do mapa (satélite) com o ponto do endereço e o círculo de precisão da captura, para conferir antes de salvar.
- **Editar endereço:** CEP com máscara; ao completar os 8 dígitos, preenche logradouro, bairro, cidade, UF e o código do município pelo ViaCEP (consultado pelo servidor). A UF continua livre para digitar, em maiúsculas.
- **Editar endereço:** fechar com alterações (Cancelar, toque fora, arrastar ou Voltar do celular) pede confirmação para descartar.
- **Endereço sem coordenada (cliente e OS):** botão "Marcar local", que abre a edição direto na aba Localização; também no "Pronto para fechar" da OS.

### Alterado

- **Editar endereço:** tela cheia em duas abas, Endereço e Localização, cada uma cabendo na tela sem rolar; o mapa ocupa o espaço livre. Salvar e Cancelar fixos no rodapé; UF em campo estreito ao lado da cidade.
- **Editar endereço › Localização:** usa a posição do técnico (na casa do cliente) amostrando o GPS por alguns segundos; termina assim que a precisão chega a 5 m (limite de 10 s), mostra a precisão melhorando durante a busca e avisa quando ela passa de 30 m.
- **Ações em cartões grandes:** "Editar" com texto no lugar do lápis, com os botões dividindo a largura do cartão. Telefone: Ligar / WhatsApp / Editar. Endereço do cliente e da OS: Editar / Ver no mapa (ou Marcar local). O lápis fica só onde o espaço é restrito (Renomear ONU).
- **Botões sozinhos em largura cheia:** Salvar Wi-Fi, Salvar acesso, Salvar observação, Salvar CTO, Carregar mais, Adicionar telefone e Ver contrato assinado.
- **Auditoria:** as senhas de acesso ao roteador e do Wi-Fi passam a ser gravadas e exibidas (anterior → nova). Registros antigos continuam só com "alterada".

### Corrigido

- **Auditoria:** salvar de novo a CTO, a observação, o acesso ao roteador ou o Wi-Fi sem mudar nada não gera mais um segundo registro.
- **OS:** "Rota" só na grade do topo (não se repete no cartão de endereço).
- **Editar endereço:** campos não ficam mais comprimidos.
- **Ferramentas:** texto em registro formal ("para").

## [1.29.0] - 2026-11-06

### Adicionado

- **Pronto para fechar (OS › Fotos):** confere ONU registrada para o cliente, sinal da ONU e da OLT na faixa, PPPoE conectado, CTO e porta gravadas e coordenada do endereço; o que falta vem com atalho para a ONU, a Conexão ou a edição do endereço.
- **Portas da CTO (Conexão › CTO):** portas livres para tocar e preencher, ocupadas com PPPoE, cliente e online/offline, aviso quando a porta digitada já é de outra conexão e quando há porta repetida ou conexão sem porta. Contrato cancelado ou desativado não ocupa porta.
- **Quedas recentes:** no cliente e na OS, selo "Caiu N vezes em 7 dias" (a partir de 3), com quantas foram por perda de link (fibra ou energia).

### Alterado

- **Registrar cliente na ONU:** busca por nome, CPF/CNPJ, contrato ou login PPPoE; atalho com o PPPoE já configurado na ONU; achado pelo PPPoE ou com uma só conexão, vai direto para a confirmação; mostra serial, OLT e posição da ONU, passos (Cliente, Conexão, Confirmar), contrato e CTO de cada conexão, resumo antes de associar e aviso quando o PPPoE escolhido difere do configurado na ONU; campos e itens com toque de 48px.
- **Busca de ONU:** itens em duas linhas com ícone; a ONU mostra o cliente (ou "Sem cliente"), a OLT e a posição, e o PPPoE mostra cliente, contrato e CTO.
- **Busca do Início:** resultados em duas linhas com ícone por tipo (ONU, PPPoE, cliente), toque de 56px, letra de 15px e lista mais alta; a ONU mostra cliente, OLT e posição, o PPPoE mostra cliente, contrato e CTO, e o cliente mostra CPF/CNPJ e quantas conexões tem.
- **Teclado:** escolher uma ONU na busca da tela ONU, um cliente no Mapa de CTOs ou uma CTO na Conexão fecha o teclado; no Mapa de CTOs, o cliente aparece em duas linhas com ícone.
- **Busca de PPPoE na Conexão:** itens com cliente, contrato e CTO.
- **Toque de 48px:** campos e botões dos cartões da Conexão, lista de CTOs, Editar endereço, abas, ações de contato, Clientes Offline, Auditoria, OS do dia e visualizador de imagem do chamado; campos com letra de 16px.

## [1.28.0] - 2026-11-05

### Adicionado

- **Traçado do cliente até a CTO:** no Mapa de CTOs e no bloco CTO da Conexão, uma linha tracejada liga o endereço do cliente à CTO, com o nome, a porta e a distância em linha reta; o mapa enquadra os dois pontos.
- **Clientes Offline como diagnóstico:** alerta das CTOs com mais de um cliente offline (provável fibra, CTO ou splitter), que filtra a lista ao tocar.
- **Clientes Offline por tempo de queda:** grupos Caiu hoje, De 1 a 7 dias, Mais de 7 dias e Nunca conectou, com "caiu há X" e a última conexão com data e hora — a queda é o último accounting da sessão, não a última autenticação.
- **Ações no cartão do offline:** CTO em destaque com cor, porta e selo "N nesta CTO", e os botões Conexão, ONU, Mapa, Ligar e Cliente numa linha só.
- **Mapa no cliente, na OS e na ONU:** abre o Mapa de CTOs com o cliente e o traçado até a CTO dele.
- **Início:** o atalho de Clientes Offline mostra também quantas CTOs têm mais de um offline.
- **Conexão › Rede:** "Última conexão" (último accounting, a hora da queda quando o cliente está offline) além da "Última autenticação"; no cliente, a conexão sem sessão mostra quando caiu.

### Alterado

- **Atualizar o app não derruba mais ninguém:** as sessões ficam gravadas cifradas no servidor e voltam depois da atualização; o usuário de consulta dos avisos de OS também deixa de sair e entrar no Controllr a cada atualização.
- **Mapa mais fluido:** as CTOs não são redesenhadas a cada leitura do GPS, e o "Você" e o círculo de precisão só mudam de lugar.
- **Localização mais precisa:** sempre leitura nova do GPS; qualquer melhora de 1 m na precisão aparece na hora, assim como movimentos a partir de 3 m.
- **Mapa mais limpo:** legenda dentro do mapa, e Ampliar e Google Maps como botões no canto superior direito, ao lado da localização.
- **Visual padronizado:** só ícones Lucide, em três tamanhos, com o mesmo ícone por área em todas as telas (Conexão, ONU, OS e Cliente).
- **Mesma grade de ações** (ícone em cima, nome embaixo) no topo da OS, nas conexões do cliente e em Clientes Offline, e o mesmo botão de ícone com área de toque de 48 px.
- **Filtros no mesmo formato** (número em destaque e nome) em Clientes Offline, na lista de OS (com "Atrasadas" em vermelho) e na Auditoria.
- **Datas e atualização:** formato "há 3 h · 05/11/2026 19:25" e "Atualizado há X" em Clientes Offline, OS, Financeiro e Auditoria.
- **Telas de carregamento e de erro padrão** no Mapa de CTOs e na Auditoria, com "Tentar de novo".

### Segurança

- **Login:** o bloqueio por senha errada passa a ser por aparelho (IP) e usuário juntos, mais um limite por IP — ninguém consegue mais travar a conta de outro técnico errando a senha dele de propósito.
- **Dependências do servidor atualizadas** (FastAPI, Starlette, Uvicorn, aiohttp, Pydantic e python-multipart).
- **Menos exposição:** o servidor não informa mais versão nem nome do programa para fora, e sair do app apaga os clientes buscados recentemente guardados no celular.
- **Build e testes automáticos** no GitHub a cada envio.

## [1.27.0] - 2026-11-05

### Adicionado

- **CTO atual do cliente no Mapa de CTOs:** ao buscar um cliente, aparecem a
  CTO e a porta já gravadas na conexão dele (com o PPPoE, se tiver mais de
  uma); tocar mostra a CTO no mapa, e ela ganha o selo "Atual" na lista.
- **Próxima foto:** botão na aba Fotos que abre a câmera na próxima foto
  que falta; ao tirar uma, a câmera já passa para a seguinte.
- **Miniatura das fotos:** cada foto tirada aparece em miniatura; tocar
  nela abre a foto para conferir ou refazer.
- **Sinal da ONU na Auditoria:** ao finalizar a OS, o servidor lê no
  Controllr o sinal da ONU do cliente (na ONU e na OLT) e registra junto da
  finalização, como comprovante ao lado da foto.

### Alterado

- **Nomes das fotos na ordem do serviço:** agrupadas em "Na CTO" (CTO
  aberta, Sinal na CTO, CTO fechada) e "No cliente" (Sinal na ONU, Etiqueta
  da ONU, Etiqueta do roteador, Instalação pronta), cada uma com a dica do
  que deve aparecer na foto. Os nomes dos arquivos no chamado não mudaram.
- **Lista de fotos mais legível no celular:** cada foto ocupa a linha
  inteira (tocar abre a câmera ou a foto), com o nome e a dica sem aperto;
  "Não foi possível" virou o link "Sem foto?" embaixo da dica.
- **Motivos de "Não foi possível" por tipo de foto:** CTO (sem acesso, sem
  escada ou altura, chuva), equipamento (do cliente, etiqueta ilegível) e
  recolhimento (cliente ausente, sem equipamento no local).

## [1.26.0] - 2026-11-05

### Adicionado

- **Mapa de CTOs:** novo atalho no Início abre o mapa com todas as CTOs e a
  sua localização ao vivo, com a lista das 5 CTOs mais próximas, a distância
  e a ocupação (ex.: 13/16 portas · 3 livres, ou Lotada). Tocar numa CTO a
  destaca no mapa.
- **CTO mais próxima do cliente:** a busca do Mapa de CTOs (igual à do
  Início) leva ao endereço do cliente e passa a medir as distâncias a partir
  dele, para conferir a CTO antes de ir ao local.

### Alterado

- **Próximas OS:** sem OS agendadas, o atalho mostra só "Nenhuma agendada".

## [1.25.0] - 2026-11-05

### Adicionado

- **Auditoria de CTO e observação da conexão:** trocar CTO ou porta da CTO e
  editar a observação da conexão passam a aparecer na Auditoria, com quem
  fez, o IP e o antes → depois (CTO pelo nome), além do cliente e do PPPoE.
- **Auditoria das etapas da OS:** responder, iniciar e finalizar a OS, e
  desfazer cada uma dessas etapas, entram na Auditoria com o chamado e a
  descrição ou o motivo.
- **Auditoria da liberação financeira:** a observação de liberação de
  fatura registra cliente, fatura, prazo (data ou dias) e o texto.
- **Auditoria de Atualizar ONU e de entrada no app:** atualizar os dados da
  ONU (que reconecta a OLT) e cada login com sucesso, com o IP de origem.
- **Filtros da Auditoria:** novas opções para CTO e porta, Observação,
  Atualizações da ONU, Liberações financeiras, cada etapa da OS, Etapas
  desfeitas e Entradas no app.

## [1.24.0] - 2026-11-05

### Adicionado

- **Mensagem e anexo no chamado:** com o chamado aberto, o técnico volta a
  poder enviar mensagem de texto e anexo (tirar foto, galeria ou arquivo)
  pela tela do Suporte; foto grande é reduzida antes de subir.

### Corrigido

- **Atalhos do Início:** a descrição (ex.: "Nenhuma agendada para os
  próximos dias") quebra linha em vez de ser cortada com "…".
- **Botões sem degradê:** Enviar do chamado, Buscar cliente, botão verde do
  cliente e o da tela de erro passam a ter cor sólida, como os demais
  botões do app.

## [1.23.3] - 2026-11-05

### Alterado

- **Teclado nos campos, como em app nativo:** buscas com a tecla "Buscar";
  PPPoE, serial, CTO, login e senhas de roteador e Wi-Fi sem maiúscula nem
  correção automática; telefone com teclado de telefone e CEP com teclado
  numérico.

### Corrigido

- **"Voltar" depois de buscar na Conexão e na ONU:** escolher o resultado
  troca a busca (não empilha); "Voltar" sai da aba em vez de reabrir a busca
  anterior.
- **Abas do rodapé no jeito de app nativo:** trocar de aba não empilha telas;
  "Voltar" de qualquer aba leva ao Início e, no Início, sai do app. Tocar na
  aba atual, estando numa tela aberta dela, volta ao começo da aba.
- **"Voltar" do celular com janela aberta:** fecha a janela (confirmação de
  etapa, Configurações, câmera, leitor de código, edição de telefone e
  endereço, ações da ONU etc.) em vez de sair da tela por baixo dela.
- **Tela de trás rolando com janela aberta:** com modal, folha ou câmera na
  frente, a tela de trás fica parada.
- **Realce preso em itens de lista:** o destaque de "passar o mouse" só vale
  em aparelho com mouse; no toque, não fica marcado depois de tocar.

## [1.23.2] - 2026-11-05

### Alterado

- **Botões do topo da OS:** Rota, Ligar, WhatsApp e Chamado numa grade de
  colunas iguais, com o ícone sobre o rótulo ("Ver chamado" passa a ser o botão
  "Chamado"). Com mais de um telefone, o número aparece embaixo de "Ligar".

### Corrigido

- **Menu do navegador ao segurar o dedo:** em botões e links (OS, Rota etc.)
  o menu "Abrir em nova guia/Copiar link" não aparece mais; só nos campos de
  entrada de dados.
- **Etiquetas de etapa apagadas em OS / Suporte:** depois de abrir um chamado,
  Agendada, Respondida e Em andamento ficavam com texto branco sobre o tom
  claro; agora mantêm a cor.

## [1.23.1] - 2026-11-05

### Alterado

- **Seleção de texto:** em todo o app, o texto não seleciona ao segurar; só os
  campos de entrada de dados (busca, descrição, login etc.) continuam
  selecionáveis.

### Corrigido

- **Número da OS no carimbo da foto:** o carimbo e o nome do arquivo usam o
  número que a tela mostra ("OS 2026…"), não o id interno da OS.

## [1.23.0] - 2026-11-05

### Adicionado

- **Fotos obrigatórias para finalizar a OS, conforme a Tarefa:** instalação
  de fibra e mudança de endereço exigem sete fotos (CTO aberta, CTO fechada,
  atenuação na ONU, atenuação na CTO, instalação concluída, MAC do roteador e
  MAC da ONU); desinstalação exige a ONU e o roteador recolhidos, com etiqueta.
  As demais tarefas (inclusive instalação por rádio) mostram as fotos como
  opcionais. Sem as obrigatórias, "Finalizar" avisa o que falta e abre a aba
  Fotos. Cada foto sobe para o chamado com o nome da etapa (ex.:
  `cto-aberta-123.jpg`); sem sinal, vai para a fila e já conta, mas volta a
  faltar se o servidor recusar.
- **"Não foi possível" em cada foto obrigatória:** dispensa só aquela foto,
  com motivo obrigatório (CTO sem acesso, cliente ausente etc.), que entra na
  descrição da finalização.
- **Câmera dentro do app:** tela cheia com disparo, galeria no canto e virar a
  câmera; sem câmera, oferece a câmera do telefone e a galeria.
- **Carimbo nas fotos da OS:** número da OS, data e hora e posição do GPS no
  rodapé da imagem.

### Alterado

- **Login:** o nome embaixo do logotipo passa a ser "SUPERSONIC Técnico" (antes
  "App Técnico").
- **Aba "Checklist" da OS passa a se chamar "Fotos".**

### Removido

- **Checklist de saída (caixas de marcar):** ficou redundante com as fotos
  obrigatórias. A leitura do sinal da ONU continua entrando pronta na
  descrição da finalização.

### Corrigido

- **Aviso cobrindo o botão de etapa:** com a barra de ação no rodapé da OS, o
  aviso aparece acima dela.

## [1.22.0] - 2026-11-04

### Adicionado

- **Atalhos do Início em lista com informação:** Próximas OS ("N
  agendadas para os próximos dias", abre a tela de OS em "Próximas"),
  Clientes offline ("N offline agora"), Ferramentas e OLTs (se
  instalado). "OS / Suporte" saiu: já está na barra de baixo.
- **Início com os números do dia:** Abertas, Atrasadas e Concluídas em
  destaque na faixa da marca; Abertas e Atrasadas abrem a tela de OS já
  filtrada (Concluídas não tem lista: a tela de OS só traz OS em aberto);
  sem OS para hoje, mostra a próxima agendada (dia, hora e cliente) com o
  botão Abrir.
- **Leitor de código na busca do Início:** o botão no campo lê o código
  de barras ou QR da etiqueta pela câmera; o valor entra na busca geral
  (serial de ONU, PPPoE e cliente).
- **Checklist de saída na OS:** sinal da ONU conferido, fotos anexadas,
  teste de velocidade e equipamentos organizados. Fica salvo no aparelho
  por OS e, ao finalizar, o que estiver marcado já entra na descrição
  (com a leitura do sinal), podendo ser editado.
- **Tirar foto direto na OS:** botão de câmera ao lado do anexo de
  arquivo. Fotos grandes são reduzidas no aparelho (lado maior 1600 px)
  antes de subir — envio rápido mesmo com sinal fraco.
- **Anexos sem sinal vão para a fila:** sem internet, o anexo fica
  guardado no aparelho e é enviado sozinho quando a conexão voltar. Etapas
  da OS (iniciar, finalizar) não entram na fila.
- **Faixa do sinal da ONU:** o RX aparece numa barra vermelha, amarela e
  verde com o selo Bom, Limite ou Crítico (mesmos limites de antes), na
  tela da ONU e no Resumo da Conexão.
- **Abas na OS:** Resumo (descrição e endereço), Conexão, Checklist
  (checklist de saída e fotos) e Histórico (cliente, contrato e etapas).
  Título, etapas, rota e o botão do rodapé ficam sempre à vista.
- **Abas na ONU:** Sinal (com "Atualizar agora"), Credenciais e
  Equipamento (detalhes, reiniciar e remover, longe do toque acidental).
- **Abas no cliente:** Conexões, Contratos e Contato (telefones e
  endereços). Como na Conexão, cada tela lembra a aba enquanto o app
  estiver aberto.
- **Lembrar meu usuário no login:** só o nome de usuário fica no
  aparelho, nunca a senha; o cursor já abre na senha.
- **Configurações:** tema Claro, Escuro ou Automático (segue o celular),
  cada um com seu ícone, e texto grande para o app inteiro.
- **Botão "carregando":** salvar, enviar, associar, consultar e confirmar
  etapa mostram uma rodinha e não aceitam segundo toque enquanto a ação
  não termina.

### Alterado

- **Filtro "Hoje" da tela de OS:** passa a mostrar o trabalho de hoje —
  as agendadas para hoje e as de dias anteriores ainda em aberto —, a
  mesma conta de "Abertas" no Início.
- **Cores da marca:** azul da marca nos botões, nos destaques, na barra
  de status e na faixa do login e do Início, com textos em grafite.
- **Jeito de app nativo:** a tela nova entra deslizando pela direita;
  janelas que sobem de baixo fecham ao arrastar para baixo; botões afundam
  de leve ao tocar; sem realce do navegador, sem zoom na tela (o mapa da
  CTO continua com zoom), sem seleção de texto em botões e sem barra de
  rolagem; avisos acima da barra de baixo; abertura do app na cor da
  marca.
- **Sem botão de voltar nas telas:** volta-se pelo botão ou gesto do
  próprio celular.
- **Puxar para atualizar sem arrastar a tela:** uma bolinha com a seta
  desce por cima do conteúdo e gira enquanto atualiza; a tela fica parada.
- **Telas padronizadas:** cartões com borda fina no app inteiro, sem a
  faixa colorida à esquerda (na lista de OS ela fica só na OS atrasada, em
  vermelho); ícones Lucide na barra de baixo, nos atalhos, nos cabeçalhos
  e nos avisos; campos de 48 px com letra de 16 px; texto dos botões
  maior; troca de tela em 250 ms.
- **Nada mais abre e fecha:** aba Roteador (Wi-Fi, acesso ao roteador e
  observação), contratos do cliente e Cliente/Contrato/Histórico das
  etapas na OS ficam sempre abertos.
- **Login:** formulário como folha clara sobre a faixa da marca; logotipo
  num quadro branco, centralizado no espaço acima do formulário; campos e botão maiores.
- **Início:** faixa de borda a borda com a saudação, a data e os números
  do dia; busca por cima da faixa; Conexão e ONU saíram da grade (já estão
  na barra de baixo); "Minhas OS de hoje" sem OS como aviso, não mais com
  cara de campo de busca.
- **Conexão em abas reorganizadas:** Resumo (sinal da ONU primeiro),
  Roteador (Wi-Fi, acesso ao roteador e observação), CTO e Histórico (IP,
  MAC, última autenticação e histórico de conexão).
- **Aba Sinal da ONU mais compacta:** ONU e OLT num cartão só, lado a
  lado; o selo fica na linha do título e o valor e a barra não quebram
  linha.
- **Filtros de OS / Suporte:** "Todas / Hoje / Atrasadas / Próximas" com
  as mesmas abas das outras telas, busca igual à do Início e Etapa/Serviço
  no campo padrão.
- **Filtros da Auditoria:** período em abas (Tudo, Hoje, 7 dias, 30 dias,
  Período), tipo de ação numa lista agrupada (ONU, Conexão, Cliente, OS)
  no lugar de 11 botões, técnico no campo padrão, tudo aplicado na hora,
  com a contagem e "Limpar filtros".
- **Ferramentas:** Meu IP no cartão padrão e as ferramentas numa lista
  única com divisórias.
- **Cliente:** Conexões, Contratos e Contato no cartão padrão com textos
  maiores; atalhos OS/Financeiro não grudam mais no topo junto com as abas.
- **Contraste corrigido:** verde de OS, dourado do Financeiro, vermelho
  de Offline e o "Enviado" dos anexos escurecidos para o mínimo de leitura
  (4,5:1) sobre o branco.
- **Fontes:** Inter no lugar da Plus Jakarta Sans e IBM Plex Mono em
  serial, MAC, PPPoE e senha, servidas pelo próprio app (não dependem
  mais do Google Fonts) e com algarismos de largura fixa.

### Corrigido

- **Modo sol:** as iniciais do avatar no Início sumiam (letras brancas
  sobre a faixa que fica branca); agora o avatar é um círculo cheio na cor
  da marca.
- **Busca por CPF/CNPJ e contrato:** acha o cliente por um trecho do
  CPF/CNPJ, como no painel do Controllr (antes só com o documento
  completo); números buscam documento e contrato ao mesmo tempo
  (contratos desativados não aparecem; cancelados, sim). CPF/CNPJ com
  pontos, traço ou barra virava busca por nome.
- **Telas guardavam dados do item anterior:** ao buscar outro usuário
  PPPoE dentro da Conexão, Wi-Fi, acesso ao roteador, observação e CTO
  continuavam com os valores do cliente anterior (e "Salvar" gravaria
  esses valores no novo). O mesmo valia para anexos, checklist e textos
  ao trocar de OS, cliente ou chamado sem sair da tela. Agora cada um
  começa do zero.
- **Telas presas na versão anterior depois de atualizar:** o app aplica
  a versão nova na próxima troca de tela (ou ao voltar para ele), sem
  precisar sair e entrar de novo.
- **Busca da OS ficava com o nome do cliente** depois de abrir as OS pelo
  cadastro dele; agora o filtro vale só nessa visita.
- **Checklist apagado depois de finalizar a OS:** não fica marcado no
  aparelho nem reaparece se a OS for reaberta.
- **Nome do cliente repetido** no título e no conteúdo das seções da OS.
- **"Limpar filtros" duplicado** na tela de OS quando o filtro não acha
  nada.
- **Textos de ajuda das buscas cortados:** ficaram mais curtos e, se
  ainda não couberem, terminam em "…".
- **Lista de chamados** dava erro 500 sem `client_pk` (lia `user_pk`, que
  a sessão não tem mais); o app ainda não usava essa rota.
- **Limites no servidor:** listas de OS, chamados, financeiro e offline
  aceitam no máximo 100 por página e não aceitam início negativo; no
  máximo 3 anexos são processados ao mesmo tempo.

### Segurança

- **CSP sem o Google Fonts:** com as fontes servidas pelo próprio app, o
  servidor só libera fontes e estilos do próprio domínio.

## [1.20.0] - 2026-11-04

### Adicionado

- **Busca geral na tela inicial:** o campo do topo busca enquanto se
  digita o cliente (nome, contrato ou CPF/CNPJ), a ONU pelo serial (bastam
  os primeiros caracteres) e a conexão pelo usuário PPPoE. Enter abre a
  lista completa, agrupada, com os clientes abertos por último neste
  celular.
- **Selo de status do cliente:** online, offline, bloqueado ou sem
  conexão, no topo do detalhe do cliente e no card do cliente em Conexão.
- **Atalhos do cliente:** OS e Financeiro fixos no topo do detalhe do
  cliente. O atalho OS abre a lista já filtrada pelo cliente. Conexão e
  ONU ficam nos botões de cada conexão.
- **Hora da última leitura:** "Lido há X min" na sessão online, no resumo
  de cada conexão do cliente e no sinal da ONU na OS.
- **Modo sol:** alto contraste para tela no sol (fundo branco, texto preto
  e mais pesado, bordas visíveis), por cima do tema claro ou escuro.
- **Configurações:** o avatar da tela inicial abre uma folha com tema
  escuro, modo sol, avisos de OS, instalar app e sair, com a versão do app
  no rodapé.

### Alterado

- **Barra de navegação:** Início, OS, Conexão e ONU. Sair fica em
  Configurações.
- **Tela inicial mais curta:** grade de atalhos compacta e sem o rodapé de
  IPv4/IPv6, que continua em Ferramentas → Meu IP.
- **Conexão em abas:** Resumo (acesso PPPoE primeiro, sessão online e
  ONU), Wi-Fi, Roteador (acesso e observação) e Rede (CTO e rede). Wi-Fi e
  Roteador já abrem com os blocos expandidos.
- **Detalhe do cliente:** Conexões vem primeiro e aberta; Telefones,
  Endereços e Contratos começam recolhidos, mostrando a quantidade.
- **Detalhe da OS na ordem de campo:** endereço (com Rota) primeiro, depois
  descrição, conexão (com o sinal da ONU) e anexo; Cliente, Contrato e
  Histórico das etapas ficam recolhidos no fim.
- **Toque de 48 px:** botões passam de 44 para 48 px; os ícones de copiar,
  revelar, editar e localizar ganham área de toque de 48 px.
- **Reiniciar e remover ONU:** confirmação por deslizar, em vez de um
  segundo toque.
- **Estados vazios com próximo passo:** "Ver todas as OS", "Atualizar
  lista", "Limpar filtros" e "Limpar busca".
- **Rolagem:** voltar de um detalhe devolve a lista na mesma altura; tela
  nova abre do topo.

### Corrigido

- **Voltar do Android depois de sair:** na tela de login, o voltar fecha o
  app em vez de passar pelas telas visitadas antes de sair. Depois de
  entrar, voltar na tela inicial também fecha o app.
- **Rolar a lista da busca da tela inicial para cima** não dispara mais o
  "puxar para atualizar".

### Segurança

- **Instalador sem chave embutida:** `deploy/install.sh` não traz mais a
  chave do ipify como valor padrão. Servidor já instalado mantém a chave
  que está no arquivo de ambiente do backend.

## [1.18.1] - 2026-10-28

### Corrigido

- **Puxar para atualizar:** voltou à tela inicial, ao detalhe da OS, ao
  detalhe do cliente, à tela da ONU e à auditoria. Desde a 1.18.0 a página
  não estica mais no topo, o que desligou o recurso do navegador nessas
  telas; agora todas usam o do próprio app.
- **Prévia do anexo quebrada:** a foto anexada na OS aparecia como imagem
  quebrada porque o CSP não liberava `blob:` em `img-src`.
- **Anexo recusado no Nginx:** o vhost Nginx de exemplo não definia
  `client_max_body_size`, e o padrão de 1 MB recusava (413) fotos e vídeos
  do celular antes de chegarem ao backend. Agora o limite é 32 MB, acima
  do `ANEXO_MAX_MB` (30 MB).

## [1.18.0] - 2026-10-26

### Adicionado

- **Progresso do dia na tela inicial:** barra "X de Y OS concluídas" no
  cabeçalho. Conta as OS do técnico agendadas para hoje, inclusive as já
  fechadas pelo escritório ou com o ticket fechado. Concluída = finalizada
  ou fechada; cancelada não conta. Nova rota `GET /api/os/resumo-dia`.
- **Vibração de retorno (Android):** vibração curta quando uma ação dá
  certo (salvar, copiar, confirmar etapa) e dupla quando dá erro. No
  iPhone o Safari não tem esse recurso e nada muda.
- **Ícone do iPhone** (`apple-touch-icon`) na tela inicial.

### Alterado

- **Área segura do iPhone:** a barra de navegação, a barra fixa da OS, o
  campo de envio do chat e os avisos ficam acima da linha de gestos.
- **Campos com 16 px:** tocar numa busca não amplia mais a tela no iPhone.
- **Sensação de app:** sem mancha azul ao tocar, sem a página esticar ao
  puxar no topo, e o texto do app não é mais selecionado ao segurar. Os
  dados que o técnico copia (PPPoE, IP, MAC, serial, protocolo, CPF,
  telefone, endereço, chat) continuam selecionáveis.
- **Transição de tela:** voltar entra pela esquerda, e a barra de
  navegação fica parada durante a troca de tela.
- **Abertura:** no tema escuro, o app abre sem clarão branco, e a barra de
  status acompanha o tema escolhido.

## [1.17.0] - 2026-10-26

### Alterado

- **Detalhe da OS:** a próxima etapa (Marcar como respondida, Iniciar ou
  Finalizar atendimento) fica num botão fixo no rodapé, sem rolar a tela.
  O topo mostra o título, o cliente, etiquetas de data, atraso, tarefa, OS
  e chamado, a linha de etapas (Agendada → Respondida → Iniciada →
  Finalizada) e os botões **Rota**, **Ligar** e **WhatsApp**. O card
  passou a se chamar **Histórico das etapas** e mostra só os horários e o
  **Desfazer**.
- **Lista de OS:** agrupada por dia (Ontem, Hoje, Amanhã, data, sem data),
  da mais antiga para a mais nova. A hora fica numa coluna à esquerda, que
  fica vermelha quando a OS está atrasada, e cada linha tem a rota a um
  toque. Cabem mais OS por tela. O protocolo saiu da linha, mas continua
  na busca.
- **Tela inicial:** os ícones dos atalhos usam um fundo claro na cor da
  área, no lugar dos blocos sólidos.
- **Legibilidade sob sol:** no tema claro, as cores de sucesso, erro,
  Conexão e ONU ficaram mais escuras e passam no contraste mínimo (o selo
  "Fechada" tinha 2,8:1).
- **Áreas de toque:** Ligar/WhatsApp, Desfazer, chips, botões pequenos e
  botões de copiar ficaram com 40 a 44 px.

## [1.16.0] - 2026-10-21

### Adicionado

- **Localização em tempo real no mapa da CTO:** o GPS acompanha o técnico
  assim que o bloco CTO aparece — o ponto **Você** (com o círculo de
  precisão) já surge no mapa e anda junto, sem tocar no botão de
  localizar. As distâncias da lista de CTOs também se atualizam sozinhas.
- **Botão "Minha localização" no mapa:** centraliza o mapa no técnico.

### Alterado

- Sem coordenada na CTO nem no endereço do cliente, o mapa abre na
  localização do técnico assim que o GPS responde.
- A sugestão automática da CTO mais próxima continua só no botão de
  localizar do campo, com a leitura mais precisa e a confirmação.

## [1.15.0] - 2026-10-20

### Adicionado

- **Mapa no bloco CTO:** miniatura com as mesmas imagens de satélite do
  mapa do Controllr. Mostra as CTOs com a cor do cadastro, a CTO escolhida
  em destaque, a sua localização e o endereço do cliente. Tocar numa CTO
  do mapa a escolhe no campo (gravar continua no **Salvar CTO**). Botões
  **Ampliar** e **Google Maps**.
- **Ocupação da CTO:** portas ocupadas/total ao lado do nome, na lista e
  no mapa (ex.: `3/16`).
- **Projeto da rede (KMZ):** com o arquivo no servidor
  (`/etc/supersonic-tecnico/projeto.kmz` ou `MAPA_PROJETO_PATH`), cabos e
  caixas do projeto aparecem no mapa em volta da CTO. Ver
  `deploy/DEPLOY.md`, seção 7.

### Alterado

- CSP dos vhosts de exemplo libera as imagens do mapa (`mt0`–`mt3.google.com`).

## [1.14.2] - 2026-10-06

### Alterado

- **Login mais rápido:** o app não busca mais a lista de usuários do
  Controllr ao entrar. Ela só servia para achar o `user_pk`, que não é mais
  usado ("Minhas OS" vai pelo técnico responsável da OS desde a 1.12.2); o
  campo também sai dos novos registros da auditoria.

### Corrigido

- **Anexo grande demais:** foto ou vídeo acima de 30 MB é recusado com
  aviso, em vez de ocupar a memória do servidor (ajustável com
  `ANEXO_MAX_MB` no `backend.env`).
- **Falha ao abrir anexo derrubava a sessão:** quando o Controllr recusava
  o arquivo, o app podia entender como sessão expirada e voltar para o
  login. Agora só mostra que não conseguiu carregar.

### Segurança

- Cookie de sessão marcado como `Secure`: só trafega em HTTPS
  (`SESSION_COOKIE_SECURE=0` desliga, apenas para testes por http).

## [1.14.1] - 2026-10-06

### Adicionado

- **Filtros na tela de OS:** busca por cliente, rua, bairro, serviço,
  protocolo ou técnico (sem acento, várias palavras); botões coloridos
  **Todas** (verde), **Hoje** (azul), **Atrasadas** (vermelho) e **Próximas**
  (roxo); seletores de **etapa** e de **tipo de serviço**. Mostra "N de M
  OS" e "Limpar filtros"; a escolha fica guardada enquanto o app estiver
  aberto. Tudo na lista já carregada.
- **Prévia do anexo na tela da OS:** a foto escolhida aparece na hora,
  embaixo do botão "Anexar", com "Enviando…" e depois "Enviado" (ou
  "Falhou").

### Corrigido

- **Botão de WhatsApp faltando:**
  - na próxima OS do dia (tela inicial), ao lado do "Ligar", usando o
    primeiro celular do cliente mesmo que o primeiro número seja fixo;
  - na tela da OS, cada número do cliente tem os seus botões (antes só o
    primeiro);
  - celular no formato antigo (DDD + 8 dígitos começando em 6 a 9) passa a
    ter WhatsApp, com o 9 na frente;
  - campo com mais de um número ("... / ...", "... ou ...") é separado.
- **Foto no histórico do chamado:** quando o Controllr manda a imagem sem o
  tipo certo, o servidor confere pelos primeiros bytes e mostra a foto
  (antes virava download). Imagem que o aparelho não consegue mostrar (ex.:
  HEIC do iPhone no Android) vira link para baixar, em vez de quebrada.
- **Site fora do ar depois de instalar com certificado já existente:** o
  instalador gravava a configuração do site no Nginx/Apache mas só a ativava
  no passo de emitir o certificado; quando o certificado já existia, a porta
  443 ficava sem o app. Agora o site é ativado sempre.
- **Renovação do certificado:** a porta 80 mandava tudo para HTTPS, inclusive
  a verificação do Let's Encrypt, e a renovação automática ia falhar. Agora o
  caminho `/.well-known/acme-challenge/` é atendido em HTTP.

## [1.13.1] - 2026-10-05

### Adicionado

- CPF/CNPJ, telefone e CEP com máscara, e botões **Ligar** e **WhatsApp**
  (WhatsApp só para celular) nos telefones do cliente e no contato da OS.

### Alterado

- **Visual mais limpo e fácil de ler em campo:**
  - a fonte do app vale também em campos, listas e menus (antes alguns
    caíam em Arial/Roboto);
  - cinzas de apoio mais escuros, legíveis sob sol (contraste mínimo AA);
  - cabeçalho das telas mais baixo, sobrando mais espaço para o conteúdo;
  - tela inicial: resumo do dia na saudação ("3 OS para hoje · 1
    atrasada"), avatar com as iniciais do técnico, lupa na busca e atalhos
    em 3 colunas; "Abrir OS" não quebra mais em duas linhas;
  - lista de **OS / Suporte**: etapa de cada OS (Agendada, Respondida, Em
    andamento) em vez de "Aberta" para todas, "Hoje 09:00" em vez da data
    completa, bairro junto do cliente e OS atrasada destacada em vermelho;
  - erro ao carregar uma tela com o mesmo visual em todo o app (ícone,
    mensagem e "Tentar novamente").
- Aviso de OS nova mostra o **endereço** (rua e número) em vez do bairro:
  "Instalação — Rua B, 12 · hoje 14:00". Sem rua cadastrada, o bairro.
- **Tela de login:**
  - o teclado do celular não põe mais maiúscula nem "corrige" o usuário
    (evitava login recusado por "Anderson" em vez de "anderson");
  - Enter no usuário vai para a senha; na senha, entra;
  - aviso de Caps Lock ligado (teclado físico);
  - "Entrando…" com indicador girando e campos travados enquanto espera;
  - erro em caixa com ícone, que some ao corrigir; o bloqueio por muitas
    tentativas aparece como aviso de espera;
  - campo vazio avisado no próprio campo, no lugar do balão do navegador;
  - "Acesso do técnico" abaixo da marca, logo maior, campos no mesmo
    arredondado do resto do app e botão de tema claro/escuro no canto.

### Corrigido

- **Atrasada** só aparecia em OS de dias anteriores: uma OS de hoje às 08:00
  ainda em aberto à noite ficava sem a marca. Agora é atrasada a OS que já
  passou do dia e hora agendados e ainda não foi iniciada (OS em andamento
  não conta), na tela inicial, no resumo do dia e na lista de OS.

## [1.12.2] - 2026-10-05

### Adicionado

- **Avisos de OS nova no celular** (notificação, mesmo com o app fechado).
  O servidor procura OS nova a cada minuto (`AVISOS_INTERVALO_SEGUNDOS`)
  com um usuário de consulta do Controllr e avisa o técnico responsável:
  tipo, bairro e horário, sem o nome do cliente; tocar abre a OS. Liga e
  desliga no menu do avatar (**Avisos de OS**). Várias OS novas de uma vez
  viram um aviso só. Continuam chegando depois do **Sair**; para parar, o
  interruptor. Se outro técnico entrar no mesmo celular, os avisos passam a
  ser dele. No iPhone, só com o app instalado na tela inicial. O
  `install.sh` gera as chaves e pergunta o usuário de consulta (ver
  `deploy/DEPLOY.md`, seção 6).

### Corrigido

- **Minhas OS de hoje** mostrava as OS que a pessoa **abriu** (`user_*` da
  OS), não as que ela **executa**. Agora usa o técnico responsável
  (`staff_username`), comparado com o login do app. O bloco também aparece
  sempre na tela inicial, sem depender de o login achar o número do técnico
  no Controllr.
- Mensagens informativas do backend não apareciam no `journalctl` (o
  uvicorn só mostra as próprias): agora aparecem, por exemplo "Vigia de OS
  ligado" ao iniciar e "N aviso(s) enviado(s)" quando sai aviso de OS nova.

## [1.11.0] - 2026-10-05

### Adicionado

- Auditoria registra também: criar, editar e excluir **endereço** (com o
  antes → depois de cada campo e da localização), localização do
  equipamento, criar e editar **telefone**, e cancelar e reabrir **OS** (com
  o motivo). O "como estava" e o nome do cliente são lidos no próprio
  Controllr. Novos filtros na tela: Endereços, Localização, Telefones e OS.

### Corrigido

- Excluir endereço que o Controllr recusa agora responde erro; antes
  respondia sucesso e a tela podia dizer que excluiu sem ter excluído.

### Alterado

- Busca de cliente e detalhe do cliente mais rápidos: as consultas ao
  Controllr saem em paralelo (no máximo 6 ao mesmo tempo por pedido) em vez
  de uma de cada vez.
- Telas de Conexão e de ONU divididas em partes menores (`pages/conexao/` e
  `pages/onu/`), sem mudança no que aparece na tela.

## [1.10.0] - 2026-10-05

### Adicionado

- **Minhas OS de hoje** na tela inicial: a próxima OS do técnico em destaque
  (horário, tipo de serviço, cliente e endereço) com os botões **Rota**
  (Google Maps já em modo navegação até o endereço), **Ligar** (primeiro
  telefone do cliente) e **Abrir OS**; abaixo, as demais OS do dia. OS de
  dias anteriores ainda em aberto aparecem no topo como **Atrasada**. Só
  aparece quando o login identificou o técnico no Controllr.
- Auditoria: `AUDITORIA_USUARIOS=*` (ou `todos`) libera a consulta para
  qualquer técnico logado, sem precisar listar cada usuário.
- Auditoria grava, nas alterações de Wi-Fi e de acesso ao roteador, o
  cliente e o usuário PPPoE, o tipo de criptografia antes e depois, o login
  e a porta anteriores e se a senha foi trocada (a senha em si nunca é
  gravada).
- Auditoria registra a **associação de ONU a cliente**: OLT, PON e número
  da ONU, serial, e cliente e usuário PPPoE em antes → depois (o novo vem
  da conexão conferida no Controllr). Novo filtro **Associações** na tela.

### Alterado

- Tela de **Auditoria** mais fácil de ler: ações agrupadas por dia (Hoje,
  Ontem...), ícone e cor por tipo de ação (remoção em destaque), quadro de
  **antes → depois** com o valor antigo riscado e o novo em verde, o IP
  (IPv4 ou IPv6) numa linha própria abaixo do técnico, detalhes
  (OLT, ONU, serial, cliente, PPPoE) em grade, e filtro por tipo de ação em
  botões no topo, no lugar da lista suspensa.
- Filtros da Auditoria em duas colunas: **De** acima de **Até**, e
  **Técnico** acima do botão **Filtrar**.

### Corrigido

- Associar ONU a um cliente confere se a conexão devolvida pelo Controllr é
  mesmo a escolhida e pertence ao cliente; senão recusa, em vez de gravar na
  ONU o usuário e a senha PPPoE de outra conexão.

### Segurança

- Anexo de chamado: só imagem (exceto SVG), vídeo, áudio e PDF abrem na
  tela; qualquer outro tipo (HTML, SVG, texto...) é baixado como arquivo,
  isolado e sem script. Antes, um anexo HTML aberto no app podia rodar
  código com a sessão de quem clicou.

## [1.7.2] - 2026-10-05

### Adicionado

- **Consulta da auditoria no app** (Ferramentas → Auditoria): quem
  reiniciou, removeu ou renomeou ONU e quem alterou Wi-Fi ou o acesso ao
  roteador, quando e de qual IP, com filtro por técnico, ação e período. Só
  para os usuários em `AUDITORIA_USUARIOS` (o instalador pergunta uma vez).
- **Limite de tentativas no login**: 5 senhas erradas do mesmo IP, ou 10 do
  mesmo usuário, bloqueiam por 15 minutos sem nem tentar no Controllr —
  protege as senhas dos técnicos e evita bloqueio da conta lá.
- Primeiros testes do backend (`backend/tests`, `requirements-dev.txt`).

### Alterado

- Log de auditoria dividido por mês (`logs/auditoria-AAAA-MM.jsonl`), com os
  de mais de 12 meses apagados automaticamente (`AUDITORIA_RETENCAO_MESES`).
  O arquivo antigo continua aparecendo na consulta.
- Notas das releases no GitHub montadas pelo `tools/notas_release.py` a partir
  deste CHANGELOG: título "v1.6.1 · assunto", seções com ícones, cada item numa
  linha só, comando de atualização copiável e link para comparar com a versão
  anterior. Aplicado a todas as releases.
- Auditoria mostra a ONU como ela aparece na tela: **OLT pelo nome**
  (sempre), PON e número da ONU, serial e, ao renomear, o nome anterior →
  novo. Reiniciar, remover e renomear passam a gravar esses dados; nos
  registros antigos eles vêm da mesma busca de ONU que a tela usa no
  Controllr (só vale o resultado cujo número confere), em paralelo, poucas
  de cada vez, e guardados por 10 minutos.

### Corrigido

- **IP da auditoria podia ser falsificado**: o app confiava primeiro em
  `CF-Connecting-IP` e no primeiro IP do `X-Forwarded-For`, que o navegador
  pode mandar com qualquer valor. Agora usa o `X-Real-IP` do proxy ou o
  último IP do `X-Forwarded-For` (o que o proxy acrescenta). No Apache, o
  `X-Real-IP` chegava como "(null)": o vhost passa a usar
  `expr=%{REMOTE_ADDR}`.

## [1.6.1] - 2026-10-02

### Adicionado

- Integração opcional com o Coletor de OLTs (projeto COLETA-OLT) no mesmo
  domínio, em `/olt/`: o menu **OLTs** só aparece no painel quando o coletor
  está instalado (`/olt/api/saude` responde) — sem ele, nada muda. O coletor
  aceita a sessão do técnico (cookie `TECSESSION`, validado no `/auth/me`),
  então quem está logado no PWA entra direto, sem outra senha.
- Login aceita `?voltar=/olt/...`: quem abre o coletor sem sessão entra no
  técnico e volta para onde estava (só caminhos de `/olt/`).
- Vhosts de exemplo (Nginx e Apache) incluem, se existir, o trecho que o
  coletor grava em `/etc/coletor-olt/web/` — sem o coletor, o include não
  acha nada.

### Alterado

- Service worker não responde navegações de `/olt/` com o app do técnico.

### Corrigido

- `deploy/install.sh` atualiza o próprio arquivo com `git pull` durante a
  execução; como o bash lê o script aos poucos, a versão nova podia ser
  executada pela metade. Agora o script inteiro é lido antes de começar.

## [1.5.0] - 2026-09-15

### Adicionado

- Motivo e data/hora da última queda da ONU (`onu_last_down_reason`/
  `onu_last_down_time`, campos não documentados do Controllr) exibidos
  no card de status da tela ONU.

## [1.4.0] - 2026-09-12

### Adicionado

- Detecção de sessão encerrada manualmente no painel Controllr:
  checagem periódica (`CONTROLLR_LIVENESS_CHECK_SECONDS`, 60s) via
  `/web_auth/acl_perm/list`; se a sessão não for mais aceita, desloga
  o técnico.

### Alterado

- Autenticação com o Controllr passou de Basic Auth por requisição
  para o cookie de sessão do login, em toda chamada — Basic Auth abria
  uma segunda sessão "implícita" no Controllr, sem token pra fechar,
  duplicada na lista de usuários online do painel.
  `TechnicianSession.basic_auth` removido.
- Sessão do técnico não expira mais por TTL fixo (`SESSION_TTL_SECONDS`,
  removido) — validade decidida pelo Controllr via a checagem de
  liveness. `SESSION_COOKIE_MAX_AGE_SECONDS` (24h) limita só o cookie
  no navegador.
- Botão "Tentar novamente" trocado de `botao-primario` para
  `botao-secundario` nas 8 telas com esse estado de erro.
- Ícone da ONU trocado de roteador (MdRouter) para cabo (MdCable).

### Corrigido

- Logout não encerrava a sessão no Controllr quando o `/login`
  respondia com redirect — `ControllrLogin.login` agora lê o cookie do
  `cookie_jar`, não de `response.cookies`.
- Sessões órfãs no Controllr: a falha de liveness descartava a sessão
  local sem chamar `/session/logout` antes — extraída
  `encerrar_sessao_controllr`, usada nos dois lugares.
- Pull-to-refresh na tela Conexão sem cliente/CPE selecionado quebrava
  com "Informe client_pk...". Novo `atualizarTela` cobre o caso sem
  parâmetro.
- Botões com CSS de gradiente bespoke fora do sistema `.botao`
  ("Atualizar agora" e leitor de QR na ONU, busca em Conexão, "Entendi"
  do modal iOS) convertidos pro sistema padrão; nova classe utilitária
  `.botao-quadrado`.

## [1.3.0] - 2026-09-12

### Adicionado

- Rodapé da tela inicial (Home) com IPv4/IPv6 da rede atual, consultados
  automaticamente ao entrar na tela, exibidos como chips coloridos.
- Ferramenta "SIMET (NIC.br)" (top.nic.br/connection) no menu Ferramentas.
- Ferramenta "Meu IP": consulta o IPv4 e o IPv6 (quando a rede tem os
  dois) e a localização de cada um diretamente no app (Geolocation API
  do ipify), com cidade, estado, país, CEP, fuso horário, provedor e
  rede/ASN — em vez de abrir um site externo. Requer `IPIFY_API_KEY`
  configurada no servidor; o `deploy/install.sh` já grava a chave numa
  instalação nova.

### Corrigido

- IPv4/IPv6 da ferramenta "Meu IP" não eram descobertos: a CSP
  (`connect-src`) dos exemplos de configuração do Nginx/Apache bloqueava
  a chamada do navegador para api.ipify.org/api6.ipify.org, caindo
  sempre no IP genérico único detectado pelo servidor. Adicionados os
  dois domínios ao `connect-src`; também corrigido o rótulo mostrado
  para cada resultado (IPv4/IPv6/IP genérico, conforme o caso).

### Removido

- Ferramenta "Teste de DNS" (dnsleaktest.com) do menu Ferramentas.
- Link externo "Qual é meu IP" — substituído pela consulta inline "Meu IP".
- Link "Ver localização aproximada no mapa" da ferramenta "Meu IP".

## [1.2.0] - 2026-09-12

### Adicionado

- Tela "Clientes Offline": lista clientes com contrato ativo e CPE
  habilitado sem sessão ativa no momento. Acessível pelo menu principal,
  com atalho direto para a tela de Conexão de cada cliente. Campo de
  busca filtra a lista por nome, usuário PPPoE, contrato ou CTO.

### Corrigido

- `total` das listagens do backend (`brbyteapi`) refletia o tamanho da
  página atual em vez do total real no servidor. Corrigido para usar o
  `total` retornado pelo próprio Controllr no corpo da resposta.

## [1.1.0] - 2026-09-11

### Adicionado

- Tela de Financeiro: faturas (cobranças) do cliente, com status (paga,
  em aberto, atrasada) e indicação de pagamentos em observação, além de
  ação para registrar uma nova observação numa fatura em aberto. O
  acesso é controlado pela liberação de ACL do técnico no Controllr.

### Alterado

- Tela de detalhe do cliente: "Financeiro" passa a ser uma seção própria
  (como Telefones, Endereços etc.), com o botão "Cobranças" abaixo do
  título levando à tela de faturas. O atalho "Conexão" foi removido de
  dentro do Contrato (mantido por CPE, na seção "Conexões"). As ações de
  navegação da tela (Cobranças, Conexão, ONU, Ver no Google Maps,
  Adicionar telefone, Ver contrato assinado) usam o mesmo estilo de
  botão colorido por área da tela de Conexão, em vez do chip neutro.

### Corrigido

- Observação de pagamento criada pelo app nascia desabilitada. O campo
  `obs_status` do Controllr usa `0` para habilitado (valor diferente de
  zero é desabilitado).

## [1.0.0] - 2026-09-10

Primeira versão estável, já validada em uso real pelos técnicos em produção
(`tecnico.provedorsupersonic.com.br`). Consolida todo o desenvolvimento inicial do
aplicativo.

### Adicionado

- Autenticação do técnico com sessão própria por cookie (`TECSESSION`),
  refletindo o login/logout do Controllr.
- Busca unificada de cliente (nome, CPF/CNPJ, contrato ou usuário PPPoE) com
  sugestões ao vivo.
- Detalhe do cliente com endereço, contrato (status de assinatura, itens e
  link de assinatura digital) e telefones, com atalhos para Conexão, ONU,
  Suporte e Ordem de Serviço.
- Edição de endereço do cliente com captura de localização (GPS) e link
  direto para o Google Maps.
- Tela de Conexão: dados do CPE (usuário PPPoE, IP/MAC, Circuit ID),
  criptografia Wi-Fi editável, observação, CTO/porta e acesso ao roteador.
- Sugestão de CTO por proximidade, a partir da localização do técnico.
- Status óptico da ONU: sinal, distância até a CTO, indicação de "dados
  coletados há X", edição do nome da ONU e ações de reiniciar/remover/
  associar cliente.
- Sessão online e histórico de sessão do cliente (usuário PPPoE, IP, MAC,
  Circuit ID e uso de banda).
- Fluxo de Ordem de Serviço (OS) com os 4 estágios reais (respondida,
  iniciada, finalizada) e confirmação obrigatória por item, separado dos
  chamados de Suporte.
- Tela de Suporte (chamados/chat) com visualização de fotos e vídeos
  anexados.
- Leitor de código de barras/QR nativo (Barcode Detection API), incluindo
  suporte no iPhone.
- Log de auditoria das ações sensíveis do técnico (ação, alvo e IP real).
- Menu de Ferramentas.
- Instalação como PWA, com prompt próprio de instalação no iOS.
- Identidade visual "SUPERSONIC": logotipo, ícones e sistema de botões
  unificado.

### Alterado

- Telas de Conexão e ONU consolidadas na tela do cliente, com navegação
  cruzada entre Cliente, Conexão, ONU, Suporte e OS.
- Buscas de cliente, ONU e usuário PPPoE unificadas em combobox com filtro
  parcial ao vivo.
- Layout e cores da tela de Conexão revisados para melhor leitura.
- Duração e resiliência da sessão do técnico aprimoradas (não trava mais ao
  trocar de usuário/CPE).
- Precisão da sugestão de CTO por proximidade ajustada à precisão real do
  GPS reportada pelo dispositivo.

### Corrigido

- Diversas correções de integração com a API do Controllr/BrByte (filtros
  `where`, codificação do corpo do POST, nomes de campo e colunas ambíguas)
  que causavam dados ausentes ou incorretos em cliente, endereço, CPE, ONU,
  contrato, sessão online e Ordem de Serviço — detalhamento técnico em
  `CONTROLLR_API_NOTES.md`.
- Logout passa a encerrar a sessão do Controllr corretamente, em vez de
  depender apenas do Basic Auth.
- Erro 400 em "Minhas OS" causado por `user_pk` ambíguo em
  `support_ctl/os/list`.
- IP "(null)" exibido no log de auditoria.
- Janela de amostragem do GPS que podia falhar ao obter a localização do
  técnico.
- `deploy/install.sh`: HOME inexistente do usuário de serviço e
  travamento ao atualizar com porta não padrão.

### Removido

- Envio de mensagem pelo chamado de Suporte.
- Paginação da lista de Suporte.
- Botão de busca redundante e aba "Clientes" da barra de navegação
  inferior.
- Link de Contrato na tela de ONU.

[não lançado]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.51.0...HEAD
[1.52.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.51.0...v1.52.0
[1.51.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.50.0...v1.51.0
[1.50.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.48.0...v1.50.0
[1.48.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.46.0...v1.48.0
[1.46.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.45.0...v1.46.0
[1.45.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.44.0...v1.45.0
[1.44.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.43.0...v1.44.0
[1.43.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.42.0...v1.43.0
[1.42.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.41.0...v1.42.0
[1.41.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.40.0...v1.41.0
[1.40.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.39.1...v1.40.0
[1.39.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.39.0...v1.39.1
[1.39.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.38.0...v1.39.0
[1.38.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.37.0...v1.38.0
[1.25.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.24.0...v1.25.0
[1.24.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.23.3...v1.24.0
[1.23.3]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.23.2...v1.23.3
[1.23.2]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.23.1...v1.23.2
[1.23.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.23.0...v1.23.1
[1.23.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.22.0...v1.23.0
[1.22.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.20.0...v1.22.0
[1.20.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.18.1...v1.20.0
[1.18.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.18.0...v1.18.1
[1.18.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.17.0...v1.18.0
[1.17.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.16.0...v1.17.0
[1.16.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.15.0...v1.16.0
[1.15.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.14.2...v1.15.0
[1.14.2]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.14.1...v1.14.2
[1.14.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.13.1...v1.14.1
[1.13.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.12.2...v1.13.1
[1.12.2]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.11.0...v1.12.2
[1.11.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.7.2...v1.10.0
[1.7.2]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.6.1...v1.7.2
[1.6.1]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.5.0...v1.6.1
[1.5.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC/releases/tag/v1.0.0
