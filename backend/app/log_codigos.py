"""Nome de cada log_code, como o painel do Controllr mostra em Logs > Código (capturado em 22/12/2026)."""

_PAINEL = """
1|Login Web - Sucesso
2|Login Web - Falhou
5|Log - Removido
10|[ACL] Função - Criado
11|[ACL] Função - Atualizado
12|[ACL] Função - Removido
13|[ACL] Função Permissão - Criado
14|[ACL] Função Permissão - Removido
20|[ACL] Usuário - Criado
21|[ACL] Usuário - Atualizado
22|[ACL] Usuário - Removido
30|Sessão Web - Removido
31|Logout Web
32|Linguagem Web - Alterado
33|Senha Web - Alterado
60|Licença - Troca de Level
100|Sistema - Reiniciar
101|Sistema - Parar
105|Configuração - Salvo
110|Disco - Cheio
111|Disco - Limpar
116|SSL - Criar
117|SSL - Atualizar
118|SSL - Remover
131|Rota - Adicionado
132|Rota - Removido
133|Rota - Configuração
140|VLAN - Criado
141|VLAN - Removido
142|VLAN - Definir
160|Endereço IP - Adicionado
161|Endereço IP - Removido
170|DNS Configuração - Alterado
171|DNS Cache - Remover
190|DNS FWD - Criado
191|DNS FWD - Removido
200|DNS Zona - Criado
201|DNS Zona - Atualizado
202|DNS Zona - Removido
210|DNS Registro - Criado
211|DNS Registro - Atualizado
212|DNS Registro - Removido
213|DNS Registro - Gerado
252|Driver - Fetch
254|Driver - Fetch Expiração
260|Atualizar - Instalar
261|Atualizar - Instalar Finalizar
262|Atualizar - Fetch
263|Atualizar - Extrair Falha
264|Atualizar - Fetch Expiração
265|Atualizar - Extrair Inválido
270|Fuso Horário - Alterado
271|Data - Alterado
280|NTP - Alterado
292|NTP - Servidor Atualizado
330|Hostname - Alterado
331|Linguagem - Alterado
350|Backup Criar - Início
351|Backup Criar - Finalizar
354|Backup - Download
356|Backup - Removido
360|Backup - Configuração
361|Externo Serviço - Criar
362|Externo Serviço - Atualizar
363|Externo Serviço - Remover
365|Backup Job - Criar
366|Backup Job - Atualizar
367|Backup Job - Remover
370|Backup - DropBox Upload Início
371|Backup - DropBox Upload Finalizar
372|Backup - DropBox Upload Falha
380|Backup - Google Upload Início
381|Backup - Google Upload Finalizar
382|Backup - Google Upload Falha
401|Mensagem - Leitura
402|Mensagem - Alterar Status de Leitura
1021|Configuração do Sistema - Logo Atualizado
1023|Configuração do Sistema - Endereço do Servidor Atualizado
1105|Cliente - Criado
1106|Cliente - Atualizado
1109|Cliente - Múltiplos Atualizados
1114|Cliente - Enviar Mail
1142|Anotações do Cliente - Criado
1143|Anotações do Cliente - Removido
1163|Contrato - Criado
1164|Contrato - Atualizado
1165|Contrato - Múltiplos Atualizados
1166|Contrato - Removido
1174|Contrato - Clear Sign
1205|Item do Contrato - Criado
1206|Item do Contrato - Atualizado
1207|Item do Contrato - Removido
1223|Contract Template - Atualizado
1233|Perfil - Atualizado
1263|Escritório - Atualizado
1270|Escritório - Upload Logo
1302|Endereço - Criado
1303|Endereço - Atualizado
1305|Endereço - Padrão Atualizado
1312|Telefones - Criado
1313|Telefones - Atualizado
1314|Telefones - Removido
1402|Produto - Criado
1403|Produto - Atualizado
1404|Produto - Removido
1412|Venda - Criado
1413|Venda - Atualizado
1414|Venda - Removido
1442|Equipamento - Criado
1443|Equipamento - Atualizado
1444|Equipamento - Removido
1446|Equipamentos - Múltiplos Atualizados
1462|Modelo de Equipamentos - Criado
1463|Modelo de Equipamentos - Atualizado
1464|Modelo de Equipamentos - Removido
1492|Emails - Criado
1493|Emails - Atualizado
1494|Emails - Removido
1502|Armazenamento - Criado
1503|Armazenamento - Atualizado
1504|Armazenamento - Removido
1510|Filtro - Criado
1511|Filtro - Atualizado
1512|Filtro - Removido
1513|Controle - Criado
1515|Controle - Atualizado
1516|Controle - Removido
1532|Usuário do Depósito - Criado
1533|Usuário do Depósito - Atualizado
1542|Item de Venda - Criado
1603|Ponto de Distribuição - Criado
1604|Ponto de Distribuição - Atualizado
1605|Ponto de Distribuição - Removido
1624|Setor de Distribuição - Atualizado
1701|Cupom - Criado
1706|Cupom - Removido
1711|Promoção - Criado
1714|Promoção - Atualizado
1753|Dici - Criado
1755|Dici - Removido
1765|Serviço - Atualizado
1766|Serviço - Removido
1923|Interessado - Atualizado
1925|Interessado - Convert
2002|Banco - Criado
2003|Banco - Atualizado
2004|Banco - Removido
2007|Banco - Múltiplos atribuídos
2022|Contas - Criado
2042|Contas a pagar - Criado
2044|Contas a pagar - Removido
2052|Carnê - Criado
2056|Carnê - Enviar E-mail
2075|Fluxo de Caixa - Criado
2077|Fluxo de Caixa - Atualizado
2095|Cobrança - Criado
2096|Cobranças - Múltiplos Criados
2097|Cobrança - Liberadas
2098|Cobrança - Bloqueado
2100|Cobrança - Multa/Juros Atualizado
2102|Cobrança - Atualizado
2103|Cobrança - Vencimento Atualizado
2104|Cobrança - Pagamento Desfeito
2105|Cobrança - Removido
2106|Cobrança - Recuperado
2115|Cobrança - Msg Sent
2121|Cobrança - Pagamento
2172|Verificar - Criado
2182|Detalhes da Cobrança - Criado
2184|Detalhes da Cobrança - Atualizado
2186|Detalhes da Cobrança - Removido
2202|Nota Fiscal - Proccessed
2203|Nota Fiscal - Removido
2210|Nota Fiscal - Impresso
2211|Nota Fiscal - Send Mail
2212|Nota Fiscal - Send Msg
2221|Nota Fiscal - Criado
2232|Invoice Return - Upload
2233|Invoice Return - Removido
2235|Invoice Return - Pagamento Processado
2252|Pagamentos em observação - Criado
2253|Pagamentos em observação - Atualizado
2254|Pagamentos em observação - Removido
2273|Remessa - Criado
2312|Operação de Pagamento - Criado
2315|Operação de Pagamento - Liberadas
2323|Cobrança - Configuração Change URL
2332|Cobrança - Gateway Notificação
2352|Emissor Fiscal - Criado
2353|Emissor Fiscal - Atualizado
2375|Nota Fiscal - Gerado
2377|Remessa Fiscal - Criado
2412|Tax Trib - Criado
2413|Tax Trib - Atualizado
2414|Tax Trib - Removido
3013|Páginas do Hotsite - Atualizado
3073|Contato do Hotsite - Lido
3085|Tema do Hotsite - Atualizado
3253|Suporte - Criado
3254|Suporte - Atualizado
4052|RADIUS NAS Template - Atualizado
4061|NAS Provision - Criado
4062|NAS Provision - Atualizado
4063|NAS Provision - Removido
4075|RADIUS NAS - Atualizado
4112|Sessão - Desconectar
4147|CPE - Criado
4148|CPE - Atualizado
4149|CPE - Removido
"""

# Sem nome no painel; deduzidos da URL gravada no próprio log.
_DEDUZIDOS = {
    2045: "Contrato - Verificação automática",
    2048: "Contrato - Verificação automática",
    2060: "Cobrança - Título gerado",
    3283: "OS - Criado",
    3285: "OS - Atualizado",
    4545: "ONU - Removido",
    4546: "ONU - WAN aplicada",
    4549: "ONU - Reiniciado",
}

NOMES: dict[int, str] = {
    **{int(codigo): nome for codigo, nome in (linha.split("|", 1) for linha in _PAINEL.strip().splitlines())},
    **_DEDUZIDOS,
}
