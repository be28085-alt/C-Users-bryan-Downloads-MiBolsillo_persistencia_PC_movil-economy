# Configuración local: la contraseña y la clave HMAC se cifran con Windows DPAPI.
# No imprimir secretos, usar transcripciones ni ejecutar este archivo en un servidor compartido.
param([ValidateSet('Configure', 'Verify', 'Test')][string]$Mode = 'Configure')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$secretFile = Join-Path $projectRoot '.email-secrets.xml'
if ($Mode -eq 'Configure') {
    if (Test-Path -LiteralPath $secretFile) {
        Write-Host 'Ya existe una configuración local. Usa -Mode Verify o -Mode Test.'
        exit 0
    }
    $smtpPassword = Read-Host 'Pega la contraseña de aplicación de Gmail (entrada oculta)' -AsSecureString
    if ($smtpPassword.Length -eq 0) { throw 'La clave no puede estar vacía.' }
    $randomData = New-Object byte[] 48
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($randomData) } finally { $generator.Dispose() }
    $codeSecret = ConvertTo-SecureString ([Convert]::ToBase64String($randomData)) -AsPlainText -Force
    $settings = [pscustomobject]@{ Password = $smtpPassword; CodeSecret = $codeSecret }
    # El contenido exportado ya está cifrado; la ACL limita además su acceso local.
    $settings | Export-Clixml -LiteralPath $secretFile -Encoding UTF8
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $acl = New-Object Security.AccessControl.FileSecurity
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $secretFile -AclObject $acl
    Write-Host 'Credenciales cifradas guardadas para este usuario de Windows. No se activó la base real.'
    exit 0
}
if (-not (Test-Path -LiteralPath $secretFile)) { throw 'Primero ejecuta -Mode Configure.' }
$settings = Import-Clixml -LiteralPath $secretFile
$names = @('MIBOLSILLO_SMTP_USER', 'MIBOLSILLO_SMTP_PASSWORD', 'MIBOLSILLO_SMTP_HOST', 'MIBOLSILLO_SMTP_PORT', 'MIBOLSILLO_EMAIL_CODE_SECRET')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
    $env:MIBOLSILLO_SMTP_USER = 'mibolsillonotificaciones@gmail.com'
    $env:MIBOLSILLO_SMTP_HOST = 'smtp.gmail.com'
    $env:MIBOLSILLO_SMTP_PORT = '465'
    $env:MIBOLSILLO_SMTP_PASSWORD = ([Net.NetworkCredential]::new('', $settings.Password)).Password.Replace(' ', '')
    $env:MIBOLSILLO_EMAIL_CODE_SECRET = ([Net.NetworkCredential]::new('', $settings.CodeSecret)).Password
    $action = if ($Mode -eq 'Test') { 'test' } else { 'verify' }
    & node (Join-Path $PSScriptRoot 'local-email.cjs') $action
    if ($LASTEXITCODE -ne 0) { throw 'La comprobación no terminó correctamente. No compartas la clave; revisa Gmail y la conexión.' }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
