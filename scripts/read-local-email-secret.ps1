# Entrega secretos DPAPI solo a la tubería privada del proceso padre; nunca a un registro.
param([Parameter(Mandatory = $true)][string]$SecretFile)
$ErrorActionPreference = 'Stop'
try {
    $settings = Import-Clixml -LiteralPath $SecretFile
    if ($settings.Password -isnot [Security.SecureString] -or $settings.CodeSecret -isnot [Security.SecureString]) {
        throw 'Formato no admitido'
    }
    $payload = @{
        password = ([Net.NetworkCredential]::new('', $settings.Password)).Password.Replace(' ', '')
        codeSecret = ([Net.NetworkCredential]::new('', $settings.CodeSecret)).Password
    }
    [Console]::Out.Write(($payload | ConvertTo-Json -Compress))
} catch {
    [Console]::Error.WriteLine('LOCAL_EMAIL_SECRET_UNAVAILABLE')
    exit 1
}
