# Install only the optional, local Windows x64 speaker worker. No global packages.
param([string]$Python = "python")
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$baseDir = if ($env:DSH_HOME) { [IO.Path]::GetFullPath($env:DSH_HOME) } else { Join-Path $HOME '.dsh' }
$root = Join-Path $baseDir 'dsh-captions'
$dest = Join-Path $root 'speaker-v1'
if (Test-Path -LiteralPath $dest) {
    $missing = @('ready', 'Scripts\python.exe', 'speaker.onnx') | Where-Object {
        $file = Get-Item -LiteralPath (Join-Path $dest $_) -ErrorAction SilentlyContinue
        !($file -is [IO.FileInfo] -and $file.Length -gt 0)
    }
    if ($missing) { throw "Incomplete installation at $dest. Missing or empty: $($missing -join ', ')" }
    Write-Output 'Speaker runtime already installed.'
    return
}
& $Python -I -c "import sys,struct; sys.exit(0 if sys.version_info[:2]==(3,12) and struct.calcsize('P')==8 else 1)"
if ($LASTEXITCODE -ne 0) { throw 'Select a 64-bit Python 3.12 interpreter with -Python.' }
$packages = @(
    @('sherpa-onnx/2.0.4','ede4c032ce527c953138c226e91228ed987c790987b7ac8c11b37da37ef66779'),
    @('sherpa-onnx-core/2.0.4','c4ae7a06bedc35b52f1278c2dbddd5d33758ae0573a11357bcf87577c8502574'),
    @('PyAudioWPatch/0.2.12.9','963376e94f46c84e994eda4d25ffd62b712881ad5d611a4f4433bb5aa0bf7fa4'),
    @('numpy/2.2.6','c1f9540be57940698ed329904db803cf7a402f3fc200bfe599334c9bd84a40b2')
)
$stageName = '.speaker-install-' + [guid]::NewGuid().ToString('N')
$stage = Join-Path $root $stageName
[IO.Directory]::CreateDirectory($stage) | Out-Null
function Save-VerifiedSpeakerAsset([string]$url,[string]$file,[string]$hash) {
    Invoke-WebRequest -Uri $url -OutFile $file -TimeoutSec 160 -UseBasicParsing
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $hash) { throw 'Unexpected download hash' }
}
try {
    $wheels = @()
    foreach ($pkg in $packages) {
        $spec = $pkg[0]
        $release = Invoke-RestMethod -Uri "https://pypi.org/pypi/$spec/json" -TimeoutSec 25
        $wheel = $release.urls | Where-Object { $_.digests.sha256 -eq $pkg[1] } | Select-Object -First 1
        if (!$wheel -or $wheel.filename -notmatch '^[a-zA-Z0-9._-]+\.whl$' -or ([Uri]$wheel.url).Host -ne 'files.pythonhosted.org') { throw "Cannot verify $spec" }
        $file = Join-Path $stage $wheel.filename
        Write-Output "Downloading $spec"
        Save-VerifiedSpeakerAsset $wheel.url $file $pkg[1]
        $wheels += $file
    }
    $model = '3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx'
    $url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/$model"
    Write-Output 'Downloading CAMPPlus'
    $modelPath = Join-Path $stage 'speaker.onnx'
    Save-VerifiedSpeakerAsset $url $modelPath '53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b'
    $venv = Join-Path $stage 'runtime'
    & $Python -I -m venv --without-pip $venv
    if ($LASTEXITCODE -ne 0) { throw 'Unable to create speaker runtime' }
    $exe = Join-Path $venv 'Scripts\python.exe'
    & $Python -I -m pip --isolated --python $exe install --disable-pip-version-check --no-cache-dir --no-index --no-deps --no-compile @wheels
    if ($LASTEXITCODE -ne 0) { throw 'Unable to install speaker runtime' }
    [IO.File]::Move($modelPath,(Join-Path $venv 'speaker.onnx'))
    & $exe -I -B -c "import numpy,pyaudiowpatch,sherpa_onnx,sys; print(sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=sys.argv[1],num_threads=1)).dim)" (Join-Path $venv 'speaker.onnx')
    if ($LASTEXITCODE -ne 0) { throw 'CAMPPlus initialization failed' }
    [IO.File]::WriteAllText((Join-Path $venv 'ready'),'1')
    [IO.Directory]::Move($venv,$dest)
    Write-Output 'Speaker runtime ready.'
} finally {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ($resolved -eq (Join-Path (Resolve-Path -LiteralPath $root).Path $stageName) -and $stageName -match '^\.speaker-install-[0-9a-f]{32}$' -and !((Get-Item -LiteralPath $stage).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $resolved -Force -Recurse
    }
}
