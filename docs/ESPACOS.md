# Espaços de trabalho · Prévia 0.5.0

O instalador e o ZIP da 0.5.0 para Windows x64 usam os perfis do Orla em `%LOCALAPPDATA%\Orla`. Feche uma cópia antes de abrir outra. Para usar sites na grade, ative o painel pelo instalador ou siga o [registro do painel no portátil](PAINEL.md#ativar-e-remover-no-windows).

## Como experimentar

1. Abra o Orla pelo atalho instalado ou execute **Orla.exe**. Clique no ícone de camadas na barra para abrir **Espaços**.
2. Selecione um espaço. Há quatro modelos iniciais e espaço para criar mais oito. **Editar espaço** permite renomear qualquer um e remover os personalizados.
3. Escolha uma, duas ou quatro páginas. Use **Alterar página** para colocar um site HTTPS ou uma ferramenta. Arraste os divisores, ajuste com as setas ou dê dois cliques para centralizar. **Trocar de posição** muda a ordem. **Maximizar página** e **Restaurar divisão** preservam a grade.
4. Em **Aplicativos**, escolha os ícones da barra. **Papel de parede** muda a cena da nova aba do espaço. Uma grade cheia de sites mostra a cena apenas na miniatura.
5. Em **Abas do espaço**, escolha endereços públicos que queira guardar. **Retomar abas** abre os que faltam na janela atual e agrupa as novas abas quando há pelo menos duas. A opção de reabrir ao entrar no espaço vem desligada.

| Espaço | Conteúdo inicial |
| --- | --- |
| Pessoal | Relógio, pesquisa, atalhos e tema Sakura |
| Trabalho | Tarefas e calendário local |
| Estudos | Leitura com três iluminações e caderno de notas |
| Gaming | Acesso opcional a Twitch, Discord e Spotify, além do Orla Control |

Para acompanhar uma live enquanto navega, abra o canal da Twitch em uma aba, clique com o botão direito sobre o vídeo em reprodução e escolha [**Enviar para o Orla Player**](PLAYER.md#transmissões-ao-vivo-da-twitch). Mantenha a aba do canal aberta.

Ao digitar na barra de endereço, a lista de sugestões aparece à frente dos sites do espaço. Pressione **Esc** para fechá-la. As páginas continuam abertas e a divisão mantém o tamanho escolhido.

## Como os dados são tratados

- As abas comuns continuam no Chromium. É possível guardar até 12 endereços HTTPS por espaço. A seleção ignora credenciais explícitas, parâmetros e fragmentos. Confira o caminho antes de guardar. Ele pode conter informações privadas.
- A retomada compara o endereço exato da aba. Se o site redirecionar para outro endereço, o link original pode ser aberto novamente. O Orla preserva os outros grupos, as abas fixadas e as divisões existentes.
- Os sites da grade usam WebView2 dentro da janela do Orla. Eles compartilham a sessão dos aplicativos do painel. Podem pedir outro login. As extensões do Chromium, inclusive o uBlock Origin, atuam nas abas do navegador e não se estendem a essas páginas WebView2.
- Ao retornar ao espaço, o Orla restaura a disposição e os endereços salvos. Salve formulários nos próprios sites antes de trocar de espaço. O estado interno do site pode ser reiniciado.
- As configurações do espaço, as notas e as tarefas ficam no perfil. Na navegação anônima, ficam no armazenamento separado da sessão privada. A extensão deve estar habilitada em janelas anônimas.
- As métricas de CPU, RAM e rede exigem permissão e suporte do navegador. Referem-se aos processos da aba ativa e excluem os apps do painel. O modo Gaming antecipa para dois minutos o limite de inatividade das abas elegíveis da janela atual quando a suspensão está habilitada. A verificação é periódica. Abas com áudio, edição ou reprodução detectada são preservadas.

## Compilar e conferir a variante de desenvolvimento

Somente a compilação com `--spaces-preview` usa a pasta `%LOCALAPPDATA%\Orla-Espacos-050` e o registro `org.orla.painel.espacos`. Nesse caso, abra **Abrir-Orla-Espacos.cmd** na raiz das fontes para registrar o painel e entrar diretamente em Espaços. Depois de fechar a prévia, `.\Abrir-Orla-Espacos.cmd --remover-registro` remove esse registro e preserva os perfis e as notas.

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
npm.cmd run integration
node tests/spaces-private.mjs
```

Os dois testes abaixo usam uma área de trabalho descartável do Windows. Execute com a prévia fechada. O primeiro pode registrar o componente local por meio do iniciador. O segundo mede os controles nativos com quatro destinos locais, sem acessar contas externas. Para remover o registro exclusivo da prévia após a conferência, use o comando de remoção descrito acima.

```powershell
$env:ORLA_QA_SOFTWARE_PAINT = '1'
python tests/windows-launch.py --spaces --spaces-launcher
python tests/windows-panel.py --integrated --spaces
```
