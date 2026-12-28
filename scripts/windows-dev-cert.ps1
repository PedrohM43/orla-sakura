#requires -Version 7.2
# Only an end-entity development identity. Never add a trust anchor or export a private key.
[CmdletBinding()]
param(
    [switch] $Create,
    [ValidatePattern('^[0-9A-Fa-f]{64}$')]
    [string] $Fingerprint,
    [string] $SignTool,
    [string] $Compiler
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$subject = 'CN=Orla Sakura - Desenvolvimento'
$store = 'Cert:\CurrentUser\My'
$now = Get-Date

function Get-OrlaCertHash([Security.Cryptography.X509Certificates.X509Certificate2] $Certificate) {
    $Certificate.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256)
}

if ($SignTool -or $Compiler) {
    foreach ($item in @(
        @{ Path=$SignTool; Publisher='Microsoft Corporation' },
        @{ Path=$Compiler; Publisher='Pyrsys B.V.' }
    )) {
        $signature = Get-AuthenticodeSignature -LiteralPath $item.Path
        if ($signature.Status -ne 'Valid' -or
            $signature.SignerCertificate.GetNameInfo('SimpleName', $false) -ne $item.Publisher) {
            throw "O assinante da ferramenta não corresponde ao fornecedor esperado: $($item.Path)"
        }
    }
}

if ($Create -and $Fingerprint) { throw 'Use -Create ou -Fingerprint, nunca ambos.' }

$matchesFound = @(Get-ChildItem -Path $store -CodeSigningCert | Where-Object {
    $_.Subject -ceq $subject -and $_.NotAfter -gt $now -and
    ((-not $Fingerprint) -or (Get-OrlaCertHash $_) -eq $Fingerprint)
})
if ($matchesFound.Count -eq 0 -and $Create) {
    $options = @{
        Type = 'CodeSigningCert'
        Subject = $subject
        FriendlyName = 'Orla Sakura - Desenvolvimento local'
        CertStoreLocation = $store
        KeyAlgorithm = 'RSA'
        KeyLength = 3072
        KeyUsage = 'DigitalSignature'
        HashAlgorithm = 'SHA256'
        KeyExportPolicy = 'NonExportable'
        Provider = 'Microsoft Software Key Storage Provider'
        NotAfter = $now.AddYears(1)
        NotBefore = $now.AddMinutes(-5)
        TextExtension = @('2.5.29.19={critical}{text}ca=0')
    }
    $matchesFound = @(New-SelfSignedCertificate @options)
}
if ($matchesFound.Count -ne 1) {
    throw 'Selecione um único certificado local válido com -Fingerprint ou gere o primeiro com -Create.'
}
$cert = $matchesFound[0]
$usage = $cert.Extensions['2.5.29.15']
$extended = $cert.Extensions['2.5.29.37']
$basic = $cert.Extensions['2.5.29.19']
if (-not $cert.HasPrivateKey -or $cert.NotBefore -gt $now -or $cert.NotAfter -le $now -or
    $cert.Subject -cne $subject -or $cert.Issuer -cne $subject -or
    $null -eq $basic -or $basic.CertificateAuthority -or
    $null -eq $usage -or $usage.KeyUsages -ne 'DigitalSignature' -or
    $null -eq $extended -or $extended.EnhancedKeyUsages.Count -ne 1 -or
    $extended.EnhancedKeyUsages[0].Value -ne '1.3.6.1.5.5.7.3.3') {
    throw 'É necessário um certificado de desenvolvimento válido e exclusivo para assinar código.'
}

$key = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
try {
    if ($key -isnot [Security.Cryptography.RSACng] -or $key.KeySize -lt 3072 -or
        [int]$key.Key.ExportPolicy -ne 0 -or $key.Key.IsMachineKey) {
        throw 'A chave deve ser local do usuário e não exportável.'
    }
} finally {
    if ($null -ne $key) { $key.Dispose() }
}
foreach ($location in @('CurrentUser', 'LocalMachine')) {
    foreach ($list in @('Root', 'TrustedPublisher', 'TrustedPeople')) {
        if (Test-Path -LiteralPath "Cert:\$location\$list\$($cert.Thumbprint)") {
            throw 'Este certificado de teste não deve ter confiança instalada no Windows.'
        }
    }
}
[ordered]@{
    subject = $cert.Subject
    thumbprint = $cert.Thumbprint
    sha256 = Get-OrlaCertHash $cert
    expires = $cert.NotAfter.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
} | ConvertTo-Json -Compress
