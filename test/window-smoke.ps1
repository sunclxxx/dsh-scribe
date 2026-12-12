# Execute the real WinForms implementation without starting any transcription or audio.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$asm = [Reflection.Assembly]::LoadFrom($env:DSH_CAPTIONS_TEST_EXE)
$win = $asm.GetType('DshCaptions.Win32', $true)
$win.GetMethod('EnableDpiAwareness').Invoke($null, @())
$type = $asm.GetType('DshCaptions.CaptionOverlayForm', $true)
$private = [Reflection.BindingFlags]'Instance,NonPublic'
function Get-OverlayField([string]$field) { $type.GetField($field,$private).GetValue($form) }
function Assert-WindowCondition([bool]$ok, [string]$detail) { if (!$ok) { throw $detail } }
function Invoke-PanelClick($panel, [string]$property) {
    $rect = $panel.GetType().GetProperty($property,$private).GetValue($panel)
    $e = [Windows.Forms.MouseEventArgs]::new([Windows.Forms.MouseButtons]::Left,1,$rect.Left+8,$rect.Top+8,0)
    $panel.GetType().GetMethod('OnMouseDown',$private).Invoke($panel,@($e))
    $panel.GetType().GetMethod('OnMouseUp',$private).Invoke($panel,@($e))
}
$themeType = $asm.GetType('DshCaptions.ScribeTheme', $true)
foreach ($night in @($false,$true)) {
    $skin = $themeType.GetMethod('For').Invoke($null,@($night))
    foreach ($f in $themeType.GetFields()) {
        if ($f.FieldType -ne [Drawing.Color]) { continue }
        $col = $f.GetValue($skin)
        Assert-WindowCondition ($col.R -eq $col.G -and $col.G -eq $col.B) "Color outside neutral palette: $($f.Name)"
    }
    Assert-WindowCondition ([Math]::Abs([int]$skin.Accent.R - $skin.OnAccent.R) -gt 210) 'Insufficient primary button contrast'
}
$render = $type.GetMethod('RenderLayered')
$watch = $asm.GetType('DshCaptions.MeetingWatch', $true)
$detect = $watch.GetMethod('LooksLikeMeeting',[Reflection.BindingFlags]'Static,NonPublic')
foreach ($case in @(
    @('腾讯会议','QtWindow',$false,$false),
    @('会议中心','QtWindow',$false,$false),
    @('加入会议','QtWindow',$true,$false),
    @('会议列表','MeetingWindow',$false,$false),
    @('会议号 123-123-123','QtWindow',$false,$true),
    @('腾讯会议','QtWindow',$true,$true),
    @('Weekly','ConferenceWindow',$false,$true)
)) {
    Assert-WindowCondition ($detect.Invoke($null,$case[0..2]) -eq $case[3]) 'Incorrect meeting window classification'
}
$observe = $watch.GetMethod('Observe',[Reflection.BindingFlags]'Static,NonPublic')
$prompt = $watch.GetField('_prompt',[Reflection.BindingFlags]'Static,NonPublic')
$watch.GetField('_notice',[Reflection.BindingFlags]'Static,NonPublic').SetValue($null,'Offline test')
$observe.Invoke($null,@($true))
Assert-WindowCondition ($null -eq $prompt.GetValue($null)) 'Prompt appeared after a single hit'
$observe.Invoke($null,@($true))
$popup = $prompt.GetValue($null)
Assert-WindowCondition ($popup.Visible) 'Missing prompt'
$popup.Close()
$observe.Invoke($null,@($true))
Assert-WindowCondition (!$prompt.GetValue($null).Visible) 'Reprompted within one meeting'
foreach ($step in 1..4) { $observe.Invoke($null,@($false)) }
Assert-WindowCondition ($null -eq $prompt.GetValue($null)) 'Prompt did not reset on leave'

$form = [Activator]::CreateInstance($type, [object[]]@([Action]{},[Action]{}))
try {
    $form.SetPresentation($true)
    $handle = $form.Handle
    $config = [Activator]::CreateInstance($asm.GetType('DshCaptions.OverlayConfig'),$true)
    $config.overlayWidth = 610
    $config.overlayX = 120
    $config.overlayY = 140
    $form.UpdateConfig($config)
    $items = [Activator]::CreateInstance($type.GetMethod('UpdateContent').GetParameters()[0].ParameterType)
    $item = [Activator]::CreateInstance($asm.GetType('DshCaptions.RenderItem'),$true)
    $item.sourceText = 'Short phrase'
    $item.translatedText = '短句'
    $items.Add($item)
    $form.UpdateContent($items, '', $true, 'Test', '1', 0)
    [Windows.Forms.Application]::DoEvents()
    $panel = Get-OverlayField '_meeting'
    $area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $bounds = $panel.Bounds
    $gap = $area.Right - $bounds.Right
    Assert-WindowCondition (!$form.Visible -and $panel.Visible) 'Both overlays visible'
    Assert-WindowCondition ($gap -ge 24 -and $gap -eq $bounds.Top - $area.Top) 'Incorrect top-right inset'
    $resize = $panel.GetType().GetMethod('ResizeFrom', $private)
    $expanded = $resize.Invoke($panel, @($bounds,[Windows.Forms.AnchorStyles]'Left,Bottom',-48,40,$area))
    Assert-WindowCondition ($expanded.Width -eq $bounds.Width + 48 -and $expanded.Height -eq $bounds.Height + 40 -and
        $expanded.Right -eq $bounds.Right -and $expanded.Top -eq $bounds.Top) 'Corner resize lost opposite anchor'
    $tiny = $resize.Invoke($panel, @($bounds,[Windows.Forms.AnchorStyles]'Right,Top',-3000,3000,$area))
    Assert-WindowCondition ($tiny.Width -ge 320 -and $tiny.Height -ge 220 -and $tiny.Bottom -eq $bounds.Bottom) 'Resize minimum'
    Invoke-PanelClick $panel 'StyleButton'
    [Windows.Forms.Application]::DoEvents()
    $editor = $panel.GetType().GetField('_editor',$private).GetValue($panel)
    Assert-WindowCondition ($null -ne $editor -and $editor.Visible -and $editor.Controls['meetingOpacity'].Maximum -eq 100) 'Editor failed to open'
    $style = $config.Clone()
    $style.meetingWidth = 454
    $style.meetingHeight = 340
    $style.meetingOpacity = 71
    $style.meetingFontSize = 18
    $style.meetingFontFamily = 'yahei'
    $style.meetingDisplayMode = 'bilingual-trans-first'
    $style.meetingTheme = 'light'
    $form.UpdateConfig($style)
    Assert-WindowCondition ($panel.Width -gt $bounds.Width -and $panel.Height -gt $bounds.Height) 'Size setting ignored'
    Assert-WindowCondition ($panel.Right -eq $bounds.Right -and $panel.Top -eq $bounds.Top) 'Default inset moved on size change'
    # Read the actual premultiplied surface. Whole-form opacity would dim foreground and controls.
    [Windows.Forms.Application]::DoEvents()
    $frameField = $panel.GetType().BaseType.GetField('_surface', $private)
    $frame = $frameField.GetValue($panel)
    Assert-WindowCondition ($panel.Opacity -eq 1 -and $frame.GetPixel(9,105).A -in 180..182) 'Backdrop alpha was not applied independently'
    $ink = $themeType.GetMethod('For').Invoke($null,@($false)).Ink.ToArgb()
    $glyphs = @()
    foreach ($y in 80..145) {
        foreach ($x in 20..160) {
            if ($frame.GetPixel($x,$y).ToArgb() -eq $ink) { $glyphs += [Drawing.Point]::new($x,$y) }
        }
    }
    Assert-WindowCondition ($glyphs.Count -gt 0) 'Missing fully opaque text in meeting frame'
    $faded = $style.Clone()
    $faded.meetingOpacity = 20
    $form.UpdateConfig($faded)
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ([object]::ReferenceEquals($frame,$frameField.GetValue($panel))) 'Same-size meeting surface was reallocated'
    Assert-WindowCondition ($frame.GetPixel(9,105).A -in 50..52) 'Backdrop failed to change to 20 percent'
    foreach ($point in $glyphs) {
        Assert-WindowCondition ($frame.GetPixel($point.X,$point.Y).ToArgb() -eq $ink) 'Background opacity changed text opacity'
    }
    $form.UpdateConfig($style)
    Assert-WindowCondition ($editor.Controls['meetingFontSize'].Value -eq 18 -and $editor.Controls['meetingFontFamily'].SelectedItem.Value -eq 'yahei') 'Editor not synchronized'
    $slider = $editor.Controls['meetingFontSize']
    $key = [Windows.Forms.KeyEventArgs]::new([Windows.Forms.Keys]::Right)
    $slider.GetType().GetMethod('OnKeyDown',$private).Invoke($slider,@($key))
    Assert-WindowCondition ($slider.Value -eq 19) 'Keyboard slider adjustment failed'
    $editor.Close()
    $form.UpdateConfig($config)
    Assert-WindowCondition ($panel.Bounds -eq $bounds) 'Panel did not return to preset'
    Invoke-PanelClick $panel 'AlternateButton'
    $panel.Left -= 19
    $bounds = $panel.Bounds
    foreach ($i in 1..120) {
        $item.sourceText = 'Test ' * $i
        $form.UpdateContent($items,'',$true,'Test','2',0)
        if ($i % 20 -eq 0) { [Windows.Forms.Application]::DoEvents() }
        Assert-WindowCondition ($panel.Bounds -eq $bounds -and !$form.Visible) 'Panel jumped during streaming'
    }

    $item.sourceText = 'Short phrase'
    $form.UpdateContent($items,'',$false,'','',0)
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ($form.Visible -and $panel.IsDisposed) 'Caption restoration failed'
    $initial = $form.Bounds
    Assert-WindowCondition ($initial.Left -eq 120 -and $initial.Top -eq 140) "Incorrect custom bounds $initial"
    $surface = Get-OverlayField '_surface'
    $hover = $type.GetField('_hovered',$private)
    foreach ($i in 1..20) {
        $hover.SetValue($form,($i % 2 -eq 1))
        $render.Invoke($form,@($false))
        if ($i -eq 1) {
            $type.GetMethod('HandleButtonClick',$private).Invoke($form,@('settings'))
            [Windows.Forms.Application]::DoEvents()
            $quick = Get-OverlayField '_popup'
            Assert-WindowCondition ($quick.Visible -and $quick.Height -lt $quick.Width * 1.2) 'Oversized quick settings'
            $pages = $quick.GetType().GetField('_cards',$private).GetValue($quick)
            $location = $quick.Location
            foreach ($page in 0,1,2,0) {
                $tab = $quick.Controls["section-$page"]
                $tab.GetType().GetMethod('OnClick',$private).Invoke($tab,@([EventArgs]::Empty))
                [Windows.Forms.Application]::DoEvents()
                $visible = @($pages | Where-Object { $_.Visible })
                Assert-WindowCondition ($visible.Count -eq 1 -and $pages[$page].Visible) "Wrong page $page"
                Assert-WindowCondition ($quick.Location -eq $location) 'Tabs moved the settings popup'
                foreach ($control in $pages[$page].Controls) {
                    Assert-WindowCondition ($pages[$page].ClientRectangle.Contains($control.Bounds)) "Clipped quick setting $($control.Name)"
                }
            }
            $quick.Close()
            $hover.SetValue($form,$true)
            $render.Invoke($form,@($true))
            $buttons = Get-OverlayField '_toolbarBtns'
            $meetingButton = $buttons | Where-Object id -eq 'meeting'
            Assert-WindowCondition ($null -ne $meetingButton -and $meetingButton.rect.Width -gt 50) 'No meeting shortcut'
            $type.GetMethod('HandleButtonClick',$private).Invoke($form,@('meeting'))
        }
        Assert-WindowCondition ($form.Bounds -eq $initial) 'Hover moved the caption window'
        Assert-WindowCondition ([object]::ReferenceEquals($surface,(Get-OverlayField '_surface'))) 'Reallocated same-size bitmap'
    }

    $item.sourceText = 'Longer caption ' * 8
    $render.Invoke($form,@($false))
    [Windows.Forms.Application]::DoEvents()
    $large = $form.Bounds
    Write-Output "Height $((Get-OverlayField '_surface').Height), anchor $(Get-OverlayField '_anchorBottomY'), text length $($item.sourceText.Length), rectangle $large"
    Assert-WindowCondition ($large.Bottom -eq $initial.Bottom -and $large.Height -gt $initial.Height) "Bottom anchor moved $initial $large"
    $item.sourceText = 'Short phrase'
    $render.Invoke($form,@($false))
    Assert-WindowCondition ($form.Bounds -eq $large) 'No shrink delay'
    $item.sourceText = 'Burst'
    foreach ($i in 1..120) {
        $item.sourceText = "Burst $i"
        $form.UpdateContent($items,'',$false,'','',0)
    }
    Assert-WindowCondition ((Get-OverlayField '_frameTimer').Enabled) 'No scheduled refresh'
    Assert-WindowCondition ($form.Bounds -eq $large) 'Burst was rendered inline'
    [Windows.Forms.Application]::DoEvents()
    $config = $config.Clone()
    $config.clickThrough = $true
    $form.UpdateConfig($config)
    Assert-WindowCondition ((Get-OverlayField '_unlockPill').Visible) 'Missing unlock control'
    $form.UpdateContent($items, '', $true, 'Another meeting', '', 0)
    Assert-WindowCondition ($null -eq (Get-OverlayField '_unlockPill')) 'Unlock control remained over the meeting'
    Invoke-PanelClick (Get-OverlayField '_meeting') 'AlternateButton'
    $form.UpdateContent($items, '', $false, '', '', 0)
    Assert-WindowCondition ((Get-OverlayField '_unlockPill').Visible) 'Unlock control did not return'
    Write-Output "Inset $gap. Meeting $bounds. Normal $initial. Expanded $large."
} finally {
    $form.Dispose()
}
