# AI Limits for OpenCode Desktop: Windows 10/11 client installer.
# Installs the GUI plugin only. Server Only: no AI providers, AI CLI or keys are touched here.
# ASCII only on purpose: Windows PowerShell 5.1 may misread other characters.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $url = 'https://github.com/iBoundless/AI-Limits-Monitor/releases/download/v0.5.1/AI-Limits-Desktop.zip'
    $sha = '288886c685259a869e2968a5f3d34f3fe6ec0fb98dd787d89260c907c12a8625'

    if ($env:OS -ne 'Windows_NT') { throw 'Run this on the Windows PC, not on the server.' }
    $plugins = Join-Path $env:APPDATA 'rune-opencode\plugins'
    $target = Join-Path $plugins 'ai-limits'
    $manifest = Join-Path $target 'plugin.toml'
    if ((Test-Path -LiteralPath $target) -and -not ((Test-Path -LiteralPath $manifest) -and
        ([IO.File]::ReadAllText($manifest) -match '(?m)^id = "ai-limits"'))) {
        throw "$target exists and is not this plugin. Nothing was changed."
    }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) "ai-limits-$([guid]::NewGuid())"
    $null = New-Item -ItemType Directory -Path $tmp
    try {
        $zip = Join-Path $tmp 'plugin.zip'
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        Write-Host 'Downloading the plugin from GitHub...'
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $sha) { throw 'SHA-256 mismatch. Nothing was changed.' }
        Expand-Archive -LiteralPath $zip -DestinationPath $tmp
        $null = New-Item -ItemType Directory -Force -Path $plugins
        if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
        Copy-Item -LiteralPath (Join-Path $tmp 'ai-limits') -Destination $target -Recurse
    } finally {
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Plugin: $target"
    Write-Host 'Done. Restart OpenCode Desktop, enable the plugin in Settings > Extensions > Plugins and allow server-rpc.' -ForegroundColor Green
}
