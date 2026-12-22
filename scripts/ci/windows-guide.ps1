# Verifica su Windows i comandi di docs/OPERAZIONI_PIETRO.md che non richiedono account veri.
# Gira nei controlli automatici con Windows PowerShell 5.1 e con PowerShell 7, da una cartella con spazi nel nome.
# Non usa segreti, non parla con Cloudflare, non pubblica nulla.
# Solo caratteri ASCII in questo file: PowerShell 5.1 legge i file senza BOM con la codepage di sistema.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:WRANGLER_SEND_METRICS = 'false'

$script:Failures = @()

function Invoke-Step {
  param([string]$Title, [scriptblock]$Body, [int]$Expect = 0)
  Write-Host "::group::$Title"
  $global:LASTEXITCODE = 0
  $ErrorActionPreference = 'Continue'
  $lines = & $Body 2>&1 | ForEach-Object { "$_" }
  $ErrorActionPreference = 'Stop'
  $text = ($lines -join "`n")
  Write-Host $text
  Write-Host "::endgroup::"
  if ($LASTEXITCODE -ne $Expect) {
    $script:Failures += "$Title -> codice di uscita $LASTEXITCODE (atteso $Expect)"
    Write-Host "::error::$Title -> codice di uscita $LASTEXITCODE (atteso $Expect)"
  }
  return $text
}

function Assert-Match {
  param([string]$Title, [string]$Text, [string]$Pattern)
  if ($Text -notmatch $Pattern) {
    $script:Failures += "$Title -> manca: $Pattern"
    Write-Host "::error::$Title -> nel risultato manca: $Pattern"
  }
}

function Assert-File {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    $script:Failures += "File atteso non trovato: $Path"
    Write-Host "::error::File atteso non trovato: $Path"
  }
}

Write-Host "PowerShell $($PSVersionTable.PSVersion) - cartella: $(Get-Location)"
if ("$(Get-Location)" -notmatch ' ') { throw 'Questa verifica va eseguita da una cartella con spazi nel nome.' }

# --- A2: programmi ---
$null = Invoke-Step 'A2 node --version' { node --version }
$null = Invoke-Step 'A2 git --version' { git --version }
$null = Invoke-Step 'npm --version' { npm --version }

# --- A3: dipendenze e controllo dell''installazione ---
$null = Invoke-Step 'A3 npm install' { npm install --no-audit --no-fund }
$cross = [char]0x2716
$check = Invoke-Step 'A3 npm run setup:check (atteso: solo Cloudflare da sistemare)' { npm run setup:check } 1
Assert-Match 'setup:check: Node riconosciuto' $check 'Node\.js \d+\.\d+'
$bad = @($check -split "`n" | Where-Object { $_ -match "^\s+$cross " })
if ($bad.Count -ne 1 -or $bad[0] -notmatch 'Accesso a Cloudflare') {
  $script:Failures += "setup:check: attesa una sola riga con errore (Accesso a Cloudflare), trovate: $($bad -join ' | ')"
}

# --- Fine riga: i file generati devono coincidere con quelli del repository anche con Git per Windows ---
$null = Invoke-Step 'Catalogo: i file generati coincidono con quelli scaricati' { npm run catalog:check }

# --- Il separatore "--" deve portare le opzioni allo script (altrimenti un comando girerebbe sull''ambiente sbagliato) ---
$gift = Invoke-Step 'Opzioni dopo -- : gift:status -- --preview' { npm run gift:status -- --preview } 1
Assert-Match 'gift:status ha ricevuto --preview' $gift 'PROVA \(pastata-prova\)'
$boot = Invoke-Step 'Opzioni dopo -- : owner:bootstrap -- --production --email' { npm run owner:bootstrap -- --production --email prova@example.test } 1
Assert-Match 'owner:bootstrap ha ricevuto --production' $boot 'PRODUZIONE \(pastata\)'

# --- Prova sul PC, senza Cloudflare ---
$null = Invoke-Step 'npm run setup:local' { npm run setup:local }
Assert-File '.dev.vars'
$null = Invoke-Step 'npm run db:migrate:local' { npm run db:migrate:local }
$own = Invoke-Step 'owner:bootstrap -- --local --email' { npm run owner:bootstrap -- --local --email prova@example.test }
Assert-Match 'owner:bootstrap locale' $own 'locale'
$st = Invoke-Step 'gift:status (locale)' { npm run gift:status }
Assert-Match 'gift:status locale' $st 'Proprietari del ricettario'

# --- C3: backup, verifica, prova di ripristino ---
$null = Invoke-Step 'C3 backup:export -- <cartella>' { npm run backup:export -- 'private\backup di prova' }
Assert-File 'private\backup di prova\manifest.json'
$null = Invoke-Step 'C3 backup:verify -- <cartella>' { npm run backup:verify -- 'private\backup di prova' }
$null = Invoke-Step 'backup:restore -- <cartella> --dry-run (database nuovo e vuoto)' {
  npm run db:migrate:local -- --persist-to '.wrangler\ripristino di prova'
  if ($LASTEXITCODE -eq 0) { npm run backup:restore -- 'private\backup di prova' --local --persist-to '.wrangler\ripristino di prova' --dry-run }
}
$refuse = Invoke-Step 'backup:export rifiuta una cartella dentro il repository pubblico' { npm run backup:export -- 'docs\backup' } 1
Assert-Match 'backup fuori da private' $refuse 'repository pubblico'

# --- Spazio delle foto: controllo e prova della pulizia dell'ambiente di prova (qui sui dati locali) ---
$aud = Invoke-Step 'storage:audit (locale)' { npm run storage:audit }
Assert-Match 'storage:audit' $aud 'Foto attive'
$null = Invoke-Step 'storage:clean-preview -- --local --dry-run' { npm run storage:clean-preview -- --local --dry-run }
$noprod = Invoke-Step 'storage:clean-preview rifiuta l''ambiente vero' { npm run storage:clean-preview -- --production } 1
Assert-Match 'clean-preview solo prova' $noprod 'solo per l.ambiente di PROVA'

# --- Build e prova di deploy (non pubblica nulla) ---
$null = Invoke-Step 'npm run deploy:check (build + due prove di deploy)' { npm run deploy:check }
Assert-File 'dist\index.html'

# --- QR: creato sui dati locali, in private\, e ricontrollato senza usarlo. Qui serve un proprietario che sia gia' entrato ---
$early = Invoke-Step 'gift:qr senza proprietario: si ferma e spiega' { npm run gift:qr -- --local --url http://localhost:8788 } 1
Assert-Match 'gift:qr senza proprietario' $early 'Nessuno gestisce ancora il ricettario'
$null = Invoke-Step 'Proprietario di prova' { npx wrangler d1 execute DB --local --file scripts\ci\test-owner.sql }
$qr = Invoke-Step 'gift:qr -- --local' { npm run gift:qr -- --local --url http://localhost:8788 }
Assert-File 'private\pastata-qr-locale.png'
Assert-File 'private\pastata-qr-locale.svg'
if ($qr -match 'TEST[2-9A-Z]{8}') { $script:Failures += 'gift:qr mostra il codice a video' }
$chk = Invoke-Step 'gift:check -- --local' { npm run gift:check -- --local --url http://localhost:8788 }
Assert-Match 'gift:check' $chk 'attivo e non'
$prodqr = Invoke-Step 'gift:qr -- --production senza Cloudflare: si ferma' { npm run gift:qr -- --production } 1
Assert-Match 'gift:qr ha ricevuto --production' $prodqr 'PRODUZIONE \(pastata\)|PRODUZIONE'
$ign = Invoke-Step 'Il QR e'' ignorato da git' { git status --porcelain --untracked-files=all }
if ($ign -match 'pastata-qr') { $script:Failures += 'il QR risulta fra i file da pubblicare' }

if ($script:Failures.Count -gt 0) {
  Write-Host ''
  Write-Host 'VERIFICA WINDOWS NON SUPERATA:'
  $script:Failures | ForEach-Object { Write-Host " - $_" }
  exit 1
}
Write-Host ''
Write-Host 'Verifica Windows superata.'
exit 0
