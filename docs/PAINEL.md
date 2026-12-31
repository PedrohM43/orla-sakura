# Painel integrado do Orla · Prévia 0.9.0

Na prévia de [Espaços](ESPACOS.md), feche a versão anterior e use **Abrir-Orla-Espacos.cmd** na raiz do projeto. O comando registra o painel dedicado desta versão para seu usuário. O registro da edição estável continua separado.

Em **Configurações da barra**, ajuste a largura de 32 a 72 px. A barra começa com 46 px. O [Foco Inteligente](FOCO.md) ajusta o espaço do app, do Player e da página sem substituir a largura salva. Para mudar a ordem dos apps ou criar pastas, veja [Cenas e organização da barra](CENAS.md).

A edição para Windows x64 exibe cada serviço em uma área filha da janela do Orla. O conteúdo do aplicativo é carregado pelo Microsoft Edge WebView2. A barra usa a extensão local do Orla, com ícones incluídos no pacote. Não é preciso abrir uma aba do aplicativo nem mover outra janela.

## Como usar

- A barra começa à esquerda. O app abre imediatamente à direita dos ícones. A ordem inicial é **Ícones → App → Página**.
- A seta no topo do app troca a ordem para **App → Ícones → Página**. A seta na base da barra leva o conjunto para a outra borda. Lá, as duas ordens são **Página → Ícones → App** e **Página → App → Ícones**.
- As setas valem para a janela atual. Para guardar sua escolha, abra a engrenagem e escolha **Lado da barra de ícones** e **Abrir apps em relação aos ícones**. A miniatura mostra a ordem salva. Mesmo em uma divisão, o app fica junto aos ícones.
- **Lado a lado** é o padrão. Tanto a barra quanto o app reservam espaço. Para deixar o app por cima da página, escolha **Sobreposição** na engrenagem ou use o alfinete no cabeçalho. Arraste o divisor para ajustar a largura. O valor inicial é 350 px e janelas estreitas podem reduzi-lo para manter a página visível.
- Para ajustar o zoom, clique no nome do serviço. Confira o domínio exibido no cabeçalho antes de interagir. O site pode ter restrições de acesso por navegadores integrados.
- As setas duplas recolhem a barra. A alça na borda a restaura. Um segundo clique no ícone do app recolhe apenas o conteúdo.
- **Dividir páginas** usa duas abas comuns da janela. Mantenha uma página fixa, troque a outra pela lista em **Meu espaço** e use **Desfazer divisão** quando terminar. A posição e a fixação das abas no Chromium podem limitar as combinações. A página marcada como fixa em uma divisão é independente do comando do navegador para fixar uma aba.
- A integração da API do Muse é opcional. Ela tem [registro e autorização próprios](MUSE.md).

## Ativar e remover no Windows

O painel usa o [.NET Desktop Runtime 8 x64](https://dotnet.microsoft.com/pt-br/download/dotnet/8.0) e o [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/pt-br/microsoft-edge/webview2/). Para compilar o componente, instale o SDK do .NET.

**Instalador** · Feche o Orla, execute `OrlaSetup.exe` e siga o [guia de instalação](https://github.com/PedrohM43/orla-sakura/blob/v0.9.0/.github/GUIA.md#instalar-no-windows). Se faltar um componente, o assistente oferece instalação opcional via WinGet. Também é possível instalar os componentes pelos links acima e executar o assistente novamente.

**Se aparecer “Selecione a janela do Orla”** · Ative a janela e clique em **Tentar de novo**. Se o aviso persistir e você tiver usado outra cópia, o Windows pode estar chamando o painel da pasta antiga. Feche o Orla e execute o instalador da versão que pretende usar na mesma pasta em que a instalou. Marque **Transferir o painel da outra cópia do Orla para esta**. Se o assistente perguntar onde usar os apps, escolha **Usar nesta instalação**. Essa troca preserva as sessões do painel e os dados importados.

**ZIP portátil** · Use o pacote completo na pasta onde ele ficará instalado. As instruções abaixo aplicam-se à pasta que contém `Orla.exe`.

Com o Orla fechado, registre o componente para o usuário atual em PowerShell. O comando abaixo mostra o código de saída. Zero indica sucesso.

```powershell
$registro = Start-Process -FilePath .\painel\Orla.Painel.exe -ArgumentList '--register' -Wait -PassThru -WindowStyle Hidden
$registro.ExitCode
```

Isso grava o caminho de `painel\org.orla.painel.json` em `HKCU\Software\Chromium\NativeMessagingHosts\org.orla.painel`. O manifesto aceita apenas a origem da extensão do Orla. O componente também confere o executável do Chromium que o iniciou. Não abra o mesmo perfil em duas instalações diferentes.

Antes de mover ou excluir a instalação, feche o Orla e remova o registro pelo executável da instalação original.

```powershell
$remocao = Start-Process -FilePath .\painel\Orla.Painel.exe -ArgumentList '--unregister' -Wait -PassThru -WindowStyle Hidden
$remocao.ExitCode
```

Um código 4 indica que o nome já está registrado em outra pasta. O componente preserva o registro existente. Desative primeiro a instalação correspondente.

## Sessões e limites

Os apps usam `%LOCALAPPDATA%\Orla\Painel\<identificador do perfil>`. Cada perfil do Orla recebe um identificador aleatório. O WebView2 mantém cookies e dados por origem separados do Chromium principal. O primeiro acesso a um serviço pode exigir novo login. Para sair de um único serviço, use o menu da conta no próprio app. Retirar um ícone, revogar o registro do componente ou limpar dados das abas comuns mantém esses dados do WebView2.

**Encerrar todas as sessões locais no Windows**

1. Salve os rascunhos dos apps em todas as janelas deste perfil.
2. Abra a engrenagem da barra e vá a **Sessões do painel → Encerrar sessões do painel**. A ação também fica no editor de apps e na limpeza de dados.
3. Confira o aviso. **Cancelar** ou Esc preservam as sessões. **Encerrar todas** fecha os apps desse perfil, inclusive os recolhidos, e apaga cookies, dados locais dos sites e cache do painel. A operação mantém os ícones, as abas comuns e os outros perfis.
4. Aguarde a confirmação. Se houver falha, confira o registro do painel desta versão e tente outra vez. Essa ação local não revoga acessos em outros aparelhos. Para revogá-los, use o menu de segurança do serviço.

O componente usa [ClearBrowsingDataAsync do WebView2](https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2profile.clearbrowsingdataasync?view=webview2-dotnet-1.0.4129.50) no perfil do painel. As mensagens de controle trazem somente as etapas e o resultado da operação.

Os filtros e as permissões de site configurados na extensão do Chromium não se aplicam automaticamente ao WebView2. Em navegação privativa, o painel fica desabilitado. O conteúdo remoto não recebe acesso à API da extensão. O componente rejeita destinos sem HTTPS e cancela a abertura de protocolos externos. Alguns fluxos de autenticação que dependem de janelas auxiliares podem ter limitações.

Até oito conteúdos de apps ficam carregados por janela. Ao abrir outros apps, uma página antiga pode ser recarregada na próxima visita. Salve rascunhos importantes. As versões de avaliação devem ser usadas com dados de demonstração.

Sites que restringem a interface integrada podem exigir o painel do navegador disponível por **Alt+Shift+O**. Os navegadores em outras plataformas mantêm a lista de apps, as ferramentas de abas e o assistente local. O componente WebView2 desta prévia atende ao Windows.
