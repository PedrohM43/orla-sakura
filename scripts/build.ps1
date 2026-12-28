[CmdletBinding()]
param([string]$ChromiumSource, [string]$Runtime, [switch]$Fetch, [int]$Jobs=4)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Invoke-OrlaCommand {
    param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falha ao executar $Program" }
}
Invoke-OrlaCommand npm.cmd @('ci','--no-fund')
Invoke-OrlaCommand npm.cmd @('run','check')
Invoke-OrlaCommand npm.cmd @('test')
Invoke-OrlaCommand cargo @('test','--release','--locked')
if ($ChromiumSource) {
    $env:DEPOT_TOOLS_WIN_TOOLCHAIN='0'
    $opts=@('scripts/chromium.py','--src',$ChromiumSource,'-j',"$Jobs")
    if ($Fetch) {$opts+='--fetch'}
    Invoke-OrlaCommand python $opts
} else {
    Invoke-OrlaCommand npm.cmd @('run','build')
    $options=@('scripts/package.mjs')
    if ($Runtime) { $options+=@('--runtime',$Runtime) }
    Invoke-OrlaCommand node $options
}
