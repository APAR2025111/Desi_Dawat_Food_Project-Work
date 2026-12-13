# Run from your own PowerShell terminal. No files are deleted, committed or pushed.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $projectRoot
try {
    $actualRoot = & git rev-parse --show-toplevel
    if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($actualRoot).TrimEnd('\') -ne [IO.Path]::GetFullPath($projectRoot).TrimEnd('\')) { throw 'Run this script from the intended project checkout.' }
    $uploads = @(& git ls-files -- backend/uploads)
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect tracked uploads.' }
    $before = @{}
    foreach ($file in $uploads) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing local upload: $file" }
        $before[$file] = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
        $preserved = Join-Path 'runtime-data/uploads' (Split-Path -Leaf $file)
        if (-not (Test-Path -LiteralPath $preserved -PathType Leaf)) { throw "Missing runtime copy: $preserved" }
        if ((Get-FileHash -LiteralPath $preserved -Algorithm SHA256).Hash -ne $before[$file]) { throw "Runtime copy differs: $file" }
    }
    if ($uploads.Count -gt 0) {
        & git rm --cached -r -- backend/uploads
        if ($LASTEXITCODE -ne 0) { throw 'Git could not untrack uploads. No commit or push was attempted.' }
    }
    $requiredFiles = @(
    'backend/assets/receipts/LOGO.jpeg'
    'backend/assets/receipts/Mobile_Pay_QR.jpeg'
    'backend/src/hostinger.js'
    'backend/src/inventoryBatches.js'
    'backend/src/inventoryBatches.test.js'
    'backend/src/orderDashboard.js'
    'backend/src/orderDashboard.test.js'
    'backend/src/screenImages.js'
    'backend/src/screenImages.test.js'
    'backend/src/storage.js'
    'backend/src/storage.test.js'
    'backend/src/storageBackup.js'
    'backend/storage-cli.js'
    'database/migrations/027_add_inventory_store_name.sql'
    'database/migrations/028_defer_surprise_rewards_until_completion.sql'
    'database/migrations/029_track_stripe_offer_reservations.sql'
    'database/migrations/030_inventory_expiry_batches.sql'
    'database/migrations/031_order_reporting_indexes.sql'
    'frontend/e2e/admin-buttons.spec.js'
    'frontend/e2e/dialog-keyboard.spec.js'
    'frontend/e2e/language.spec.js'
    'frontend/public/.htaccess'
    'frontend/public/images/qr-codes/google-reviews.png'
    'frontend/public/images/qr-codes/online-order-form.png'
    'frontend/public/images/qr-codes/payment.jpeg'
    'frontend/public/images/qr-codes/whatsapp-group.jpeg'
    'frontend/public/images/whatsapp-community-group-qr.png'
    'frontend/src/Language.jsx'
    'frontend/src/components/MenuScreenImage.jsx'
    'frontend/src/components/ModalDialog.jsx'
    'frontend/src/components/PageMetadata.jsx'
    'frontend/src/utils/bilingualMenuText.test.js'
    'frontend/src/utils/pageMetadata.js'
    'frontend/src/utils/screenImage.js'
    'frontend/src/utils/screenImage.test.js'
    'frontend/src/utils/selfCheckPlan.js'
    'frontend/src/utils/selfCheckPlan.test.js'
    'frontend/src/utils/uiMessages.js'
    'frontend/src/utils/uiTranslation.js'
    '.gitignore'
    'scripts/finalize-git-tracking.ps1'
    )
    foreach ($file in $requiredFiles) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Required file missing: $file" }
        & git add -- $file
        if ($LASTEXITCODE -ne 0) { throw "Could not stage $file" }
    }
    foreach ($file in $uploads) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $before[$file]) { throw "Local upload verification failed: $file" }
    }
    $remaining = @(& git ls-files -- backend/uploads)
    if ($LASTEXITCODE -ne 0 -or $remaining.Count -gt 0) { throw 'Some uploads remain tracked.' }
    Write-Host 'Completed: uploads untracked, local files preserved, required new files staged.'
    Write-Host 'No commit, push or deployment was performed. Existing modified files still need review before a release commit.'
    & git diff --cached --stat
} finally { Pop-Location }
