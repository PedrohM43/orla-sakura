# Assinatura de desenvolvimento para Windows

O Orla Sakura Dev usa um certificado autoassinado para testar a cadeia de compilação. A verificação compara a assinatura Authenticode com a impressão SHA-256 do certificado esperado. O Windows pode exibir **Editor desconhecido** ou um aviso do SmartScreen. A identidade não foi validada por uma autoridade pública. Mantenha as proteções do Windows ativas.

A versão original e a Dev têm atalhos e pastas de instalação distintos. Os dados dos perfis continuam em `%LOCALAPPDATA%\Orla`. Feche uma cópia antes de abrir a outra. Só uma pasta pode ter o painel registrado por vez.

## Conferir a edição Dev 0.4.2

Baixe [SHA256SUMS-Dev.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.2/SHA256SUMS-Dev.txt) junto com o instalador ou o ZIP Dev. Confira o arquivo correspondente seguindo o [guia de verificação](https://github.com/PedrohM43/orla-sakura/blob/main/.github/GUIA.md#conferir-o-download). A impressão SHA-256 do certificado continua a mesma. Cada versão tem suas próprias somas dos arquivos.

## Histórico de verificação da prévia 0.4.1

| Pacote | Conteúdo | SHA-256 |
| --- | --- | --- |
| [OrlaSetup-Dev.exe](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/OrlaSetup-Dev.exe) | Instalador e desinstalador assinados | `5d31644302c2ef8832f5b0ab555713384029fbf5086db9f691ecf1a2dcece031` |
| [Orla-Windows-x64-Dev.zip](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-Windows-x64-Dev.zip) | Portátil com cinco arquivos próprios assinados | `c42c86a517267d2ded0a44b0471b5bfc8eb41c9474362abc07b00cbb8cbde43b` |

Use o [arquivo de somas](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/SHA256SUMS-Dev.txt) ou os valores acima para conferir o pacote antes de abri-lo. O ZIP tem um hash externo. As assinaturas estão nos executáveis e na biblioteca do painel dentro do ZIP.

O certificado desta prévia identifica **Orla Sakura - Desenvolvimento** e expira em **28 de dezembro de 2027 às 17h44 UTC**. A chave privada é não exportável e fica no repositório pessoal do usuário que gerou o pacote. Nenhuma chave privada acompanha os downloads. Não instale o certificado nas listas de confiança para eliminar avisos.

```powershell
# Use a impressão do certificado publicada pelo responsável pela compilação.
$esperada = 'D17A577BA402D8F30EC4DAE9F1EE264E9F137DCAE5AB217F06D39E8F3EDEB28B'
$exe = '.\OrlaSetup-Dev.exe'
$arquivo = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash
$assinatura = Get-AuthenticodeSignature -LiteralPath $exe
$certificado = $assinatura.SignerCertificate
$arquivo -eq '5d31644302c2ef8832f5b0ab555713384029fbf5086db9f691ecf1a2dcece031'
$certificado.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256) -eq $esperada
$assinatura.StatusMessage
```

No PowerShell 7, as duas comparações devem retornar `True`. A última linha informa a decisão do Windows sobre a confiança pública. A verificação independente abaixo também valida a assinatura e o conteúdo sem executar os programas. Se os valores divergirem, interrompa o teste e confira a origem dos pacotes.

## Conferência offline

Use Python 3.12 e a biblioteca [LIEF](https://lief.re/doc/latest/tutorials/13_pe_authenticode.html) em um ambiente de desenvolvimento. Instale a dependência antes de trabalhar offline. Copie o EXE, o ZIP e o arquivo de somas Dev para a mesma pasta. A impressão do certificado deve vir de uma referência confiável e separada dos binários.

```powershell
python -m pip install --only-binary=:all: lief==1.0.0
$esperada = 'D17A577BA402D8F30EC4DAE9F1EE264E9F137DCAE5AB217F06D39E8F3EDEB28B'
python tests/windows-signatures.py .\release\v0.4.1\dev --dev-certificate $esperada
```

Acrescente `--original .\release\v0.4.1\Orla-Windows-x64.zip` para conferir cada entrada frente ao ZIP portátil original. Nesta edição, os dois pacotes têm os mesmos 162 arquivos. Foram preservados 156, incluindo Chromium, WebView2, a interface, os guias e as licenças. Os cinco binários próprios receberam assinatura e o inventário `BUILD.json` foi atualizado.

## Gerar os próximos pacotes

Use o checkout do Orla que inclui os scripts de assinatura, o PowerShell 7.2 ou mais recente, Python com LIEF, o [SignTool do Windows SDK](https://learn.microsoft.com/pt-br/windows/win32/seccrypto/using-signtool-to-sign-a-file) e o [Inno Setup 7.1](https://jrsoftware.org/inno-setup/documentation/topic_setup_signtool.htm). O fluxo normal sem assinatura continua disponível no [guia do instalador](README.md).

1. Prepare o ZIP original e o seu `SHA256SUMS.txt` em `release\v<VERSÃO>\`. A versão deve bater com o projeto e o inventário. Confira o SHA-256 do ZIP em uma fonte independente.
2. Para criar a primeira identidade de teste, execute uma vez `./scripts/windows-dev-cert.ps1 -Create`. O comando reutiliza a identidade válida da conta. Se já houver uma identidade, use apenas `./scripts/windows-dev-cert.ps1` para consultá-la.
3. Substitua os caminhos das ferramentas e o hash do ZIP no exemplo abaixo. O exemplo usa o pacote original 0.4.1. Use um diretório de saída novo em cada geração.

```powershell
$identidade = ./scripts/windows-dev-cert.ps1 | ConvertFrom-Json
$hashZip = '7a4786341f046346a3f3341293f8cab23b7ee67870f6797d2d843982aaebb437'
python scripts/windows-setup.py `
  --iscc 'C:\Ferramentas\Inno Setup 7\ISCC.exe' `
  --signtool 'C:\Ferramentas\Windows SDK\x64\signtool.exe' `
  --dev-certificate $identidade.sha256 `
  --expected-zip-sha256 $hashZip
```

A geração confere a origem das ferramentas, o certificado local, o hash do ZIP e os inventários do pacote. O SignTool usa o identificador do certificado no repositório pessoal. O algoritmo de assinatura dos arquivos é SHA-256. Para cada programa próprio, o processo compara o conteúdo Authenticode antes e depois da operação. Ele atualiza o inventário, cria o ZIP e pede ao Inno Setup que assine o instalador e o desinstalador. O modo de laboratório é separado da geração assinada.

A saída fica em `release\v<VERSÃO>\dev\`. Use `--output` para escolher outra pasta. O processo não substitui arquivos publicados. Não há carimbo de tempo externo nesta edição de teste. Quando a identidade expirar, crie uma nova, publique a nova impressão e gere outros pacotes. Mantenha o histórico da impressão usada em cada versão.

## Teste no Windows

Em uma conta de teste sem instalação Dev registrada, use o comando abaixo depois de revisar a origem do pacote. As dependências do teste de perfis estão no [guia do instalador](README.md#verificar-em-uma-conta-de-teste).

```powershell
python tests/windows-setup.py --dev-certificate $esperada --launch
```

O teste abre os perfis Pessoal, Trabalho e Estudo com dados descartáveis. Ele verifica as sete assinaturas, os arquivos instalados, o reparo e a remoção. Também confirma que o registro anterior do painel e os arquivos alheios ao instalador foram preservados.

Para distribuição pública pela Microsoft Store, será necessário preparar e validar um pacote MSIX e submetê-lo à certificação. A [assinatura da Store](https://learn.microsoft.com/pt-br/windows/apps/package-and-deploy/code-signing-options) se aplica ao pacote MSIX distribuído pela loja. Este fluxo Dev não concede essa confiança ao EXE baixado do GitHub.
