# SUPERSONIC Técnico

PWA de campo para os técnicos da SUPERSONIC, em `tecnico.provedorsupersonic.com.br`. O app fala com
um backend próprio, que fala com o Controllr usando a sessão do técnico; o
navegador nunca acessa o Controllr direto.

## Funções

- **Início:** OS do dia (abertas, atrasadas e concluídas), próxima OS, busca única (cliente, CPF/CNPJ, contrato, PPPoE, serial da ONU ou leitor de código).
- **Barra do atendimento:** liga Cliente, Conexão, ONU, OS e Financeiro do mesmo cliente, sem empilhar telas.
- **Cliente:** contratos e conexões habilitados (sem desativados), contato (ligar e WhatsApp) e endereço com CEP e localização pelo GPS.
- **Conexão:** diagnóstico "Por que está sem internet?", PPPoE, sessão online, Wi-Fi do roteador (com nome da rede, QR Code e envio pelo WhatsApp), acesso ao roteador, CTO e porta, histórico e quedas.
- **ONU:** sinal da ONU e da OLT, portas LAN, histórico do sinal e quedas (Coletor de OLTs e as guardadas pela OLT), subida, falta de energia e tempo online, credenciais com QR Code do Wi-Fi, renomear, reiniciar, remover e vincular a um cliente.
- **Registro de ONU nova** nas OLTs ZTE, com o template de WAN escolhido pelo técnico (as VSOL registram sozinhas).
- **OS:** situação do cliente no topo (conectado, bloqueado ou motivo do offline), etapas (responder, iniciar e finalizar), "Antes de finalizar", mensagens prontas para o cliente e anexos com fila sem internet. Fotos obrigatórias por tarefa, com carimbo de OS, data e GPS.
- **Mapa de CTOs:** CTOs mais próximas, portas livres, rota e cadastro, edição ou exclusão de CTO (com permissão); posição pelo GPS, por toque no mapa ou por coordenadas.
- **Registros de campo:** rompimentos (ponto pelo OTDR, causa, fotos e clientes afetados), ficha da CTO e da caixa de emenda, potência por porta, sinal piorando, preventivas e, para o admin, indicadores.
- **Atendimento:** roteiros com fotos, causa e solução, material usado, equipamentos recolhidos, conferência do cadastro, pedido de apoio e rota do dia.
- **Sem internet:** OS salvas no celular; etapas e fotos ficam em fila e são enviadas quando a conexão volta.
- **Clientes offline:** lista e mapa com o motivo de cada queda (queda na PON, sem energia, sem sinal, falha OMCC, sem PPPoE), filtros por motivo e por CTO e aviso de queda na PON.
- **Auditoria:** técnico, IP e ação; as ações de campo (OS, conexão, ONU, CTO e endereço) registram a localização do técnico. A permissão é pedida uma vez após o login e fica em Configurações › Localização.
- **Outras telas:** Financeiro (atrasadas primeiro, conforme a permissão no Controllr), chamados de suporte e Ferramentas (Meu IP, potência óptica e firmwares para download; o admin e os técnicos com a permissão "Enviar firmware" ou "Excluir firmware" organizam os arquivos, gravados em `/opt/supersonic-tecnico/firmwares`, até `FIRMWARE_MAX_MB`, padrão 1024).
- **Backup** (Ferramentas › Admin, só admin): backup diário no servidor, no MEGA, no Google Drive e em FTP, com horário e cópias por destino (serviço `supersonic-tecnico-envio`, código em `envio/`); baixa e importa os dados num `.bkp` cifrado com a senha de backup. As contas dos destinos não entram no arquivo: conectar de novo depois de reinstalar. Reinstalação: rodar `deploy/install.sh`, informar o usuário administrador, entrar e importar o arquivo. Sem o app: `python -m app.backup_cli abrir ARQUIVO.bkp PASTA_NOVA`, em `backend/`.
- **Avisos de OS nova** no celular (Web Push).

## Estrutura

- `backend/`: API em FastAPI. Usa o pacote `brbyteapi` (vendorizado em `backend/app/brbyteapi/`) com o cookie de sessão do Controllr de cada técnico. As sessões ficam gravadas e cifradas (`backend/app/sessions.py`), então atualizar o app não desconecta ninguém.
- `frontend/`: PWA em Vite, React e TypeScript.
- `deploy/`: instalador (`install.sh`), exemplos de vhost para Nginx e Apache e o passo a passo manual ([`deploy/DEPLOY.md`](deploy/DEPLOY.md)).
- `tools/notas_release.py`: monta as notas das releases a partir do CHANGELOG.
- [`CONTROLLR_API_NOTES.md`](CONTROLLR_API_NOTES.md): comportamento da API do Controllr levantado ao vivo (campos e filtros sem documentação oficial).

## Instalação e atualização

Primeira instalação:

```bash
git clone https://github.com/jmanoelslva/APP_PWA_TECNICO_SUPERSONIC.git
sudo bash APP_PWA_TECNICO_SUPERSONIC/deploy/install.sh
```

Atualização:

```bash
sudo bash /opt/supersonic-tecnico/deploy/install.sh
```

O instalador usa o Apache ou o Nginx que já estiver no servidor, cria um usuário de sistema e um serviço systemd para o backend (sem root e sem exposição direta), gera o build do frontend e configura o proxy, sem mexer nos outros sites. Antes das perguntas, o instalador baixa a versão nova e recomeça sozinho quando o próprio `install.sh` mudou. Erro em repositório de terceiros no `apt` vira aviso; se a instalação parar no meio, o serviço volta a subir com a versão anterior. O backend é atualizado para a versão mais nova de cada dependência, como o CI instala e testa.

## Desenvolvimento

Backend:

```bash
cd backend
python -m venv .venv
./.venv/Scripts/activate   # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
python -m pytest -q
```

As variáveis de ambiente estão em [`backend/.env.example`](backend/.env.example) (Controllr, sessão, anexos, auditoria, avisos de OS e chave do ipify). Dados do app ficam fora do git, na pasta `config/` da instalação: `permissoes.json` (perfis e permissões).

Frontend:

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173, com /api/* repassado ao backend na porta 8000
npm test
npm run build
```

O GitHub Actions (`.github/workflows/ci.yml`) roda build, testes e auditoria de dependências a cada push.

## Versões

Versionamento semântico, com o histórico em [CHANGELOG.md](CHANGELOG.md). As releases do GitHub juntam as versões de uma mesma rodada de trabalho (`GRUPOS` em `tools/notas_release.py`); as tags de todas as versões continuam no repositório.

```bash
python tools/notas_release.py 1.35.0            # mostra a nota
python tools/notas_release.py 1.35.0 --aplicar  # grava título e nota na release (gh)
```
