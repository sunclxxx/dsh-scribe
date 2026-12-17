# Measure the native ARGB frame without showing a window or capturing audio.
param([switch]$AllSizes)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$asm = [Reflection.Assembly]::LoadFrom($env:DSH_CAPTIONS_TEST_EXE)
$asm.GetType('DshCaptions.Win32',$true).GetMethod('EnableDpiAwareness').Invoke($null,@())
$type = $asm.GetType('DshCaptions.CaptionOverlayForm',$true)
$form = [Activator]::CreateInstance($type,[object[]]@([Action]{},[Action]{}))
$private = [Reflection.BindingFlags]'Instance,NonPublic'
function Get-OverlayField($name) { $type.GetField($name,$private).GetValue($form) }
try {
    $handle = $form.Handle
    $cfg = [Activator]::CreateInstance($asm.GetType('DshCaptions.OverlayConfig'),$true)
    $cfg.overlayWidth = 720
    $cfg.overlayTheme = 'light'
    $items = [Activator]::CreateInstance($type.GetMethod('UpdateContent').GetParameters()[0].ParameterType)
    $item = [Activator]::CreateInstance($asm.GetType('DshCaptions.RenderItem'),$true)
    $item.sourceText = 'English'
    $item.translatedText = '还有。'
    $item.pending = $true
    $items.Add($item)
    $form.UpdateContent($items,'',$false,'','',0,$true,$null,'')
    $sizes = if ($AllSizes) { 13..42 } else { 13,18,21,32,42 }
    $count = 0
    $worst = 0
    # Test the same string and numeric inputs as the settings IPC.
    $patch = [Collections.Generic.Dictionary[string,object]]::new()
    $patch['opacity'] = 0
    $patch['fontColor'] = '#ffffff'
    $patch['outlineColor'] = '#000000'
    foreach ($face in 'auto','harmony','noto','yahei','serif') {
        $cfg.fontFamily = $face
        foreach ($mode in 'translation-only','source-only') {
            $cfg.displayMode = $mode
            $cfg.fontBold = $mode -eq 'translation-only'
            foreach ($edge in 0,1.5) {
                $patch['outlineWidth'] = $edge
                $cfg.ApplyDict($patch)
                foreach ($size in $sizes) {
                    $cfg.fontSize = $size
                    $form.UpdateConfig($cfg.Clone())
                    $form.RenderLayered($true)
                    $card = Get-OverlayField '_cardBoundsRect'
                    $bitmap = Get-OverlayField '_surface'
                    $scale = Get-OverlayField '_dpiScale'
                    $cx = [int]($bitmap.Width / 2)
                    $radius = [int](3 * $size * $scale)
                    $first = [int]$card.Bottom
                    $last = 0
                    foreach ($y in ([int]$card.Top)..([int]$card.Bottom-1)) {
                        foreach ($x in ($cx-$radius)..($cx+$radius)) {
                            if ($bitmap.GetPixel($x,$y).A -gt 45) {
                                $first = [Math]::Min($first,$y)
                                $last = $y
                                break
                            }
                        }
                    }
                    $offset = [Math]::Abs(($first + $last + 1 - $card.Top - $card.Bottom) / 2)
                    if ($last -le $first -or $offset -gt 1.5 * $scale) {
                        throw "$face $mode $size px outline=$edge ink=$first..$last card=$card offset=$offset"
                    }
                    $worst = [Math]::Max([double]$worst,[double]$offset)
                    $count++
                }
            }
        }
    }
    Write-Output "Centered $count lines. Max offset $worst px."
} finally {
    $form.Dispose()
}
