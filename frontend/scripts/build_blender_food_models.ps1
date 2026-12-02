$ErrorActionPreference = "Stop"

$blenderCommand = Get-Command blender -ErrorAction SilentlyContinue
$blenderPath = if ($env:BLENDER_BIN -and (Test-Path -LiteralPath $env:BLENDER_BIN)) {
    $env:BLENDER_BIN
} elseif ($blenderCommand) {
    $blenderCommand.Source
} else {
    Get-ChildItem "C:\Program Files\Blender Foundation" -Directory -Filter "Blender *" -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending |
        ForEach-Object { Join-Path $_.FullName "blender.exe" } |
        Where-Object { Test-Path -LiteralPath $_ } |
        Select-Object -First 1
}

if (-not $blenderPath) {
    throw "Blender was not found. Install Blender or set BLENDER_BIN to blender.exe."
}

$frontendRoot = Split-Path -Parent $PSScriptRoot
$imageDirectory = Join-Path $frontendRoot "public\images"
$modelDirectory = Join-Path $frontendRoot "public\models\dishes"
$builderScript = Join-Path $PSScriptRoot "build_blender_food_models.py"

& $blenderPath --background --factory-startup --python $builderScript -- $imageDirectory $modelDirectory
if ($LASTEXITCODE -ne 0) {
    throw "Blender model generation failed with exit code $LASTEXITCODE."
}
