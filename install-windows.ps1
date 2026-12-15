# AI Limits for OpenCode Desktop: Windows 10/11 client installer.
# Installs the GUI plugin only. Server Only: no AI providers, AI CLI or keys are touched here.
# ASCII only on purpose: the script is piped through ssh into Windows PowerShell 5.1.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $url = 'https://github.com/iBoundless/AI-Limits-Monitor/releases/download/v0.3.0/AI-Limits-Desktop.zip'
    $sha = 'b71811657d5f1c66d0f35e086e609c21686044f926d10cccf18c7fe9e93145f9'

    if ($env:OS -ne 'Windows_NT') { throw 'Run this on the Windows PC, not on the server.' }

    # Parses JSON/JSONC and locates the top-level "plugins" array, so the file can be
    # edited in place with comments and formatting kept.
    function Read-Config([string]$text) {
        $pattern = '"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/|[{}\[\]:,]|[^\s{}\[\]:,"/]+|\S'
        $tok = @([regex]::Matches($text, $pattern) | Where-Object { $_.Value -notmatch '^/[/*]' })
        $clean = New-Object Text.StringBuilder
        for ($i = 0; $i -lt $tok.Count; $i++) {
            $trailing = $tok[$i].Value -eq ',' -and $i + 1 -lt $tok.Count -and '}', ']' -contains $tok[$i + 1].Value
            if (-not $trailing) { [void]$clean.Append($tok[$i].Value).Append(' ') }
        }
        if ($tok.Count -lt 2 -or $tok[0].Value -ne '{') { throw 'OpenCode config is not a JSON object. Nothing was changed.' }
        try { $null = $clean.ToString() | ConvertFrom-Json }
        catch { throw "OpenCode config is not valid JSON. Nothing was changed. $($_.Exception.Message)" }

        $r = @{ Root = $tok[0].Index + 1; RootEmpty = $tok[1].Value -eq '}'; Array = -1; ArrayEmpty = $true; Items = @() }
        $depth = 0
        for ($i = 0; $i -lt $tok.Count; $i++) {
            $v = $tok[$i].Value
            if ($depth -eq 1 -and $v -ceq '"plugins"' -and $tok[$i + 1].Value -eq ':') {
                if ($tok[$i + 2].Value -ne '[') { throw '"plugins" in the OpenCode config is not an array. Nothing was changed.' }
                $r.Array = $tok[$i + 2].Index + 1
                $r.ArrayEmpty = $tok[$i + 3].Value -eq ']'
                $level = 1
                for ($j = $i + 3; $level -gt 0; $j++) {
                    $t = $tok[$j]
                    if ('[', '{' -contains $t.Value) { $level++ }
                    elseif (']', '}' -contains $t.Value) { $level-- }
                    elseif ($level -eq 1 -and $t.Value[0] -eq '"') {
                        $value = ('{"v":' + $t.Value + '}' | ConvertFrom-Json).v
                        $r.Items += @{ Index = $t.Index; Length = $t.Length; Value = $value }
                    }
                }
                break
            }
            if ('[', '{' -contains $v) { $depth++ } elseif (']', '}' -contains $v) { $depth-- }
        }
        $r
    }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $target = Join-Path $env:USERPROFILE 'ai-limits'
    $entry = $target.Replace('\', '/')
    $base = if ($env:XDG_CONFIG_HOME) { $env:XDG_CONFIG_HOME } else { Join-Path $env:USERPROFILE '.config' }
    $dir = Join-Path $base 'opencode'

    # 1. Pick and validate the config before changing anything.
    $found = @('opencode.jsonc', 'opencode.json' | ForEach-Object { Join-Path $dir $_ } | Where-Object { Test-Path -LiteralPath $_ })
    $config = Join-Path $dir 'opencode.json'
    if ($found.Count) {
        $config = $found[-1]
        foreach ($f in $found) {
            if ((Read-Config ([IO.File]::ReadAllText($f))).Array -ge 0) { $config = $f; break }
        }
    }
    $exists = Test-Path -LiteralPath $config
    $text = if ($exists) { [IO.File]::ReadAllText($config) } else { '{}' }
    if (-not $text.Trim()) { $text = '{}' }
    $cfg = Read-Config $text

    $norm = { param($p) ([string]$p).Replace('\', '/').TrimEnd('/') }
    $mine = @($cfg.Items | Where-Object { (& $norm $_.Value) -eq $entry })
    $old = @($cfg.Items | Where-Object { $n = & $norm $_.Value; $n -ne $entry -and $n -match '(^|/)(ai-limits|opencode-ai-limits-local)[^/]*$' })
    $quoted = '"' + $entry + '"'
    if ($mine.Count) { $new = $text }
    elseif ($old.Count) { $new = $text.Remove($old[0].Index, $old[0].Length).Insert($old[0].Index, $quoted) }
    elseif ($cfg.Array -ge 0) { $new = $text.Insert($cfg.Array, $quoted + $(if ($cfg.ArrayEmpty) { '' } else { ', ' })) }
    else { $new = $text.Insert($cfg.Root, "`n  `"plugins`": [$quoted]" + $(if ($cfg.RootEmpty) { "`n" } else { ',' })) }
    if (@((Read-Config $new).Items | Where-Object { $_.Value -and (& $norm $_.Value) -eq $entry }).Count -lt 1) { throw 'Config edit check failed. Nothing was changed.' }

    if (Test-Path -LiteralPath $target) {
        $pkg = Join-Path $target 'package.json'
        $name = if (Test-Path -LiteralPath $pkg) { ([IO.File]::ReadAllText($pkg) | ConvertFrom-Json).name }
        if ('ai-limits-desktop', 'opencode-ai-limits-local' -notcontains $name) { throw "$target exists and is not this plugin. Nothing was changed." }
    }

    # 2. Download, verify and unpack in a temporary folder.
    $tmp = Join-Path ([IO.Path]::GetTempPath()) "ai-limits-$([guid]::NewGuid())"
    $null = New-Item -ItemType Directory -Path $tmp
    try {
        $zip = Join-Path $tmp 'plugin.zip'
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        Write-Host 'Downloading the plugin from GitHub...'
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $sha) { throw 'SHA-256 mismatch. Nothing was changed.' }
        Expand-Archive -LiteralPath $zip -DestinationPath $tmp
        $src = Join-Path $tmp 'ai-limits'
        if (-not (Test-Path -LiteralPath (Join-Path $src 'dist/gui-experimental.cjs'))) { throw 'Unexpected archive content. Nothing was changed.' }

        # 3. Install the files; a previous copy is kept next to them.
        if (Test-Path -LiteralPath $target) {
            Move-Item -LiteralPath $target -Destination "$target.bak-$stamp"
            Write-Host "Previous plugin: $target.bak-$stamp"
        }
        Copy-Item -LiteralPath $src -Destination $target -Recurse
    } finally {
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }

    # 4. Register the plugin.
    if ($new -cne $text) {
        $null = New-Item -ItemType Directory -Force -Path $dir
        if ($exists) {
            Copy-Item -LiteralPath $config -Destination "$config.bak-$stamp"
            Write-Host "Config backup:   $config.bak-$stamp"
        }
        [IO.File]::WriteAllText($config, $new, (New-Object Text.UTF8Encoding $false))
    }
    if ($old.Count -and -not $mine.Count) { Write-Host "Replaced entry:  $($old[0].Value)" }
    $left = @($old | Select-Object -Skip $(if ($mine.Count) { 0 } else { 1 }))
    foreach ($o in $left) { Write-Warning "Another AI Limits entry is still in the config, remove it: $($o.Value)" }

    Write-Host "Plugin:          $target"
    Write-Host "Config:          $config"
    Write-Host 'Done. Restart OpenCode Desktop, open a session on the SSH server and type /limits' -ForegroundColor Green
}
