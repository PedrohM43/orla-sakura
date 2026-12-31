# Instalador do Orla para Windows x64

O [assistente em português](Orla.iss) usa o mesmo conteúdo do ZIP portátil. O pacote inclui o navegador, o painel, os avisos de terceiros e o guia offline. Para instalar ou desinstalar o programa, consulte o [guia visual](../../.github/GUIA.md#instalar-no-windows).

## Gerar o EXE

Em um checkout limpo, use Python 3.11 ou posterior e [Inno Setup 7.1](https://jrsoftware.org/inno-setup/downloads). A prévia 0.4.1 foi compilada com Inno Setup 7.1.1 x64. Verifique a assinatura do compilador conforme as [instruções do projeto](https://jrsoftware.org/inno-setup/documentation/topic_technotes.htm).

1. Coloque o ZIP portátil e o `SHA256SUMS.txt` da mesma versão em `release\v0.9.0\`. Confira a procedência de ambos antes de compilar.
2. No PowerShell, execute o comando na raiz do repositório, ajustando o caminho do compilador.
3. Localize `OrlaSetup.exe` e `OrlaSetup.exe.sha256` na pasta de saída. Para preservar um EXE existente, escolha um diretório novo com `--output`.

```powershell
python scripts/windows-setup.py --iscc "C:\Ferramentas\Inno Setup 7\ISCC.exe"
```

O [script](../../scripts/windows-setup.py) confere o SHA-256 do ZIP, valida cada caminho e verifica os inventários do motor, da extensão e do painel em `BUILD.json`. Também compara o manifesto do painel com a cópia do repositório. O Inno Setup recebe uma árvore temporária extraída do arquivo aprovado. Os bytes instalados devem corresponder aos do ZIP. O assistente e o desinstalador são adicionais.

O arquivo de somas original continua cobrindo os cinco pacotes da prévia. O instalador tem um arquivo de soma próprio porque foi acrescentado após a publicação da versão. O EXE original continua sem assinatura de distribuição.

## Edição de desenvolvimento

O [guia de assinatura](ASSINATURA.md) mostra como gerar e verificar a edição Dev com um certificado local. A opção `--dev-certificate` gera o ZIP, o instalador e o arquivo de somas em uma pasta separada, mantendo os artefatos originais. Essa identidade é válida para testes internos e não tem confiança pública.

## Escopo da instalação

- O destino sugerido é `%LOCALAPPDATA%\Programs\Orla Sakura`. Uma primeira instalação requer uma pasta vazia. Uma nova execução pode reparar os arquivos de uma instalação já registrada.
- A escolha de atalhos e o registro do painel são por usuário. A instalação mantém o navegador padrão e os diretórios de perfis do sistema.
- Quando faltam componentes, a tarefa opcional usa o WinGet para solicitar o .NET Desktop Runtime 8 x64 e o WebView2. Ela requer internet e pode pedir elevação. O navegador continua disponível caso a instalação dos componentes não seja concluída.
- Uma troca de painel exige a escolha do usuário na interface. Se outra cópia válida estiver registrada e a transferência estiver desmarcada, o assistente pergunta onde usar os apps. A opção inicial mantém a cópia anterior. A instalação silenciosa preserva o vínculo existente mesmo com `/TASKS=transfer`. A remoção só restaura o registro anterior se o manifesto da outra cópia ainda for válido e o registro atual pertencer à instalação removida.
- O desinstalador remove os arquivos instalados e os seis índices de regras criados na pasta da extensão. Os perfis e arquivos extras permanecem no disco.

## Verificar em uma conta de teste

Use uma conta sem instalação registrada do Orla Sakura. Feche o navegador primeiro. Os comandos abaixo executam o instalador e o desinstalador reais. A opção `--launch` também usa o teste existente de perfis com Pillow e psutil.

```powershell
python tests/windows-setup.py --launch
```

O [teste](../../tests/windows-setup.py) verifica caminhos inválidos, instalação, reparo, conteúdo dos arquivos, abertura dos três perfis em uma área de trabalho oculta e desinstalação. Ele desmarca os atalhos, o WinGet e o painel. Confere se o registro prévio do painel permaneceu intacto e se o desinstalador preservou um arquivo extra.

Para conferir a interface e os atalhos em separado, gere uma cópia de laboratório com um identificador próprio. Essa edição redireciona os atalhos para a pasta de teste e usa `HKCU\Software\OrlaSakuraInstallerLab` para simular o painel. Ela não executa o WinGet nem abre o navegador depois da instalação. Não a distribua.

```powershell
python scripts/windows-setup.py --iscc "C:\Ferramentas\Inno Setup 7\ISCC.exe" --lab --output .cache\orla-lab
```

### Testar o conflito entre duas cópias

Use apenas a edição de laboratório. Na chave de teste `HKCU\Software\OrlaSakuraInstallerLab\NativeMessagingHosts\org.orla.painel`, simule uma cópia anterior usando como valor padrão o caminho completo de um manifesto válido do ZIP extraído. Mantenha o executável do painel ao lado desse arquivo. Desinstale a edição de laboratório entre os cenários.

- Avance com a transferência desmarcada. **Cancelar** deve voltar às opções. **Manter na outra cópia** deve preservar o valor original.
- Escolha **Usar nesta instalação**. O resumo deve incluir a transferência e preservar a seleção de atalhos. Depois de instalar, confira o novo caminho e o valor `Previous` em `HKCU\Software\OrlaSakuraInstallerLab\Installer`. A desinstalação deve restaurar a cópia anterior.
- Com a transferência já marcada, o assistente deve avançar direto ao resumo. Em modo silencioso, mesmo com `/TASKS=transfer`, a cópia anterior deve continuar registrada.
- Em uma instalação limpa, sem registro prévio de laboratório, a escolha entre duas cópias deve ficar ausente.
