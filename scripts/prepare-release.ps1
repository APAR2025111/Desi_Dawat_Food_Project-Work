# Stages the current application release only. Never commits, pushes or deploys.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    $actual = & git rev-parse --show-toplevel
    if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($actual).TrimEnd('\') -ne [IO.Path]::GetFullPath($root).TrimEnd('\')) { throw 'Incorrect project checkout.' }
    # Only application code, required assets, migrations, tests and documentation.
    # Runtime files, snapshots, dependencies, local secrets and generated files stay excluded.
    $scopes = @('.gitignore','DEPLOYMENT.md','README.md','PROJECT_AUDIT.md',
      'backend/src','backend/assets','backend/storage-cli.js','backend/reminders-cli.js','backend/package.json','backend/package-lock.json','backend/.env.example',
      'frontend/src','frontend/public','frontend/e2e','frontend/scripts','frontend/package.json','frontend/package-lock.json','frontend/.env.example',
      'database/migrations','database/migrate.js','database/backup-local.js','database/hostinger_preflight.sql','shared','scripts')
    $present = @($scopes | Where-Object { Test-Path -LiteralPath $_ })
    $new = @(& git ls-files --others --exclude-standard -- @present)
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect release files.' }
    foreach ($file in $new) {
      if ($file -match '(^|/)(node_modules|dist|tmp|runtime-data|storage-backups|uploads|private-documents|backups)(/|$)' -or ((Split-Path -Leaf $file) -like '.env*' -and (Split-Path -Leaf $file) -ne '.env.example')) { throw "Unexpected release file: $file" }
    }
    & git add -A -- @present
    if ($LASTEXITCODE -ne 0) { throw 'Git staging failed. Nothing was committed or pushed.' }
    $pending = @(& git diff --name-only -- @present)
    if ($LASTEXITCODE -ne 0 -or $pending.Count -gt 0) { throw 'Some application changes remain unstaged. Review before committing.' }
    $newRemaining = @(& git ls-files --others --exclude-standard -- @present)
    if ($LASTEXITCODE -ne 0 -or $newRemaining.Count -gt 0) { throw 'Some required release files remain untracked.' }
    Write-Host 'Application release files staged consistently. No commit, push or deployment performed.'
    Write-Host 'Other personal/export-file changes outside these scopes remain untouched.'
    & git --no-pager diff --cached --stat
} finally { Pop-Location }
