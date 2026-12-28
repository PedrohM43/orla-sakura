# Resultados da avaliação 0.1.0

> Esta página registra a primeira avaliação do Orla. Para a **prévia 0.4.1**, consulte os [testes do player e da barra](TESTES.md) e as [evidências da versão](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.4.1).

Medições de 27 e 28 de dezembro de 2026 em UTC. Host Windows x64, AMD Ryzen 5 3600X e 32 GB instalados. Linux x64 em Debian 13 virtualizado com WHPX, sete vCPUs, 8 GiB e janelas Xvfb na série atual. Testes com perfis descartáveis. Consulte [o protocolo](TESTES.md). Os JSONs com as amostras ficam em `artifacts/` na área de trabalho e no pacote de evidências. Os números descrevem as versões de avaliação com ungoogled-chromium, salvo indicação explícita de outro motor.

## Aceite

Nas instalações de teste, os 39 arquivos da extensão têm os mesmos resumos SHA-256 em Windows e Linux. As 17 suítes de integração passaram nas três edições, com o mesmo código de teste. Veja `integration.json`, `linux/integration.json` e `linux-fork/integration.json`. O motor próprio passou nas 18 etapas da bateria Linux, que incluem uma etapa com as 17 suítes. Consulte `linux-fork/fork.json`. O [protocolo](TESTES.md) inclui a verificação dos pacotes compactados e a recompilação limpa. As edições de avaliação ainda não têm assinatura de distribuição.

| Pedido | Resultado | Evidência ou lacuna |
| --- | --- | --- |
| Abrir em Windows e Linux | Comprovado para o iniciador e a interface com motores pré-compilados | Janelas nos três perfis, com abas verticais em trabalho, abas horizontais em pessoal e estudo, modo HTTPS ativo e pré-carregamento desligado. `launcher.json` em cada plataforma. |
| Chromium próprio | Compilação concluída no Linux | Chromium 159.0.8154.112 com 17 patches em 34 arquivos. O conjunto produziu o mesmo resultado ao ser reaplicado. GN gerou o projeto, o Ninja vinculou o executável e a verificação local conferiu 25 objetos C++. Consulte `patchset.json` e `linux/native-objects.json`. A edição para Windows usa um motor de terceiros. |
| Bloqueio de anúncios e rastreadores | Passou na bateria local | O servidor de teste não recebeu o subrecurso bloqueado. GET com parâmetros conhecidos foi limpo antes da rede. Exceção autorizada, bloqueio prioritário e regras de ameaça verificados. |
| Não prejudicar os 50 sites | Parcial | Na comparação pública, 39 páginas renderizaram nos dois perfis. As outras 11 falharam nos dois. A simulação das 50 navegações iniciais não encontrou bloqueio. Contas, compras e navegação interna continuam sem verificação. |
| Reduzir identificação digital | Parcial | Generalizações e variação de canvas confirmadas em testes locais. Workers ainda expõem diferenças no motor de terceiros. Não há medição independente de unicidade. |
| Usar menos RAM com dez abas iguais | Atingido nesta simulação | Orla Sakura registrou 10,7% menos memória exclusiva no mesmo site e 21,0% mais memória exclusiva em sites distintos. |
| Abertura mais rápida | Não atingido | O Brave abriu um perfil novo mais rápido nos dois cenários. O Orla teve mediana menor na reabertura do perfil temporário. |
| Zero telemetria | Evidência limitada às sessões observadas | Em seis horas de repouso por edição, as três versões não registraram no NetLog origens HTTP(S), WebSocket ou tentativas externas TCP ou UDP. No Windows apareceu `wpad:80` no resolvedor. Os ensaios não comprovam ausência permanente de telemetria. |
| macOS | Pendente | Scripts fornecidos. Sem hardware macOS, assinatura ou notarização nesta avaliação. |

## Memória e tempo

### Orla Sakura

A comparação usou seis rodadas por navegador em cada cenário, depois que as janelas de auditoria do Windows foram fechadas. Cada rodada mediu três amostras de memória após o carregamento. Os 72 instantâneos usaram listas estáveis de processos. O teste conferiu os arquivos da distribuição antes e depois da série. Na abertura e no encerramento da série não havia outros processos usando os dois executáveis medidos. A compilação terminou antes do teste. A máquina virtual do Linux permaneceu desligada. Outros programas continuaram em execução no Windows, o que pode influenciar principalmente os tempos de abertura e de carga. A CPU geral registrou 51,5% antes da série. A mediana durante as medições foi de 42,60% no primeiro cenário e de 47,40% no segundo. O mínimo de memória disponível foi de 9.294 MiB. O Brave instalado informou Chromium 159.0.8154.113 e o Orla usou Chromium 159.0.8154.112.

| Mediana | Orla, mesmo site | Brave, mesmo site | Orla, sites distintos | Brave, sites distintos |
| --- | ---: | ---: | ---: | ---: |
| Memória exclusiva USS, MiB | 249,77 | 279,78 | 339,31 | 280,43 |
| Soma de RSS, MiB | 540,88 | 889,31 | 1.034,95 | 890,12 |
| Abertura do contexto, ms | 800,5 | 616,0 | 823,5 | 456,5 |
| Primeira página desde o início, ms | 1.018,5 | 1.017,5 | 1.040,0 | 722,0 |
| Carregar as dez páginas, ms | 1.072,5 | 1.236,0 | 1.195,5 | 1.211,5 |
| Reabertura do contexto, ms | 709,5 | 752,0 | 714,0 | 811,5 |
| Primeira página na reabertura, ms | 769,5 | 917,0 | 775,5 | 1.063,5 |

Nas seis comparações com dez abas do mesmo site, o Orla usou menos memória exclusiva. A diferença entre as medianas foi de 30,01 MiB. Com dez sites distintos, o Brave usou menos memória nas seis comparações, com diferença de 58,88 MiB entre as medianas.

O Brave abriu o contexto inicial mais rapidamente na mediana dos dois cenários. Depois da abertura, o Orla carregou o lote de dez páginas em menos tempo nos seis pares do mesmo site e em quatro dos seis pares de sites distintos. Ao fechar e reabrir o navegador com o mesmo perfil temporário, o Orla exibiu a primeira página em menos tempo nos doze pares. As páginas eram locais, com conteúdo idêntico e execução sem janela. Os tempos não preveem o comportamento em sites públicos.

Consulte `bench-sakura.json`, `bench-sakura-mixed.json` e `bench-conditions.json`. O [protocolo de teste](TESTES.md) explica os intervalos de cada medida.

**Controle de interferência** — em uma série separada, uma segunda janela do Orla usou a mesma instalação ao mesmo tempo. A mediana de USS no mesmo site foi 192,41 MiB. Páginas de memória compartilhadas entre instâncias podem reduzir a contagem de memória exclusiva. Por esse motivo, a série simultânea foi preservada em `bench-audit/` e ficou fora do resultado principal.

### Série anterior

A série inicial foi medida antes da introdução da barra de apps e da arte Sakura. Seis rodadas por navegador e cenário, em ordem alternada, três amostras estáveis por rodada. A máquina virtual de compilação estava desligada nessa série. Havia outros processos no host e a carga não foi controlada em laboratório. O executável instalado do Brave informava 159.1.101.68, com Chromium 159.0.8154.113. O Orla usou Chromium 159.0.8154.112. O tamanho de página foi idêntico. Na segunda série, cada aba recebeu um nome de host distinto mapeado para o mesmo servidor local.

| Mediana | Orla, mesmo site | Brave, mesmo site | Orla, sites distintos | Brave, sites distintos |
| --- | ---: | ---: | ---: | ---: |
| Memória exclusiva USS, MiB | 240,79 | 270,72 | 327,90 | 270,39 |
| Soma de RSS, MiB | 540,49 | 888,93 | 1.035,55 | 890,35 |
| Abertura do contexto, ms | 1.384,5 | 748,5 | 1.157,5 | 700,5 |
| Primeira página desde início, ms | 1.528,0 | 856,5 | 1.299,5 | 1.773,5 |
| Carregar as dez páginas, ms | 1.808,5 | 1.635,0 | 1.487,0 | 2.243,5 |

A diferença de USS foi de −11,1% no mesmo site e +21,3% em sites distintos, sempre tomando o Brave como referência. A política `--process-per-site` permite reaproveitar processos de um mesmo site e o iniciador conserva `--site-per-process`. Na primeira amostra com o mesmo site, o protocolo listou nove processos no Orla e 15 no Brave. Com sites distintos, listou 18 e 15. A soma de RSS pode contar páginas compartilhadas mais de uma vez. Não se pode concluir superioridade geral de memória ou velocidade.

`bench.json` e `bench-mixed.json` guardam as leituras usadas. `bench-initial.json` documenta a primeira avaliação anterior à mudança de política de processos. Os arquivos `bench-concurrent*.json` são uma série preliminar sob carga concorrente. Uma tentativa com troca de PID foi descartada antes da série válida. A rotina agora exige a mesma lista antes e depois de cada amostra.

### Dez abas depois de meia hora

Foram quatro sessões independentes de 32 minutos no Windows, na ordem Orla, Brave, Brave e Orla. Durante o ensaio, a máquina virtual permaneceu desligada. Outros programas continuaram em execução no computador. Entre as leituras de 1 e 29 minutos da quarta sessão, o Windows também processou arquivos de cache de compilações antigas por cerca de um minuto. Os dois navegadores medidos usaram arquivos independentes desse cache. Cada perfil novo abriu dez cópias de um documento local no mesmo site. Nenhum outro processo usava esses dois executáveis ao início ou ao fim da série. A mediana de uso de CPU do sistema foi de 66,90% e o mínimo de memória disponível foi de 7.186 MiB.

A tabela usa MiB e mostra a mediana de duas rodadas por navegador. Cada ponto de cada rodada usa três amostras com a lista de processos estável. A coluna de diferença compara a memória exclusiva do Orla com a do Brave. A soma do RSS pode contar páginas compartilhadas mais de uma vez.

| Repouso | Orla USS | Brave USS | Diferença de USS | Orla RSS | Brave RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 min | 288,54 | 288,15 | 0,1% a mais | 670,39 | 933,21 |
| 29 min | 285,23 | 296,40 | 3,8% a menos | 674,42 | 945,39 |
| 32 min | 257,62 | 294,30 | 12,5% a menos | 648,83 | 945,48 |

Nas duas rodadas o Orla suspendeu nove das dez abas. O Brave manteve todas carregadas. Em cada rodada, o teste reabriu uma das abas suspensas do Orla e confirmou a recarga do documento. A leitura aos 32 minutos inclui o efeito das políticas de suspensão. Uma aba descartada precisa carregar de novo. Esse ensaio não mede o tempo de retorno. Consulte `bench-idle.json` e o [protocolo](TESTES.md).

## Compatibilidade

Em `compat-offline.json`, os 50 documentos principais do ranking consultado corresponderam apenas à regra de cabeçalhos de privacidade. O simulador não testa scripts, estilos, mídia, login ou ações nas páginas. A bateria online substituiu seis destinos por domínios de uso geral como descrito em [TESTES.md](TESTES.md). Os dois ensaios foram executados com as listas locais de publicidade, rastreadores e ameaças desta edição.

Sete acessos retornaram HTTP 403, em chatgpt.com, claude.ai, canva.com, nytimes.com, fandom.com, ebay.com e ozon.ru. Em x.com ocorreu `ERR_HTTP_RESPONSE_CODE_FAILURE`. Não foi possível determinar a causa desses bloqueios. Não houve tentativa de contornar barreiras de acesso. O arquivo `compat.json` registra as 50 observações desta rodada sem outra tentativa. As páginas foram abertas em perfil de teste sem autenticação. Os dados não certificam compatibilidade integral.

Um novo ensaio comparou a mesma amostra pública de 50 domínios com dois perfis limpos no Windows, um com a extensão do Orla e outro com o mesmo motor e as mesmas preferências sem ela. A ordem alternou por site. O [protocolo](TESTES.md#compatibilidade) explica os critérios. As 100 observações estão em `web-pair.json`.

| Resultado observado | Páginas | Detalhe |
| --- | ---: | --- |
| Renderizaram nos dois perfis | 39 | Resposta aceita, pintura e texto presentes, sem sinal de desafio detectado. |
| Renderizaram só no Orla | 0 | Todos os resultados positivos coincidiram. |
| Renderizaram só no controle | 0 | Nenhuma falha exclusiva do Orla nessa amostra. |
| Não renderizaram em nenhum | 11 | ChatGPT, X, Reddit, Claude, Canva, The New York Times, Fandom, eBay e Ozon devolveram 403. VK e Mail.ru responderam 200, mas excederam o prazo de navegação em ambos. |

O Orla e o controle renderizaram as mesmas 39 páginas. O navegador informou 549 falhas de requisição com `ERR_BLOCKED_BY_CLIENT` no Orla e zero no controle. Um site pode solicitar o mesmo recurso várias vezes. Esse número não conta anúncios distintos. Uma rodada por página não estabelece causalidade e não garante compatibilidade integral.

Em uma edição anterior, 41 páginas renderizaram no Orla e 38 no controle. A variação entre rodadas mostra a influência das condições do ensaio. As observações anteriores estão em `web-pair-before-keyboard.json`.

## Proteções e rede

A primeira compilação do motor próprio tinha oito patches. O teste de 35 segundos com a nova aba aberta registrou quatro origens web externas, cinco destinos TCP e quatro UDP. Ao testar a barra e o Muse localmente, surgiram seis origens web externas, cinco destinos TCP e seis UDP. Os registros `linux-fork/before-network-gui-35s.json` e `linux-fork/before-active-network.json` preservam esses resultados. A atividade incluiu serviços do Google de componentes, hora de rede e disponibilidade do modo de IA. O registro não revela o conteúdo criptografado nem permite classificá-lo como telemetria.

O [patch 0009](../patches/0009-background-network.patch) desliga o agendamento de componentes quando a rede em segundo plano está desativada, limita a consulta de horário às solicitações sob demanda e desativa o modo de IA do Google por padrão. Num diagnóstico posterior de 70 segundos, ainda apareceram duas origens de atualização de componentes. O Chromium classificava a busca automática do catálogo de modelos como uma ação de primeiro plano. O [patch 0010](../patches/0010-model-manifest.patch) trata o pedido no ponto de registro do catálogo.

O teste seguinte, também de 70 segundos, deixou de registrar a busca do catálogo, mas ainda detectou o download de reconhecimento de fala. Com o experimento de antecipação desse download desligado, o perfil de diagnóstico registrou 29 eventos em 90 segundos, sem origens web nem destinos externos TCP ou UDP. O [patch 0011](../patches/0011-speech-download.patch) respeita a opção de rede em segundo plano nesse ponto. O painel do Muse funciona de forma independente. A distribuição de avaliação exige manutenção manual dos componentes e do motor.

No teste de 35 segundos com janela gráfica, a versão com onze patches ainda consultou `www.google.com` e `www.gstatic.com`. O arquivo `linux-fork/eleven-network-gui-35s.json` registra dois destinos TCP e três UDP. O diagnóstico encontrou a consulta de decoração da nova aba em `/async/ddljson`. Ao suprimir o endereço do logotipo, uma sessão de 85 segundos registrou 29 eventos e nenhuma origem web ou destino externo TCP ou UDP. O [patch 0012](../patches/0012-search-logo.patch) aplica a decisão no serviço de logotipos.

A versão com 12 patches ainda fez uma consulta a `www.google.com` em 35 segundos, com um destino TCP e três UDP (`linux-fork/twelve-network-gui-35s.json`). A consulta só apareceu na quarta de seis repetições com perfis novos e resolução externa bloqueada. O caminho era `/async/newtab_ogb`. Ao exercitar a página interna sem a extensão, a mesma versão registrou a busca da barra e nenhuma busca de logotipo. Veja `linux-fork/before-newtab.json`. O [patch 0013](../patches/0013-newtab-bar.patch) trata esse carregamento adicional.

Com 13 patches, a página do Chromium aberta sem a extensão registrou 30 eventos em uma prova isolada de 20 segundos. O elemento da barra estava presente, sem pedidos da barra ou do logotipo. A sessão gráfica com a extensão e as opções normais registrou 29 eventos em 35 segundos. Os sete ensaios de 35 segundos a seguir usaram perfis novos e as mesmas preferências. A interface mudou entre a primeira e a segunda medição.

| Patches | Origens web | Destinos TCP externos | Destinos UDP externos | Arquivo em `linux-fork/` |
| ---: | ---: | ---: | ---: | --- |
| 8 | 4 | 5 | 4 | `before-network-gui-35s.json` |
| 11 | 2 | 2 | 3 | `eleven-network-gui-35s.json` |
| 12 | 1 | 1 | 3 | `twelve-network-gui-35s.json` |
| 13 | 0 | 0 | 0 | `thirteen-network-gui-35s.json` |
| 14 | 0 | 0 | 0 | `fourteen-network-gui-35s.json` |
| 15 | 0 | 0 | 0 | `graphics-network-gui-35s.json` |
| 17 | 0 | 0 | 0 | `network-gui-35s.json` |

No ensaio com digitação e navegação local, os 13 patches ainda permitiam uma consulta automática do corretor ortográfico ao abrir um campo de edição. Ela usou duas origens web, dois destinos TCP e dois UDP. O diagnóstico identificou a transferência do dicionário de inglês `en-US-10-2.bdic`, de 451.982 bytes. O arquivo `linux-fork/thirteen-active-network.json` guarda os totais. O ensaio isolado em `linux-fork/before-dictionary.json` também registrou a tentativa sem ação do usuário. A medição de seis horas iniciada com esse pacote foi interrompida e ficou fora dos resultados. O [patch 0014](../patches/0014-spellcheck-download.patch) preserva os dicionários instalados e a opção de tentar novamente.

Com 14 patches, digitar deixou de baixar o dicionário. Ao abrir o artigo em `127.0.0.1`, ainda apareceu uma tentativa UDP para `[2001:4860:4860::8888]:443`. Trata-se da sondagem de disponibilidade de rota IPv6 do resolvedor, sem prova de transmissão de um datagrama. O arquivo `linux-fork/fourteen-active-network.json` registrou 200 eventos, zero origens web externas e zero destinos TCP externos. O [patch 0015](../patches/0015-loopback-route.patch) dispensa a sondagem ao receber endereços IP literais de loopback.

A primeira revisão do patch 0015 concluiu a busca de um endereço local imediatamente nos dois caminhos do resolvedor. Passou nas 18 etapas de integração com o navegador aberto (`linux-fork/initial-fork.json`). Os testes específicos do Chromium revelaram uma diferença na ordem de conclusão dos pedidos de endpoints. Por isso, o ensaio de seis horas dessa revisão foi interrompido e excluído da comparação final.

### Testes de rede do Chromium

A seleção abrange 827 casos em 30 grupos de `net_unittests`. O primeiro ambiente isolado só tinha a interface de loopback. O Chromium pode detectar essa condição de modo assíncrono e alterar os sinalizadores do resolvedor durante uma simulação. Houve 722 sucessos, 22 falhas, três casos sem resposta no prazo, dez encerramentos anormais do processo de teste e 70 casos não executados. O resumo em `linux-fork/chromium-network-loopback.json` foi reconstruído a partir do registro textual. A rotina de conferência inicial esperava 80 casos num único grupo de endpoints. A revisão fixada contém 52 no grupo principal e 83 em seis grupos relacionados. A conferência atual exige os 827 nomes no comparativo e as contagens da revisão fixada.

Com o mesmo executável de testes e uma placa virtual sem acesso à internet, 817 passaram, um processo de teste encerrou com uma asserção e nove casos do mesmo lote não rodaram. O teste `Ipv6GloballyReachableCheckAsyncIpLiteral` esperava uma conclusão assíncrona para `127.0.0.1`. A resposta imediata contrariou essa expectativa. Veja `linux-fork/chromium-network-before-completion.json`.

A revisão final do patch 0015 entrega a resposta de endpoints de serviço por uma tarefa enfileirada, sem consultar a rota externa, e preserva a resposta síncrona para a opção `LOCAL_ONLY`. Após a correção, os 827 casos passaram na versão de controle com 15 patches. A versão com os 17 patches passou nos mesmos 827 casos, também sem repetir testes. Os dois ensaios usaram os mesmos filtros, interfaces e objetos de rede. Os ensaios, com 30 grupos cada, estão em `linux-fork/chromium-network-async.json` e `linux-fork/chromium-network.json`. A execução cobre os grupos indicados em [TESTES.md](TESTES.md#testes-do-próprio-chromium), uma fração da bateria completa do Chromium.

### Testes de apresentação e fila de eventos do Blink

O primeiro executável de controle reuniu os testes de apresentação de `blink_platform_unittests` e os casos da fila de eventos do service worker. A inicialização de uma instância do V8 exigida pela fila encontrou o estado `g_snapshot_file_type` sem valor. Dos 46 casos, 26 passaram, dois processos de teste foram interrompidos e 18 casos ficaram sem execução. Esses números descrevem o executável de testes. Consulte `linux-fork/chromium-frames-initial-runtime.json`. Ao carregar os dados de inicialização do V8 em um ensaio isolado, surgiu uma segunda incompatibilidade. A configuração de memória de `blink_platform_unittests` não permitia conectar a instância do V8 necessária ao teste de service workers. O roteiro revisado usa os dois programas originais do Chromium, com um caso por processo, nas condições de inicialização de cada grupo.

Com os dois executáveis originais, os 46 casos de referência passaram. O teste de apresentação executou 34 casos e a fila de eventos do service worker executou 12. Com os patches 0016 e 0017, os mesmos 46 casos e os seis novos passaram na primeira tentativa. A rodada final reuniu 35 casos em `blink_platform_unittests` e 17 em `blink_unittests`, distribuídos em 12 grupos. Cada caso foi executado em um processo separado, sem repetir os que falhassem.

A nova cobertura inclui notificações de apresentação atrasadas, mudanças do intervalo de repouso antes da inicialização, conclusão síncrona de eventos e manutenção do worker ativo. Os executáveis, filtros, artefatos de inicialização do V8 e objetos foram conferidos antes e depois da execução. O Chromium recompilado na árvore de testes coincidiu byte a byte com a edição usada nas sessões da barra. Consulte `linux-fork/chromium-frames-before.json` e `linux-fork/chromium-frames.json`. A seleção é parte dos testes do Blink.

### Abertura e endereços locais

A verificação isolada da versão com 17 patches abriu `127.0.0.1`, `127.0.0.2` e `::1` em perfis novos. Cada página respondeu com HTTP 200, uma requisição, zero consultas DNS e zero sondagens UDP. O endereço de controle `192.0.2.80` na interface virtual gerou uma sondagem rejeitada por falta de rota e uma tentativa TCP recusada, sem envio HTTP. Consulte `linux-fork/loopback.json`.

Em seis aberturas consecutivas da última versão do motor próprio, cada perfil vazio manteve uma nova aba por 45 segundos. Todas registraram 29 eventos, sem origens web, hosts do resolvedor ou destinos externos TCP ou UDP. As sessões de 35 e 300 segundos registraram 29 eventos cada, também sem tráfego externo observado. Ao forçar a página interna do Chromium sem extensão, o período de 20 segundos registrou 30 eventos, sem pedidos de logotipo ou da barra do Google. Consulte `linux-fork/repeated-newtab.json`, `linux-fork/network-gui-300s.json` e `linux-fork/newtab.json`.

Em redes isoladas, o corretor sem dicionário só tentou a obtenção do arquivo quando foi acionado o comando manual de repetir. A solicitação do componente de fala só apareceu com a ativação de legendas. Em cada teste com pedido explícito, o sistema rejeitou uma sondagem de rota IPv6 e a medição não registrou envio. Os controles sem intervenção do usuário não registraram consulta. Consulte `linux-fork/dictionary.json` e `linux-fork/speech.json`.

### DNS e HTTPS em uma rede isolada

Os testes Linux usaram redes descartáveis sem rota externa. Os relatórios do motor portátil ficam em `linux/` e os do motor próprio em `linux-fork/`.

| Prova sem extensão | Motor portátil | Motor próprio |
| --- | --- | --- |
| Endereço direto, alias normal e nome que só contém parte do sufixo | 3 páginas abertas | 3 páginas abertas |
| Dois aliases de rastreamento, um deles em cadeia | 2 páginas abertas | 2 pedidos bloqueados pelo resolvedor antes de chegar ao servidor |
| Sexto nome disponível no DNS comum | Página aberta | Página aberta |
| Sexto nome com provedor DoH em erro 503, modo estrito | Acesso recusado | Acesso recusado |

O segundo grupo repetiu o mesmo comportamento tanto no DNS comum quanto no DoH estrito. No modo estrito o servidor DNS comum recebeu zero consultas para os seis nomes testados, incluindo o destino indisponível. No modo de controle com DNS comum, o sexto nome resolveu normalmente. A verificação interna do bloqueio identifica o resultado −20 no NetLog. Os perfis novos usam o modo automático, que admite retorno ao DNS comum. Consulte `dns-control.json` e `doh-control.json` no portátil, além de `dns.json` e `doh.json` no motor próprio.

A prova de HTTPS usou a extensão e as preferências iniciais com uma autoridade de teste limitada ao perfil temporário. Os dois motores receberam por HTTPS a página inicial, o script permitido e o documento de destino de um link originalmente HTTP. O script misto não executou e o servidor HTTP registrou zero pedidos do navegador. Um link com certificado incompatível gerou um aviso nativo, sem permissão para continuar. O acesso HTTPS direto com outro nome inválido também falhou. Cada edição tem seu `https.json`. O procedimento está em [TESTES.md](TESTES.md#https-e-conteúdo-misto-no-linux).

Após o servidor HTTPS solicitar seis cabeçalhos de identificação detalhada, ele recebeu os seis tanto no carregamento do documento quanto na chamada `fetch` do modo padrão, nos dois motores Linux. Nos modos rigoroso e agressivo recebeu zero dos seis. Ao restaurar o modo padrão, recebeu os seis de novo. O servidor contou nomes de cabeçalho. Nenhum valor de identificação foi arquivado.

### Contadores de pacotes das duas edições Linux

Os dois iniciadores abriram o perfil pessoal em redes isoladas, sem NetLog ou DevTools. O sistema mediu zero pacotes e zero bytes nas interfaces de retorno local e de descarte, desde o lançamento, passando por 90 segundos na nova aba, até o encerramento. Cada calibração, antes e depois, detectou os três datagramas de controle. O serviço de rede manteve o isolamento nas duas observações de cada execução. Os arquivos `linux/idle-packets.json` e `linux-fork/idle-packets.json` registram as provas. O ensaio não mede outras redes, a atividade do usuário nem uma atualização de produção.

### Filtros e sessões de rede

O teste de cada uma das três edições manteve uma nova aba aberta durante seis horas com as preferências do iniciador e sem DevTools. No início e no fim de cada sessão, o teste conferiu o isolamento do serviço de rede e o inventário de arquivos. O NetLog inclui eventos internos. O número de eventos não mede o número de pacotes enviados.

| Sistema | Eventos | Nomes no resolvedor | Origens web externas | Destinos TCP externos | Destinos UDP externos | Registro |
| --- | ---: | --- | ---: | ---: | ---: | --- |
| Windows x64 | 119 | `wpad:80` | 0 | 0 | 0 | `network-gui-21600s.json` |
| Linux x64 portátil em Xvfb | 23 | Nenhum | 0 | 0 | 0 | `linux/network-gui-21600s.json` |
| Linux x64 com 17 patches em Xvfb | 34 | Nenhum | 0 | 0 | 0 | `linux-fork/network-gui-21600s.json` |

O serviço permaneceu em AppContainer nos dois pontos de medição do Windows. Nos dois pontos do Linux, o teste confirmou Seccomp e a restrição de novos privilégios. A entrada `wpad:80` pode aparecer na [descoberta automática de proxy](https://learn.microsoft.com/en-us/windows/win32/winhttp/winhttp-autoproxy-support). Esse registro sozinho não demonstra uma transmissão. O NetLog é específico do navegador e não captura todos os processos do sistema.

Os dois controles do motor próprio também completaram seis horas cada com uma nova aba em repouso. A revisão com 15 patches e a primeira revisão com 17 registraram 34 eventos cada, sem nomes no resolvedor, origens web externas ou destinos externos TCP ou UDP. Os dois controles confirmaram o isolamento do serviço no início e no fim. Esses testes não abriram conversas simuladas e não cobrem os problemas de apresentação e de repouso do worker registrados [nos ensaios com aplicativos](#tema-de-anime-e-aplicativos). Consulte `linux-fork/graphics-network-gui-21600s.json` e `linux-fork/worker-trial-network-gui-21600s.json`.

- **Séries anteriores de seis horas** — os relatórios `network-gui-21600s-legacy.json` registraram 119 eventos no Windows e 24 no Linux. Em ambos, o inventário permaneceu igual e não houve origens web nem destinos TCP ou UDP externos. O resolvedor do Windows registrou somente `wpad:80`. Uma rodada posterior no Windows (`network-gui-21600s-stage.json`) confirmou AppContainer no início e no fim. A rodada correspondente no Linux excedeu o limite de encerramento da janela e ficou fora dos resultados válidos. Os dois ensaios seguintes (`network-gui-21600s-eight.json`) terminaram com 118 eventos no Windows e 24 no Linux, sem origens web nem conexões externas. O serviço de rede estava isolado nas duas observações em cada plataforma. A revisão final da navegação por teclado tem medições próprias.

- **Exceções de bloqueio** — a primeira rodada no Linux expôs uma falha intermitente. A regra de exceção correspondia ao documento autorizado, mas o navegador bloqueou o primeiro script. Os registros `linux/features-before.json` e `linux/integration-before.json` preservam essa falha. A nova regra compara o site principal em cada pedido. A bateria em `exceptions.json` e `linux/exceptions.json` fez 32 navegações por sistema, incluindo duas com quadros de terceiros. O servidor recebeu os 21 pedidos esperados e nenhum dos 11 recusados. A remoção da exceção valeu na página aberta e o bloqueio manual prevaleceu. Uma simulação confirmou a prioridade da lista de ameaças.
- O compilador produziu 3.895 regras do EasyList e 9.500 do EasyPrivacy, com 51.815 e 43.782 domínios simples agrupados, respectivamente. A comparação de `filters.json` encontrou os mesmos 114.368 filtros individuais ao expandir os grupos, com menos 5.564 regras e 600.162 bytes. As âncoras DNS condicionais agrupadas também reconhecem o ponto de raiz final, como já ocorria com os domínios simples. A contagem de linhas ignoradas inclui sintaxe não suportada e seletores cosméticos processados à parte. Os modos superiores dispõem de 12.800 seletores cosméticos simples. A base de ameaças contribuiu com 244 regras para 124.728 domínios. As listas são instantâneos.
- A bateria de identificação registrou sinais booleanos de CPU, memória, Client Hints, áudio, WebGL, fuso, fontes e canvas. Os motores portáteis apresentaram variação de pixels e de codificação. Desativar a camada JavaScript não remove a opção de canvas do motor. Houve divergência de CPU e memória no worker dedicado. Nenhum perfil ou hash de identificação foi enviado a serviço de medição.
- No motor compilado, página e worker dedicado informaram quatro processadores lógicos e quatro GiB de memória, inclusive sem intervenção do script. A configuração padrão não variou as leituras de canvas do teste. Com o experimento opcional `OrlaCanvas2DReadbackNoise`, os pixels devolvidos por `getImageData` mudaram dentro do limite previsto na página e no worker. As leituras repetidas foram estáveis. A codificação por URL e a exportação em blob não mudaram. Veja `linux-fork/fingerprint.json` e `linux-fork/native-canvas.json`.
- **Uso local da barra e do Muse** — `active-network.json`, `linux/active-network.json` e `linux-fork/active-network.json` registraram cinco etapas em cada plataforma. A troca de paisagem, a edição de atalhos e a preparação de perguntas, seleção e títulos terminaram sem destinos externos web, TCP ou UDP observados. O servidor local em 127.0.0.1 apareceu nos três NetLogs e o resolvedor do Windows registrou `wpad:80`. Foram 250 eventos no Windows, 213 no Linux portátil e 190 no Linux com o motor próprio. Houve um canal de depuração local e nenhum envio ao Muse. A medição conferiu os arquivos do motor e da extensão antes e depois do ensaio.
- **Windows portátil** — sessão headless de 30 s, perfil descartável e preferências iniciais. Zero URL HTTP(S) e zero tentativa de TCP externo observadas. Houve resolução de `wpad:80`, relacionada à descoberta de proxy. A sessão gráfica de 60 s, sem porta de depuração, também não registrou URL HTTP(S) ou tentativa de conexão externa TCP ou UDP. Veja `network.json` e `network-gui.json`.
- **Quatro e cinco horas de edições anteriores** — os resumos `network-gui-14400s.json` e `network-gui-18000s.json`, em `artifacts/` e `artifacts/linux/`, cobrem sessões anteriores à revisão final. Nenhum mostrou URL HTTP(S) ou WebSocket, nem tentativa externa TCP ou UDP. Em cinco horas, o Windows registrou 119 eventos e a referência a `wpad:80` no resolvedor. O Linux registrou 24 eventos e nenhum host. As medições cobrem uma nova aba ociosa em perfil limpo e sem DevTools. O NetLog não captura todos os processos do sistema.
- **Windows por duas horas** — a edição anterior à barra Sakura registrou 273 eventos na janela gráfica em repouso. Houve referência a `wpad:80` no resolvedor. Nenhuma origem HTTP(S) e nenhuma tentativa de conexão TCP ou UDP externa foram registradas. Veja `network-gui-7200s.json`. A nova edição tem medição separada.
- **Outras duas revisões no Windows** — a edição Sakura inicial permaneceu 90 minutos em repouso. A edição com o atalho do painel corrigido permaneceu três horas. Ambas registraram a consulta WPAD no resolvedor, sem origens HTTP(S) ou tentativas TCP ou UDP externas no NetLog. Consulte `network-gui-5400s.json` e `network-gui-10800s.json`. Esses dois registros são anteriores à revisão final da barra.
- **Linux portátil** — sessões headless e em janela Xvfb de 30 s, sem URL HTTP(S), host externo ou tentativa de TCP externo registrados. Veja `linux/network.json` e `linux/network-gui.json`.
- **Linux por duas horas** — na edição anterior à barra Sakura, a sessão gráfica em Xvfb registrou 24 eventos. A lista de hosts estava vazia e não houve origem HTTP(S) nem tentativa de conexão externa TCP ou UDP no NetLog. Veja `linux/network-gui-7200s.json`.
- **Chromium do Debian** — a opção `--system` registrou consultas de horário, DuckDuckGo, contas e componentes, inclusive após aplicação das preferências. São conexões de fundo. Não se inspecionou a carga criptografada e não se atribui a elas uma finalidade de telemetria sem evidência. Veja `linux/network-debian.json`.
- **Windows** — a página `chrome://process-internals` informou `Site Per Process`. Em `chrome://sandbox`, os renderizadores registrados estavam em `Lockdown` com integridade `Untrusted`. Um ensaio inicial mostrou o serviço de rede sem isolamento próprio. Com a configuração atual e o preparo de permissões da instalação, o diagnóstico mostrou a categoria `Network` e os três perfis em janela apresentaram serviço de rede com token AppContainer. Veja `sandbox.json`, `network-sandbox.json` e `launcher.json`. São observações locais dos processos de teste.
- **Linux** — o diagnóstico registrou isolamento por site, camada de namespaces, espaços de nomes de PID e de rede e Seccomp-BPF com TSYNC. Nos três perfis, o serviço de rede apresentou filtro seccomp e `NoNewPrivs`. Os dois sistemas também leram o cookie de controle após duas respostas HTTP locais. Consulte `linux/sandbox.json`, `linux/network-sandbox.json` e `linux/launcher.json`.
- A verificação de tipos e os 20 testes TypeScript passaram nos dois sistemas. A bateria Rust passou em 22 testes no Windows e 21 no Linux. Há uma prova específica para o serviço de rede do Windows. Consulte `components.json`, `linux/components.json` e `linux-fork/components.json`. A verificação C++ isolada do comparador de CNAME também passou. A consulta do npm durante o desenvolvimento não informou vulnerabilidades conhecidas. Ela não cobre o motor nem o sistema operacional.

## Tema de anime e aplicativos

Na janela do Windows, o teste adicionou **Minha estante** a partir de uma aba aberta e escolheu **Manter barra ao navegar**. O painel apareceu à esquerda da página. O Muse preparou só o primeiro parágrafo selecionado, sem o texto do parágrafo seguinte. O aplicativo entrou à esquerda do artigo usando a mesma aba. A divisão foi encerrada sem carregar novamente os documentos. O perfil temporário exibiu o aviso **Você quis modificar esta página?**, que foi fechado somente na área de trabalho de teste. Consulte `windows-panel.json`, `janela-adicionar.png`, `janela-painel.png`, `janela-muse.png` e `janela-divisao.png`. As páginas são exemplos locais.

Em janelas compactas, o texto visível de Personalizar dava lugar a um ícone sem nome acessível. O controle ganhou nome e dica, e a busca vazia passou a mostrar um ícone de comandos quando a combinação de teclas não cabe. O teste de 390 × 460 exercita a paleta, a pesquisa, a personalização e a navegação por setas, Home e End sem acessar nenhum dos aplicativos.

A navegação por teclado foi verificada em janela compacta. As setas percorrem a barra, Home e End saltam às extremidades e o botão de comando abre a paleta. O teste conferiu a posição do controle de personalização e a devolução do foco ao fechar o painel.

Os seis ícones são locais. No Windows e no Linux, duas abas adicionaram atalhos simultaneamente e concluíram uma remoção e uma reordenação sem duplicar nem restaurar itens. A abertura concorrente também foi repetida com o endereço da aba ainda ausente. A bateria com sites simulados abriu WhatsApp à esquerda, alternou para Discord, encerrou a divisão sem fechar o app, verificou a ordem e persistência de um atalho e abriu o endereço oficial do Muse sem parâmetros de texto. O teste de janela em Xvfb confirmou painel esquerdo de 386 px em uma área de 1.480 px, leitura da aba ativa pelo Muse e divisão com a origem simulada do WhatsApp. O atalho Alt+Shift+O abriu o painel e Alt+Shift+M chamou o Muse com o painel aberto ou fechado. O comando **Manter barra ao navegar** preservou a barra sem duplicar os ícones da nova aba. Veja `linux/window-panel.json`. A largura da página de botões de 64 px foi testada isoladamente. Na janela do motor próprio, a faixa nativa ocupou 64 px ao lado de páginas web e liberou o espaço ao voltar à nova aba. O ensaio também alternou abas e comparou duas páginas em uma divisão com a divisão que inclui a nova aba.

O ensaio público separado no Windows registrou HTTP 200 e conteúdo renderizado em WhatsApp, Instagram, Discord, Telegram e Muse. O X respondeu HTTP 403. Confira `app-sites.json`. Essas verificações não abrangeram login, envio de mensagens nem respostas da IA. A leitura e a revisão do rascunho do Muse foram verificadas com dados sintéticos.

O [modo opcional da API](MUSE.md) usa um auxiliar em Rust. Os testes do protocolo exigiram a origem esperada, recusaram consultas antes da conexão e simularam respostas, cancelamento e erros. O teste do curl usou um servidor de loopback com chave fictícia. No Windows, a janela do sistema foi cancelada em uma área de trabalho de teste. No Linux, a extensão pediu a permissão nativa no Chromium, abriu a janela GTK, conectou com uma chave fictícia, revogou a autorização e removeu o registro temporário. Veja `muse-prompt.json` e `linux/muse-linux.json`. Não houve consulta paga nem validação de uma resposta autenticada da Meta.

Na primeira bateria de integração do navegador com 15 patches, antes da revisão da ordem de resposta do resolvedor, 17 das 18 etapas passaram. O teste do auxiliar do Muse excedeu o prazo antes de alcançar o botão de configuração. A automação alterava o fragmento do endereço durante a inicialização. O teste corrigido aguarda o ícone na barra, abre o painel pelo ícone quando necessário e confere seu estado antes de configurar a conexão. O mesmo pacote passou duas vezes seguidas nesse ensaio, além da verificação separada do portátil. A tentativa inicial está em `linux-fork/fork-before-muse-button.json` e `linux-fork/muse-linux-before-muse-button.json`. A correção mudou apenas o roteiro de teste.

Com **Manter barra ao navegar**, as três edições abriram uma conversa simulada à esquerda do artigo. Ao usar **Resumir esta página** com um trecho selecionado no artigo, a prévia não continha as mensagens, o rascunho, os dados de formulário nem o parágrafo fora da seleção. Ao desfazer a divisão, o foco voltou ao artigo, o rascunho permaneceu na conversa e havia um único painel. O teste não solicitou resposta à IA. Confira `panel-workflow.json` na raiz dos resultados e nas pastas `linux/` e `linux-fork/`.

Em cada uma das três edições, duas janelas do mesmo perfil mostraram o atalho personalizado na posição escolhida e abriram o site de teste em abas diferentes. Cada conversa conservou seu rascunho ao desfazer a divisão na outra janela. As janelas do mesmo perfil compartilharam o armazenamento local do site. Em outro perfil, o atalho e a marca local estavam ausentes. Depois de reiniciar o primeiro perfil, a ordem dos ícones e a marca original reapareceram. Os identificadores de janela e divisão da sessão anterior não foram reutilizados pelo painel. Os ensaios fecharam as conversas antes de sair, sem testar a recuperação de mensagens após fechar o site. Consulte `app-windows.json` em cada pasta de resultados.

O ensaio separado de suspensão automática usou duas conversas simuladas. Com o prazo original de 30 minutos e um alarme por minuto, a aba sem edição foi encontrada suspensa após 30 min 55 s no Windows e 31 min no Linux portátil. O texto digitado na outra aba permaneceu intacto. Nos dois casos, o clique pela barra recarregou a conversa vazia. Consulte `sidebar-idle.json` e `linux/sidebar-idle.json`.

Na revisão com 15 patches e a correção do resolvedor, a alternância ativa por uma hora completou 60 ciclos, 120 divisões e 301 conferências de rascunho. O teste sem janela com as abas em repouso falhou duas vezes. Na primeira, a última conferência bem-sucedida ocorreu aos cinco minutos. Na repetição, aos 15 minutos. Cada execução recebeu três avisos de falha de página. A segunda registrou duas falhas ao acumular um 61º quadro pendente de apresentação e uma ao reagendar um temporizador do service worker. Uma tentativa curta com janela gráfica virtual também registrou a falha do 61º quadro. Consulte `linux-fork/graphics-sidebar-session.json`, `interrupted-sidebar-idle.json`, `graphics-idle-retest.json` e `before-sidebar-window.json` na mesma pasta.

O patch 0016 conserva as notificações em lotes ordenados até a confirmação de apresentação. O teste curto passou tanto com ele isolado quanto após a primeira revisão do patch 0017. Nos dois ensaios, o navegador suspendeu a aba sem edição aos 116 segundos, voltou a carregá-la e manteve o rascunho durante a divisão da janela. Os prazos foram encurtados só nesses ensaios. Consulte `linux-fork/frames-trial-pilot.json` e `linux-fork/worker-trial-pilot.json`.

Na primeira revisão do patch 0017, que tratava a inicialização e o processamento de eventos, uma página falhou antes dos cinco minutos no teste de repouso. A verificação interna ainda indicava ausência de temporizador para reagendamento. Consulte `linux-fork/worker-trial-idle.json`. Em janela gráfica, a mesma revisão manteve o rascunho até a conferência de 25 minutos. A leitura seguinte falhou e o log registrou a mesma verificação interna. Veja `linux-fork/worker-trial-window.json`. No uso ativo, a mesma revisão completou 60 ciclos, 120 divisões e 301 leituras de rascunhos em uma hora. A alternância entre aplicativos não reproduziu a falha de repouso. Consulte `linux-fork/worker-trial-session.json`.

O navegador pode cancelar o temporizador ao manter o worker ativo sem colocar um evento na fila. A revisão seguinte registra a duração solicitada e só reagenda o temporizador se houver um intervalo de repouso em curso. O controle e as compilações intermediárias usam os mesmos 39 arquivos da interface, os mesmos três executáveis do Orla e os mesmos 480 arquivos auxiliares do Chromium.

Na revisão final do patch 0017, duas sessões ativas de uma hora cada completaram 120 ciclos, 240 divisões, 120 prévias do Muse e 602 leituras de rascunhos, sem falhas de página. Cada sessão usou um perfil novo e exibiu os mesmos cinco aplicativos. Nos dois testes de repouso com perfis novos, a suspensão da aba sem edição foi constatada aos 30 min 45 s e aos 30 min 56 s. A outra aba preservou o texto digitado. Na janela gráfica, a barra mediu 64 px, a aba de controle foi encontrada suspensa aos 30 min 55 s e a divisão seguinte preservou o rascunho até o fim da hora. Esses testes usaram páginas simuladas e o relógio real. Consulte `linux-fork/sidebar-session.json`, `linux-fork/sidebar-confirmation.json`, `linux-fork/sidebar-idle.json`, `linux-fork/sidebar-idle-confirmation.json` e `linux-fork/sidebar-window.json`.

Na primeira compilação com 15 patches, a alternância de aplicativos completou 59 dos 60 ciclos previstos. Duas páginas de teste falharam no último ciclo, após 118 divisões e 291 conferências de rascunho. A verificação posterior confirmou o mesmo conteúdo nos 481 arquivos do motor e nos 39 da extensão. O sistema estava compilando outra versão durante o teste. A causa das falhas permanece indeterminada. O resultado está preservado em `linux-fork/initial-sidebar-session.json`.

No teste de redirecionamento, uma observação a 3,2 segundos não confirmou a remoção do cookie no Windows. O teste passou a registrar o tempo e o número de solicitações explícitas ao mitigador. Em três novos perfis, a primeira solicitação confirmou a remoção do intermediário e preservou a origem após 4,74 s, 4,38 s e 4,30 s. Esses números incluem a espera do teste.

No Windows, o clique no ícone do WhatsApp também foi exercitado contra a página pública em perfil descartável, com Chromium sem janela. A primeira medição aguardou um evento de rede que não foi observado em 60 segundos. Ela ficou inconclusiva e está em `whatsapp-split-pilot.json`. O teste revisado aguarda a aba e confere o status da navegação no documento carregado. Recebeu HTTP 200 e detectou a tela de entrada do WhatsApp Web à esquerda da nova aba. Ao desfazer a divisão, as duas abas originais permaneceram abertas e o foco voltou à nova aba. Consulte `whatsapp-split.json`. Não houve leitura de código QR, vínculo de conta ou envio de mensagem.

Em outro perfil no Windows, o ensaio que aguardava a entrada do WhatsApp parou após 45 segundos. Nas duas rodadas seguintes com WhatsApp, Instagram, Discord e Telegram, o Orla abriu e reabriu a mesma aba nos quatro serviços, sem falhas de página. O teste reconheceu a tela de entrada de três deles. O WhatsApp respondeu com HTTP 200 e exibiu conteúdo, mas a tela de entrada não foi reconhecida, mesmo após dar foco à aba. As duas rodadas ficaram com resultado parcial. Consulte `social-rail-pilot.json`, `social-rail-passive.json` e `social-rail.json`.

Uma comparação adicional do WhatsApp em perfil limpo manteve o mesmo documento ao encerrar a divisão e passar de 737 para 1.520 px. Em cada largura, após 20 segundos com foco, havia conteúdo visível sem texto, botão ou instruções de entrada reconhecidos. O teste também não detectou aviso de largura insuficiente, erro de conexão ou navegador incompatível. Essa observação não identifica a causa da variação entre visitas. O campo `ok` de `whatsapp-layout.json` indica que foi possível comparar a mesma página, sem validar uma autenticação.

## Comportamentos demonstrados

Os testes de integração cobrem os três níveis de proteção, atalhos persistentes, troca de tema, leitor, paleta, painel e layouts. O descarte real foi exercitado adiantando o relógio somente no worker de teste. A captura autorizada, em Xvfb, produziu uma imagem de 1.050 × 2.250 e recorte de 175 × 220. O diálogo de salvamento foi simulado em memória. O cofre recusou frase inválida e bloqueou na mudança de aba. O tradutor local produziu texto em português com a conexão do contexto desativada. A expiração foi antecipada em perfil de teste, conferindo-se o retorno à política nativa nas cinco categorias.

Nos dois sistemas, o teste de três aberturas confirmou persistência inicial, depois exclusão seletiva de cookies e armazenamento ao ativar a limpeza. O favorito e a preferência sintética permaneceram. A prova de gravação concorrente no Windows e no Linux usou duas páginas da extensão e dados fictícios. Apenas uma criação simultânea venceu. Uma edição desatualizada foi recusada, pôde ser repetida depois da reabertura e os três registros foram recuperados em ambas as abas. A transferência cifrada entre dois perfis rejeitou a frase incorreta e não duplicou credencial, favorito ou histórico na reimportação.

O mesmo iframe de terceiro foi carregado duas vezes sob cada um de dois sites. O servidor acumulou uma, uma, duas e duas requisições ao recurso em cache. O armazenamento começou vazio e persistiu dentro de cada site. O iframe entre sites foi isolado nas quatro observações. A execução explícita de `Storage.runBounceTrackingMitigations` removeu o cookie do intermediário preservando o inicial. O prazo da limpeza automática não foi medido.

Nas edições Windows e Linux, o editor aceitou medidas válidas de CSS e rejeitou URL externa. Na primeira revisão, uma janela estreita aplicava o espaçamento compacto do tema mesmo com valor personalizado. A correção preservou a distância de 21 px entre os atalhos em janelas de 390, 800 e 1.440 px. A combinação de teclas remapeada persistiu após a recarga, o gesto redesenhado rolou a página e o painel fixado reutilizou uma aba existente em divisão nativa.

O monitor registrou CPU, RAM privada e taxa de rede em processos reais. A permissão foi concedida e revogada no Xvfb. Em Windows sem janela, uma cópia descartável do manifesto concedeu a permissão. Os dois testes simularam a visibilidade do painel. A meta de RAM de teste de 1 MiB preservou um processo compartilhado e permitiu suspender uma aba inativa em processo próprio. A meta de heap JS foi exercitada separadamente. São metas de suspensão, sem limitação rígida de recursos.

O instalador verificou pacotes completos do motor portátil nos dois sistemas e do Chromium próprio no Linux, incluindo a interface, com chaves descartáveis. A prova incluiu extração em diretório separado e conferência da árvore. Casos sintéticos cobriram alvo incorreto, repetição de versão e alteração de conteúdo. O empacotador recusou modificações, exclusões e arquivos extras na interface e no motor, em pacotes de teste descartáveis. O inventário da edição portátil contém os 39 arquivos da extensão, 75 arquivos do motor Windows e 673 do motor Linux. O pacote compilado no Linux tem os mesmos 39 arquivos da interface e 481 do motor. O retorno à versão anterior foi testado por falha de integridade. Não se usou um servidor real nem se executou o binário da cópia descartável.

## Antes de uso real

Restam a validação completa e contínua do motor, o rastreamento de correções críticas, distribuição assinada, recuperação de falhas funcionais, testes de longa duração, auditoria independente e validação do macOS. As metas de memória são flexíveis e o monitor do painel é parcial. A sincronização depende de ação explícita e usa união de cópias. Não existe canal de sincronização hospedado, serviço de verificação online de vazamentos, implementação própria de DoT ou compatibilidade plena com a sintaxe do uBlock Origin. A instalação direta de qualquer extensão do catálogo não está assegurada.
