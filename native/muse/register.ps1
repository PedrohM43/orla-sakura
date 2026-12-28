$ErrorActionPreference = 'Stop'
$manifest = $env:ORLA_MUSE_MANIFEST
$mode = $env:ORLA_MUSE_MODE
if (($mode -notin @('add','remove')) -or [string]::IsNullOrWhiteSpace($manifest)) { exit 1 }
$root = [Microsoft.Win32.Registry]::CurrentUser
$name = 'SOFTWARE\Chromium\NativeMessagingHosts\org.orla.muse'
$key = $root.OpenSubKey($name, $true)
if ($null -eq $key) {
    if ($mode -eq 'remove') { exit 0 }
    $key = $root.CreateSubKey($name)
}
$empty = $false
try {
    $before = $key.GetValue('', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    if ($null -ne $before -and $before -ne $manifest) { throw 'Conflicting registration.' }
    if ($mode -eq 'add') {
        $key.SetValue('', $manifest, [Microsoft.Win32.RegistryValueKind]::String)
    } elseif ($before -eq $manifest) {
        $key.DeleteValue('', $false)
        $empty = ($key.ValueCount -eq 0 -and $key.SubKeyCount -eq 0)
    }
} finally {
    $key.Dispose()
}
if ($empty) { $root.DeleteSubKey($name, $false) }
exit 0
