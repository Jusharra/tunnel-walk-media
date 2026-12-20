# Optional offline draft voiceover renderer on Windows PowerShell 5.1.
# Uses System.Speech (SAPI) voices installed on the local computer.
# For publishing, verify that your chosen voice and soundtrack are licensed for the intended use.
param(
 [Parameter(Mandatory=$true)][string]$TextFile,
 [string]$OutputPath="voiceover.wav",
 [int]$Rate=0
)
$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Speech
if (!(Test-Path -LiteralPath $TextFile)) { throw "Input text file not found: $TextFile" }
$text=[System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $TextFile))
if ([string]::IsNullOrWhiteSpace($text)) { throw "Input text is empty" }
if ($text.Length -gt 10000) { throw "Input text file exceeds 10000 characters" }
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
 $voice.Rate=[Math]::Max(-10,[Math]::Min(10,$Rate))
 $full=[System.IO.Path]::GetFullPath($OutputPath)
 $voice.SetOutputToWaveFile($full)
 $voice.Speak($text)
 Write-Host "Offline draft voiceover saved to $full"
 Write-Host "Review voice license, pronunciation, timing, clarity and audio levels before release."
} finally { $voice.Dispose() }
