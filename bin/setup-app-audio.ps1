# Optional local application audio recognition. Reuse this plugin's isolated Python runtime.
param([string]$Python = 'python', [string]$Archive)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$baseDir = if ($env:DSH_HOME) { [IO.Path]::GetFullPath($env:DSH_HOME) } else { Join-Path $HOME '.dsh' }
$root = Join-Path $baseDir 'dsh-captions'
$engine = Join-Path $root 'speaker-v1\Scripts\python.exe'
$interpreter = Get-Item -LiteralPath $engine -ErrorAction SilentlyContinue
$marker = Get-Item -LiteralPath (Join-Path $root 'speaker-v1\ready') -ErrorAction SilentlyContinue
if (!($interpreter -is [IO.FileInfo] -and $interpreter.Length -gt 0 -and $marker -is [IO.FileInfo] -and $marker.Length -gt 0)) {
    & (Join-Path $PSScriptRoot 'setup-speakers.ps1') -Python $Python
}
$dest = Join-Path $root 'speech-v1'
if (Test-Path -LiteralPath $dest) {
    $missing = @('ready', 'model.int8.onnx', 'tokens.txt') | Where-Object {
        $file = Get-Item -LiteralPath (Join-Path $dest $_) -ErrorAction SilentlyContinue
        !($file -is [IO.FileInfo] -and $file.Length -gt 0)
    }
    if ($missing) { throw "Incomplete installation at $dest. Missing or empty: $($missing -join ', ')" }
    Write-Output 'Application audio runtime already installed.'
    return
}
$name = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17'
$stageName = '.speech-install-' + [guid]::NewGuid().ToString('N')
$stage = Join-Path $root $stageName
[IO.Directory]::CreateDirectory($stage) | Out-Null
try {
    if (!$Archive) {
        $Archive = Join-Path $stage 'speech.tar.bz2'
        Write-Output 'Downloading local SenseVoice model (163 MB)'
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 1800 -OutFile $Archive -Uri "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name.tar.bz2"
    }
    if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne '7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e') {
        throw 'Unexpected model archive hash'
    }
    & tar.exe -xjf $Archive -C $stage "$name/model.int8.onnx" "$name/tokens.txt" "$name/LICENSE" "$name/README.md"
    if ($LASTEXITCODE) { throw 'Could not unpack model' }
    $model = Join-Path $stage $name
    & $engine -I -B -c "import sys,sherpa_onnx; sherpa_onnx.OfflineRecognizer.from_sense_voice(model=sys.argv[1],tokens=sys.argv[2],num_threads=2,language='auto',use_itn=True)" (Join-Path $model 'model.int8.onnx') (Join-Path $model 'tokens.txt')
    if ($LASTEXITCODE) { throw 'Speech model initialization failed' }
    [IO.File]::WriteAllText((Join-Path $model 'ready'),'1')
    [IO.Directory]::Move($model,$dest)
    Write-Output 'Application audio recognition ready.'
} finally {
    $path = (Resolve-Path -LiteralPath $stage).ProviderPath
    if ($path -eq (Join-Path (Resolve-Path -LiteralPath $root).ProviderPath $stageName) -and $stageName -match '^\.speech-install-[0-9a-f]{32}$' -and
        !((Get-Item -LiteralPath $stage).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
        !(Get-ChildItem -LiteralPath $stage -Force -Recurse | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint })) {
        Remove-Item -LiteralPath $path -Recurse
    }
}
