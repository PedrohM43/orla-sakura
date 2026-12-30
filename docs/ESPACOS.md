# Espaços inteligentes e Orla Control 2.0 · Prévia local 0.6.0

A variante de desenvolvimento para Windows x64 tem perfil e registro de painel próprios. O instalador e o ZIP publicados da [versão 0.5.0](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.5.0) continuam disponíveis com a interface anterior.

## Como experimentar

1. Com a prévia compilada, abra **Abrir-Orla-Espacos.cmd**. Use o ícone de camadas da barra para voltar aos Espaços. Na faixa superior, clique no nome do espaço ou use **Alt + Shift + 1** a **9** quando a grade estiver em foco. Esses atalhos ficam inativos durante a edição de texto.
2. Escolha de uma a quatro páginas. A terceira opção reserva a altura inteira para a primeira página e empilha as outras duas à direita. Em uma janela estreita, as páginas ficam em coluna. Arraste os divisores, ajuste com as setas ou dê dois cliques para centralizar.
3. Clique no título para trocar o conteúdo. A alça de pontos permite arrastar uma página para outra posição. Também é possível clicar na alça e no destino. O botão de ampliar preserva a divisão. Use **Esc** para voltar.
4. Em **Abas abertas**, arraste um endereço para uma página ou clique nos dois em sequência. O Orla abre uma cópia do endereço na grade e mantém a aba comum. O painel tem sessão própria. Informações preenchidas, o ponto de reprodução e a rolagem da aba não são transferidos.
5. A grade lembra as alterações. **Salvar layout** guarda uma referência por espaço. Depois de editar, use **Restaurar layout** ao lado do botão Salvar. Em **Gerenciar espaços → Usar layout inicial**, volte ao modelo de fábrica. As duas operações preservam notas, tarefas, modo e abas comuns. Para recuperar uma nota que saiu da grade, volte a escolher **Caderno** no mesmo lugar lógico.
6. Em **Gerenciar espaços**, mude os aplicativos da barra, o papel de parede e o nome. Há quatro modelos e espaço para criar mais oito. Somente espaços personalizados podem ser removidos.
7. Em **Gerenciar espaços → Abas do espaço**, marque os endereços públicos que quer guardar. **Retomar abas** abre os que faltam na janela atual e agrupa as novas abas quando há pelo menos duas. A retomada automática ao entrar no espaço vem desligada.

| Espaço | Grade inicial | Modo inicial |
| --- | --- | --- |
| Pessoal | Relógio, pesquisa, atalhos e tema Sakura | Padrão |
| Trabalho | Tarefas, atalho do Gmail e caderno | Padrão |
| Estudos | Leitura com quatro iluminações e caderno | Economia |
| Gaming | Twitch, Discord e Spotify | Gaming |

Os serviços sugeridos aguardam o primeiro clique em **Fixar e abrir**. Depois disso, o espaço guarda o endereço e carrega o site ao mostrar aquela página. A disponibilidade e o login dependem de cada serviço.

Em **Estudos**, cada iluminação traz uma observação e uma pergunta diferentes. Ao trocar de espaço ou recarregar a mesma aba, o exercício retoma a cena escolhida. Use **Escolher outro material** para estudar com um site seu e manter o caderno aberto.

## Orla Control 2.0

Clique no velocímetro para mostrar ou recolher o painel. A grade reserva a largura necessária. Em telas muito estreitas, alterne entre o painel e as páginas. A janela lembra a escolha durante a sessão.

**Ativar medições** solicita a permissão opcional de processos do Chromium para o perfil. Os gráficos mostram apenas amostras reais e param quando a grade fica oculta. Na janela anônima, os contadores ficam desativados. Use o olho riscado para desligar as medições.

- **CPU e RAM** somam os processos de renderização que podem ser atribuídos às abas da janela e aos sites visíveis da grade. A memória exibida corresponde aos bytes privados. Cada núcleo pode contribuir até 100% de CPU. Os valores não representam todo o computador.
- **Rede** inclui somente as abas do Chromium. O WebView2 não fornece a mesma leitura por página. Um traço indica ausência de medição. Ferramentas locais que compartilham o documento do Orla, como tarefas e notas, não têm valores individuais.
- **Uso por página** ordena por RAM, CPU ou rede. Um processo compartilhado entre abas desta janela aparece uma vez. Processos compartilhados com páginas de fora da janela ou sem atribuição confiável são omitidos.

Os modos são exclusivos e ficam salvos por espaço. Com os dois desligados, vale o intervalo de **Desempenho**. O modo **Gaming** antecipa a suspensão de abas elegíveis para dois minutos e **Economia** para cinco. Economia também solicita ao WebView2 um alvo de memória menor para sites ocultos da grade sem áudio, quando há suporte. Ambos respeitam a suspensão desativada. A verificação é periódica.

**Liberar memória** verifica somente a janela atual. Uma aba precisa estar inativa há pelo menos dois minutos. Abas ativas, selecionadas, fixadas, em divisão, com reprodução ou edição detectada e sites protegidos permanecem abertos. **Reativar abas** recarrega somente as que o botão suspendeu e que continuam suspensas nessa janela. O resultado mostra a quantidade confirmada pelo navegador.

Para acompanhar uma live enquanto navega, abra o canal da Twitch em uma aba, clique com o botão direito sobre o vídeo em reprodução e escolha [**Enviar para o Orla Player**](PLAYER.md#transmissões-ao-vivo-da-twitch). Mantenha a aba do canal aberta.

Ao digitar na barra de endereço, a lista de sugestões aparece à frente dos sites do espaço. Pressione **Esc** para fechá-la. As páginas continuam abertas e a divisão mantém o tamanho escolhido.

## Como os dados são tratados

- As abas comuns continuam no Chromium. É possível guardar até 12 endereços HTTPS por espaço. A seleção ignora credenciais explícitas, parâmetros e fragmentos. Confira o caminho antes de guardar. Ele pode conter informações privadas.
- A retomada compara o endereço exato da aba. Se o site redirecionar para outro endereço, o link original pode ser aberto novamente. O Orla preserva os outros grupos, as abas fixadas e as divisões existentes.
- Os sites da grade usam WebView2 dentro da janela do Orla. Eles compartilham a sessão dos aplicativos do painel. Podem pedir outro login. As extensões do Chromium, inclusive o uBlock Origin, atuam nas abas do navegador e não se estendem a essas páginas WebView2.
- Ao alternar espaços no mesmo documento, o painel mantém até duas páginas por posição lógica, com limite de oito por grade. Endereços removidos ou substituídos saem da memória. Recarregar ou fechar a grade, trocar de janela, ultrapassar o limite ou reiniciar o navegador pode reiniciar o site. Salve formulários no próprio serviço.
- As configurações do espaço, as notas e as tarefas ficam no perfil. Na navegação anônima, ficam no armazenamento separado da sessão privada. A extensão deve estar habilitada em janelas anônimas.

## Compilar e conferir a variante de desenvolvimento

Somente a compilação com `--spaces-preview` usa a pasta `%LOCALAPPDATA%\Orla-Espacos-060` e o registro `org.orla.painel.espacos060`. Nesse caso, abra **Abrir-Orla-Espacos.cmd** na raiz das fontes para registrar o painel e entrar diretamente em Espaços. Depois de fechar a prévia, `.\Abrir-Orla-Espacos.cmd --remover-registro` remove esse registro e preserva os perfis e as notas.

Com os [pré-requisitos do Orla](BUILD.md) já instalados, execute em uma cópia separada do projeto. Os comandos criam a pasta local `release\Orla`.

```powershell
npm.cmd ci
node scripts/build.mjs --spaces-preview
node scripts/package.mjs
npm.cmd run check
npm.cmd test
cargo test --locked --release --features spaces-preview
cargo test --locked --release --features spaces-preview --test updater complete_portable_payload -- --ignored --exact
```

Para conferir a interface com o navegador compilado, defina o executável e a extensão da mesma pasta. A suíte de integração inclui os testes de Espaços e de retomada das abas. Os testes de combinação de faixas usam as variáveis `ORLA_FFMPEG` e `ORLA_FFPROBE`.

```powershell
$env:ORLA_ENGINE = (Resolve-Path release/Orla/runtime/chrome.exe).Path
$env:ORLA_EXTENSION = (Resolve-Path release/Orla/extension).Path
$env:ORLA_FFMPEG = (Get-Command ffmpeg.exe).Source
$env:ORLA_FFPROBE = (Get-Command ffprobe.exe).Source
npm.cmd run integration
node tests/spaces-private.mjs
dotnet run --project tests/panel/Orla.Check.csproj -c Release
```

Os testes abaixo usam uma área de trabalho descartável do Windows. Execute com a prévia fechada, um comando por vez, após a suíte de integração. Duas execuções independentes na mesma pasta podem disputar a gravação dos índices de regras da extensão em `_metadata`.

O primeiro comando de teste abre o iniciador, registra o painel da prévia e confere o ícone e o isolamento do serviço de rede. O segundo abre os três perfis simultaneamente duas vezes, preservando o estado entre as aberturas. O terceiro confere os controles da grade com quatro destinos locais. O último verifica a barra integrada, os aplicativos e a divisão. Nenhum deles exige login. Para remover o registro exclusivo da prévia, use o comando de remoção descrito acima.

```powershell
$env:ORLA_QA_SOFTWARE_PAINT = '1'
python tests/windows-launch.py --spaces --spaces-launcher --verify-icon --verify-network
python tests/windows-profiles.py --spaces
python tests/windows-panel.py --integrated --spaces
python tests/windows-panel.py --integrated
```
