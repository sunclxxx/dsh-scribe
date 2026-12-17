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
$layout = $watch.GetMethod('HasRoomLayout',[Reflection.BindingFlags]'Static,NonPublic')
$stage = 'AudioDiffableGridWidget'
$member = 'AudioItemWidget'
$chat = 'chat::InMeetingBulletDesktopContentExtensionQTView'
$room = 'join_meeting::InMeetingWaitingRoomExtensionQTView'
$homeView = 'schedule_meeting::HomeMeetingListWidget'
function Test-RoomLayout([string[]]$classes) { $layout.Invoke($null,(, $classes)) }
Assert-WindowCondition (Test-RoomLayout @($stage,$member,$chat,$room)) 'Qt 6 meeting missed'
Assert-WindowCondition (Test-RoomLayout @($stage,$member,$chat)) 'Audio meeting missed'
Assert-WindowCondition (!(Test-RoomLayout @('FloatTabContentWidget','VideoItemWidget'))) 'Floating preview treated as meeting'
Assert-WindowCondition (!(Test-RoomLayout @($homeView,$chat,$room))) 'Home treated as meeting'
Assert-WindowCondition (!(Test-RoomLayout @($room))) 'Waiting room treated as meeting'
$observe = $watch.GetMethod('Observe',[Reflection.BindingFlags]'Static,NonPublic')
$prompt = $watch.GetField('_prompt',[Reflection.BindingFlags]'Static,NonPublic')
$watch.GetField('_notice',[Reflection.BindingFlags]'Static,NonPublic').SetValue($null,'Offline test')
$observe.Invoke($null,@($true))
Assert-WindowCondition ($null -eq $prompt.GetValue($null)) 'Prompt appeared after a single hit'
$observe.Invoke($null,@($true))
$popup = $prompt.GetValue($null)
Assert-WindowCondition ($popup.Visible) 'Missing prompt'
$motion = $popup.GetType().GetField('_motion',$private).GetValue($popup)
# Wait for the animation itself. A fixed sleep can finish before WinForms
# processes the last timer tick on a busy desktop.
function Wait-Transition([switch]$Tuck) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        [Windows.Forms.Application]::DoEvents()
        if (!$motion.Enabled -and (!$Tuck -or !$delay.Enabled)) { return }
        Start-Sleep -Milliseconds 10
    } while ($timer.ElapsedMilliseconds -lt 1800)
    throw "Animation timeout, motion=$($motion.Enabled), tuck=$Tuck"
}
Wait-Transition
Assert-WindowCondition ($popup.Asking -and $popup.Width -gt $popup.Height * 4) 'Prompt did not expand'
$area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$defaultSize = $popup.Height
function Invoke-IslandMouse($method, [int]$x, [int]$y) {
    $e = [Windows.Forms.MouseEventArgs]::new([Windows.Forms.MouseButtons]::Left, 1,
        $x - $popup.Left, $y - $popup.Top, 0)
    $popup.GetType().GetMethod($method, $private).Invoke($popup, @($e))
}
function Get-IslandField($name) { $popup.GetType().GetField($name, $private).GetValue($popup) }
foreach ($diameter in 36,80,48) {
    $popup.Configure($true,$false,'Offline test',$false,70,$diameter,$area.Right-4,$area.Bottom-2)
    $expected = $defaultSize * $diameter / 48
    Assert-WindowCondition ([Math]::Abs($popup.Height - $expected) -le 1) 'Incorrect button size'
    Assert-WindowCondition ($area.Contains($popup.Bounds)) 'Resized prompt escaped work area'
    $yes = Get-IslandField '_yes'
    $no = Get-IslandField '_no'
    Assert-WindowCondition ($popup.ClientRectangle.Contains($yes) -and $popup.ClientRectangle.Contains($no) -and
        $yes.Right -lt $no.Left -and $no.Right -lt $popup.Width - $popup.Height) 'Prompt targets overlap'
    Assert-WindowCondition ([Math]::Abs($yes.Top + $yes.Bottom - $popup.Height) -le 1) 'Choice not centered'
}
Assert-WindowCondition ($area.Contains($popup.Bounds)) 'Island escaped lower right'
# Press the fish on the right. The same window must become a ball until release.
$half = [int]($popup.Height/2)
Invoke-IslandMouse 'OnMouseDown' ($popup.Right-$half) ($popup.Top+$half)
Invoke-IslandMouse 'OnMouseMove' ($area.Left+100) ($area.Top+100)
Assert-WindowCondition ($popup.Asking -and $popup.Visible -and $popup.Width -eq $popup.Height -and
    $popup.Capture -and !(Get-IslandField '_expiry').Enabled) 'Drag did not fold or suspend expiry'
Invoke-IslandMouse 'OnMouseMove' ($area.Left+2) ($area.Top+2)
Assert-WindowCondition ($popup.Top -eq $area.Top -and $popup.Left -eq $area.Left) 'Drag missed upper left'
Invoke-IslandMouse 'OnMouseUp' ($area.Left+2) ($area.Top+2)
Wait-Transition
Assert-WindowCondition ($popup.Left -eq $area.Left -and $popup.Width -gt $popup.Height * 4 -and
    $popup.Asking -and (Get-IslandField '_expiry').Enabled -and $area.Contains($popup.Bounds)) 'Failed to reopen to the right'

# Drag by the text in the reverse direction. The ball follows the pointer, not the old text offset.
Invoke-IslandMouse 'OnMouseDown' ($popup.Left + 2*$popup.Height) ($popup.Top + $half)
Invoke-IslandMouse 'OnMouseMove' ($area.Right-120) ($area.Bottom-100)
Assert-WindowCondition ($popup.Width -eq $popup.Height -and $popup.Left -eq $area.Right-120-$half) 'Body drag missed pointer'
Invoke-IslandMouse 'OnMouseMove' ($area.Right-2) ($area.Bottom-2)
$right = $popup.Right
Invoke-IslandMouse 'OnMouseUp' ($area.Right-2) ($area.Bottom-2)
Wait-Transition
Assert-WindowCondition ($popup.Right -eq $right -and $right -eq $area.Right -and $popup.Bottom -eq $area.Bottom -and
    $popup.Asking -and $popup.Width -gt $popup.Height * 4 -and $area.Contains($popup.Bounds)) 'Failed to reopen to the left'
function Invoke-IslandButton($name) {
    $rect = Get-IslandField $name
    $x = $popup.Left + [int]($rect.X + $rect.Width / 2)
    $y = $popup.Top + [int]($rect.Y + $rect.Height / 2)
    Invoke-IslandMouse 'OnMouseDown' $x $y
    Invoke-IslandMouse 'OnMouseUp' $x $y
}
Invoke-IslandButton '_no'
Wait-Transition
Assert-WindowCondition ($popup.Width -eq $popup.Height -and $popup.Right -eq $right) 'Right anchor drift'
$observe.Invoke($null,@($true))
Assert-WindowCondition (!$popup.Asking) 'Reprompted within one meeting'
foreach ($step in 1..4) { $observe.Invoke($null,@($false)) }
$popup.Configure($true,$false,'Offline test',$true,70,48,$area.Left+1,$area.Top+2)
$left = $popup.Left
$observe.Invoke($null,@($true))
$observe.Invoke($null,@($true))
Wait-Transition
Assert-WindowCondition ($popup.Asking -and $popup.Left -eq $left -and $area.Contains($popup.Bounds)) 'Left expansion failed'
$orbFrame = $popup.GetType().BaseType.GetField('_surface', $private).GetValue($popup)
Assert-WindowCondition ($orbFrame.GetPixel([int]($popup.Width*.48),6).A -in 177..180) 'Prompt alpha changed'
Invoke-IslandButton '_yes'
foreach ($step in 1..4) { $observe.Invoke($null,@($false)) }
Wait-Transition
Assert-WindowCondition (!$popup.Asking -and $popup.Width -eq $popup.Height) 'Prompt did not return to orb'
# A real room exit while dragging must cancel the pending re-expansion, even if
# only the prompt was visible (caption mode). Dragging off a choice is not a click.
$popup.Configure($false,$false,'Offline test',$true,70,36,$area.Left+5,$area.Top+5)
$observe.Invoke($null,@($true))
$observe.Invoke($null,@($true))
Wait-Transition
$choice = Get-IslandField '_yes'
Invoke-IslandMouse 'OnMouseDown' ($popup.Left+$choice.X+8) ($popup.Top+$choice.Y+8)
Invoke-IslandMouse 'OnMouseMove' ($area.Right-60) ($area.Bottom-60)
Assert-WindowCondition ($popup.Visible -and $popup.Asking -and $popup.Width -eq $popup.Height) 'Prompt-only drag failed'
foreach ($step in 1..4) { $observe.Invoke($null,@($false)) }
Invoke-IslandMouse 'OnMouseUp' ($area.Right-60) ($area.Bottom-60)
Wait-Transition
Assert-WindowCondition (!$popup.Asking -and !$popup.Visible) 'Stale prompt reopened after leaving'
# Normal standby clicks still open the caption bar. A reminder that arrives mid-drag waits for release.
$popup.Configure($true,$false,'Offline test',$true,70,80,-1,-1)
$half = [int]($popup.Height/2)
$x = $popup.Left + $half
$y = $popup.Top + $half
Invoke-IslandMouse 'OnMouseDown' $x $y
Invoke-IslandMouse 'OnMouseMove' ($x+1) $y
Invoke-IslandMouse 'OnMouseUp' ($x+1) $y
Invoke-IslandMouse 'OnMouseDown' $x $y
Invoke-IslandMouse 'OnMouseMove' ($area.Left+120) ($area.Top+120)
$observe.Invoke($null,@($true))
$observe.Invoke($null,@($true))
Wait-Transition
Assert-WindowCondition ($popup.Asking -and $popup.Width -eq $popup.Height) 'Expanded during a drag'
Invoke-IslandMouse 'OnMouseUp' ($area.Left+120) ($area.Top+120)
Wait-Transition
Assert-WindowCondition ($popup.Asking -and $popup.Left -eq $area.Left -and $popup.Width -gt $popup.Height) 'Lost new prompt on drop'
$popup.Dismiss()
Wait-Transition

# Use the real WinForms timer and layered bitmap. Shorten only the idle delay.
function Send-IslandHover($enter) {
    $method = if ($enter) { 'OnMouseEnter' } else { 'OnMouseLeave' }
    $popup.GetType().GetMethod($method, $private).Invoke($popup, @([EventArgs]::Empty))
}
$delay = Get-IslandField '_hideDelay'
Assert-WindowCondition ($delay.Interval -eq 3000) 'Idle delay changed'
$delay.Interval = 60
$cx = $area.Left + [int]($area.Width/2)
$cy = $area.Top + [int]($area.Height/2)
# Keep the synthetic hover targets away from the user's actual pointer.
if ([Math]::Abs([Windows.Forms.Cursor]::Position.X - $cx) -lt 150) { $cx = $area.Left + [int]($area.Width/3) }
if ([Math]::Abs([Windows.Forms.Cursor]::Position.Y - $cy) -lt 150) { $cy = $area.Top + [int]($area.Height/3) }
foreach ($pos in @(
    @('left', ($area.Left+65), $cy),
    @('right', ($area.Right-115), $cy),
    @('top', $cx, ($area.Top+65)),
    @('bottom', $cx, ($area.Bottom-115))
)) {
    $edge = $pos[0]
    $popup.Configure($true,$false,'Offline test',$false,70,48,$pos[1],$pos[2])
    $full = $popup.Bounds
    Assert-WindowCondition ((Get-IslandField '_edge') -eq $edge -and $full.$edge -eq $area.$edge) "Incorrect dock $edge"
    Send-IslandHover $false
    Wait-Transition -Tuck
    $tucked = $popup.Bounds
    $short = [Math]::Min($tucked.Width,$tucked.Height)
    $frame = $popup.GetType().BaseType.GetField('_surface', $private).GetValue($popup)
    Assert-WindowCondition ($tucked.$edge -eq $area.$edge -and $area.Contains($tucked) -and
        $short -eq [Math]::Ceiling($full.Height/2) -and $frame.Size -eq $tucked.Size -and
        !$delay.Enabled -and !(Get-IslandField '_motion').Enabled) "Half hide did not settle at $edge"
    Assert-WindowCondition ($frame.GetPixel([int]($frame.Width/2),[int]($frame.Height/2)).A -gt 0) "Empty cropped surface at $edge"
    Send-IslandHover $true
    Wait-Transition
    Assert-WindowCondition ($popup.Bounds -eq $full -and !$delay.Enabled) "Hover failed to restore $edge"
}
# The ball is on the bottom edge. Resizing keeps that edge even close to a corner.
$popup.Configure($true,$false,'Offline test',$true,70,36,$area.Right-85,$area.Bottom-80,'bottom')
Assert-WindowCondition ($popup.Bottom -eq $area.Bottom) 'Dock was lost on resize'
Send-IslandHover $false
Wait-Transition -Tuck
Assert-WindowCondition ($popup.Height -lt $popup.Width) 'Expected a tucked ball before the prompt'
$popup.Expand('')
Wait-Transition
Assert-WindowCondition ($popup.Asking -and $popup.Bottom -eq $area.Bottom -and $area.Contains($popup.Bounds) -and
    $popup.Width -gt $popup.Height * 4 -and !$delay.Enabled) 'Tucked ball failed to reveal prompt'
$popup.Dismiss()
$popup.Configure($false,$false,'Offline test',$false,70,48,-1,-1)
Wait-Transition
Assert-WindowCondition (!$popup.Visible -and !$delay.Enabled) 'Disabled button returned after dismissal'
$popup.Dispose()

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
    $config.orbEnabled = $false
    $form.UpdateConfig($config)
    $form.SetListening($true, $false, $false, '')
    $form.UpdateContent($items, '', $false, '', '', 0, $true, $null, '')
    Assert-WindowCondition (!(Get-OverlayField '_idle').Enabled) 'Caption timer armed without a return button'
    $config.orbEnabled = $true
    $form.UpdateConfig($config)
    Assert-WindowCondition ((Get-OverlayField '_idle').Enabled) 'Caption timer failed to restart on config alone'
    $config.orbEnabled = $false
    $form.UpdateConfig($config)
    Assert-WindowCondition (!(Get-OverlayField '_idle').Enabled) 'Caption timer did not disarm on config alone'
    $config.orbEnabled = $true
    $form.UpdateConfig($config)
    $form.SetListening($false, $false, $false, '')
    $item.speaker = 'Speaker 1'
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $false, $null, '')
    [Windows.Forms.Application]::DoEvents()
    $panel = Get-OverlayField '_meeting'
    $form.SetListening($true,$true,$false,'session')
    $form.UpdateContent($items, '', $true, 'Test', 'Paused', 0, $false, $null, '')
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ((Get-OverlayField '_idle').Enabled) 'Paused panel must fold'
    Invoke-PanelClick $panel 'PlayButton'
    Invoke-PanelClick $panel 'NoteButton'
    [Windows.Forms.Application]::DoEvents()
    $editor = $panel.GetType().GetField('_editor',$private).GetValue($panel)
    Assert-WindowCondition ($editor.Visible -and $panel.Bounds.Contains($editor.Bounds)) 'Note input outside meeting panel'
    $box = $editor.Controls[0]
    # Fake clipboard payloads keep the desktop clipboard untouched.
    $paste = $editor.GetType().GetMethod('PasteData',$private)
    $data = [Windows.Forms.DataObject]::new()
    $data.SetText('Test note')
    $paste.Invoke($editor,@($data.PSObject.BaseObject))
    Assert-WindowCondition ($box.Text -eq 'Test note') 'Plain text paste failed'
    $picture = [Drawing.Bitmap]::new(23,19)
    $stream = [IO.MemoryStream]::new()
    $picture.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $data = [Windows.Forms.DataObject]::new()
    $data.SetImage($picture)
    $paste.Invoke($editor,@($data.PSObject.BaseObject))
    Assert-WindowCondition ($editor.Controls[2].Image.Width -eq 23) 'Bitmap paste failed'
    $editor.Attach($null)
    $data = [Windows.Forms.DataObject]::new()
    $data.SetData('PNG',$false,$stream)
    $paste.Invoke($editor,@($data.PSObject.BaseObject))
    Assert-WindowCondition ($editor.Controls[2].Image.Height -eq 19) 'PNG paste failed'
    $picture.Dispose()
    $editor.Submit()
    $form.NoteResult('session','')
    Assert-WindowCondition (!$editor.HasDraft -and !$editor.Visible) 'Note acknowledgment failed'
    $form.SetListening($true,$true,$true,'session')
    $form.UpdateContent($items, '', $true, 'Test', 'Paused', 0, $true, $items, '')
    Assert-WindowCondition (!$form.Visible -and !$panel.Visible -and !(Get-OverlayField '_idle').Enabled) 'Hidden panels leaked'
    $form.SetListening($false,$false,$false,'session')
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $false, $null, '')
    Assert-WindowCondition ($panel.Visible -and !(Get-OverlayField '_idle').Enabled) 'Active panel idle timer'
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
    Assert-WindowCondition ($null -eq $asm.GetType('DshCaptions.MeetingAppearance')) 'Meeting editor is still present'
    Assert-WindowCondition ($panel.GetType().GetField('_speakerFont',$private).GetValue($panel).Bold) 'Speaker label not bold'
    Invoke-PanelClick $panel 'CaptionButton'
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $true, $items, '')
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ($form.Visible -and $panel.Visible) 'Caption shortcut stopped the meeting'
    Invoke-PanelClick $panel 'CaptionButton'
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $false, $null, '')
    $style = $config.Clone()
    $style.meetingWidth = 454
    $style.meetingHeight = 340
    $style.meetingOpacity = 71
    $style.meetingFontSize = 18
    $style.meetingFontBold = $true
    $style.meetingSpeakerBold = $false
    $style.fontBold = $true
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
    $clearPanel = $faded.Clone()
    $clearPanel.meetingOpacity = 0
    $clearPanel.meetingFontColor = [Drawing.Color]::Gold
    $clearPanel.meetingOutlineColor = [Drawing.Color]::Navy
    $clearPanel.meetingOutlineWidth = 2
    $form.UpdateConfig($clearPanel)
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ($frame.GetPixel(9,105).A -eq 0 -and $frame.GetPixel(45,20).A -gt 200) 'Fully transparent body hid the meeting controls'
    $fill = 0
    $outline = 0
    foreach ($y in 80..145) {
        foreach ($x in 20..160) {
            $pixel = $frame.GetPixel($x, $y).ToArgb()
            if ($pixel -eq $clearPanel.meetingFontColor.ToArgb()) { $fill++ }
            if ($pixel -eq $clearPanel.meetingOutlineColor.ToArgb()) { $outline++ }
        }
    }
    Assert-WindowCondition ($fill -gt 0 -and $outline -gt 0) 'Missing meeting fill or outline'
    $form.UpdateConfig($style)
    Assert-WindowCondition ($panel.GetType().BaseType.GetField('Body',$private).GetValue($panel).Bold) 'Body not bold'
    Assert-WindowCondition (!$panel.GetType().GetField('_speakerFont',$private).GetValue($panel).Bold) 'Speaker weight ignored'
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $true, $items, '')
    Assert-WindowCondition ((Get-OverlayField '_fontPrimary').Bold -and (Get-OverlayField '_fontSecondary').Bold) 'Caption weights ignored'
    $form.UpdateContent($items, '', $true, 'Test', '1', 0, $false, $null, '')
    $form.UpdateConfig($config)
    Assert-WindowCondition ($panel.Bounds -eq $bounds) 'Panel did not return to preset'
    Invoke-PanelClick $panel 'EndButton'
    $panel.Left -= 19
    $bounds = $panel.Bounds
    foreach ($i in 1..120) {
        $item.sourceText = 'Test ' * $i
        $form.UpdateContent($items,'',$true,'Test','2',0,$false,$null,'')
        if ($i % 20 -eq 0) { [Windows.Forms.Application]::DoEvents() }
        Assert-WindowCondition ($panel.Bounds -eq $bounds -and !$form.Visible) 'Panel jumped during streaming'
    }

    $item.sourceText = 'Short phrase'
    $form.UpdateContent($items,'',$false,'','',0,$true,$null,'')
    [Windows.Forms.Application]::DoEvents()
    Assert-WindowCondition ($form.Visible -and $panel.IsDisposed) 'Caption restoration failed'
    $catalog=[Activator]::CreateInstance($asm.GetType('DshCaptions.CatalogState'),$true)
    $catalog.activeModelName='Model'
    $catalog.activeEffectiveEffort='medium'
    foreach($choice in 'auto','low','medium','high','max','default'){
        $opt=[Activator]::CreateInstance($asm.GetType('DshCaptions.EffortOption'),$true)
        $opt.id=$choice
        $opt.name=$choice
        $catalog.activeEfforts.Add($opt)
    }
    $config.translationEnabled=$true
    $form.UpdateConfig($config)
    $form.UpdateCatalog($catalog)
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
                Assert-WindowCondition ($quick.Height -le $quick.TallestHeight -and $quick.Bottom -le $area.Bottom) 'Quick settings outside work area'
                if ($page -eq 1) {
                    $presets = $quick.GetType().GetField('_presets',$private).GetValue($quick)
                    $stroke = $quick.GetType().GetField('_trkOutline',$private).GetValue($quick)
                    $opacity = $quick.GetType().GetField('_trkOpacity',$private).GetValue($quick)
                    Assert-WindowCondition ($opacity.Minimum -eq 0 -and $opacity.Maximum -eq 100) 'Full opacity range unavailable'
                    $presets[1].GetType().GetMethod('OnClick',$private).Invoke($presets[1],@([EventArgs]::Empty))
                    $actual = Get-OverlayField '_cfg'
                    Assert-WindowCondition ($actual.fontColor.ToArgb() -eq -1 -and $actual.outlineColor.ToArgb() -eq [Drawing.Color]::Black.ToArgb() -and
                        $actual.outlineWidth -eq 1.5 -and $stroke.Value -eq 3) 'Caption preset and slider out of sync'
                    $rightKey = [Windows.Forms.KeyEventArgs]::new([Windows.Forms.Keys]::Right)
                    $stroke.GetType().GetMethod('OnKeyDown',$private).Invoke($stroke,@($rightKey))
                    Assert-WindowCondition ($actual.outlineWidth -eq 2) 'Keyboard stroke step was not 0.5'
                    $stroke.GetType().GetMethod('UpdateFromX',$private).Invoke($stroke,@([int]($stroke.Width * 0.61)))
                    Assert-WindowCondition ($actual.outlineWidth -eq 2.5) 'Half-pixel preview ignored'
                    $presets[0].GetType().GetMethod('OnClick',$private).Invoke($presets[0],@([EventArgs]::Empty))
                    Assert-WindowCondition ($actual.fontColor.IsEmpty -and $actual.outlineWidth -eq 0) 'Reset left a pending stroke value'
                }
                foreach ($control in $pages[$page].Controls) {
                    Assert-WindowCondition ($pages[$page].ClientRectangle.Contains($control.Bounds)) "Clipped quick setting $($control.Name)"
                }
            }
            $effortTrack = $quick.GetType().GetField('_effort',$private).GetValue($quick)
            $effortTitle = $quick.GetType().GetField('_effortName',$private).GetValue($quick)
            Assert-WindowCondition ($effortTrack.Maximum -eq 3 -and $effortTrack.Enabled -and $effortTitle.Text -eq 'Medium') 'Native effort steps missing'
            $key = [Windows.Forms.KeyEventArgs]::new([Windows.Forms.Keys]::End)
            $effortTrack.GetType().GetMethod('OnKeyDown',$private).Invoke($effortTrack,@($key))
            Assert-WindowCondition ($effortTrack.Value -eq 3 -and $effortTitle.Text -eq 'Max') 'Native effort label mismatch'
            $quick.Close()
            $hover.SetValue($form,$true)
            $render.Invoke($form,@($true))
            $buttons = Get-OverlayField '_toolbarBtns'
            Assert-WindowCondition (($buttons | Where-Object id -eq 'listen').rect.Width -ge 20) 'Missing pause control'
            $type.GetMethod('HandleButtonClick',$private).Invoke($form,@('listen'))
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
        $form.UpdateContent($items,'',$false,'','',0,$true,$null,'')
    }
    Assert-WindowCondition ((Get-OverlayField '_frameTimer').Enabled) 'No scheduled refresh'
    Assert-WindowCondition ($form.Bounds -eq $large) 'Burst was rendered inline'
    [Windows.Forms.Application]::DoEvents()
    $config = $config.Clone()
    $config.clickThrough = $true
    $form.UpdateConfig($config)
    Assert-WindowCondition ((Get-OverlayField '_unlockPill').Visible) 'Missing unlock control'
    $form.UpdateContent($items, '', $true, 'Another meeting', '', 0, $true, $items, '')
    Assert-WindowCondition ($form.Visible -and (Get-OverlayField '_meeting').Visible -and (Get-OverlayField '_unlockPill').Visible) 'Concurrent windows not visible'
    Invoke-PanelClick (Get-OverlayField '_meeting') 'EndButton'
    $form.UpdateContent($items, '', $false, '', '', 0, $true, $null, '')
    Assert-WindowCondition ((Get-OverlayField '_unlockPill').Visible) 'Unlock control did not remain'
    # Reproduce a compact, single translated line with a pending marker.
    # Inspect the same ARGB pixels the window submits to UpdateLayeredWindow.
    $one = $config.Clone()
    $one.clickThrough = $false
    $one.overlayTheme = 'light'
    $one.fontFamily = 'yahei'
    $one.fontBold = $true
    $one.fontSize = 18
    $one.opacity = 20
    $one.displayMode = 'translation-only'
    $one.maxLines = 1
    $item.sourceText = 'More.'
    $item.translatedText = '还有。'
    $item.pending = $true
    $form.SetListening($false,$false,$false,'')
    $form.UpdateContent($items,'',$false,'','',0,$true,$null,'')
    $form.UpdateConfig($one)
    $hover.SetValue($form,$false)
    $type.GetField('_bodyHeight',$private).SetValue($form,0)
    $render.Invoke($form,@($true))
    $card = Get-OverlayField '_cardBoundsRect'
    $bitmap = Get-OverlayField '_surface'
    $scale = Get-OverlayField '_dpiScale'
    $cy = ($card.Top + $card.Bottom) / 2
    $cx = [int]($bitmap.Width / 2)
    $radius = [int](60 * $scale)
    $pad = [int]($card.X + 50 * $scale)
    Assert-WindowCondition ($bitmap.GetPixel($pad,$cy).A -eq 51) 'Shadow changed 20 percent background alpha'
    # The full glyph centering matrix is exercised by caption-render.ps1.
    $clear = $one.Clone()
    $clear.opacity = 0
    $clear.fontColor = [Drawing.Color]::White
    $clear.outlineColor = [Drawing.Color]::Black
    $clear.outlineWidth = 1.5
    $form.UpdateConfig($clear)
    $render.Invoke($form,@($false))
    $poll = Get-OverlayField '_pointerPollTimer'
    Assert-WindowCondition ($poll.Enabled -and $bitmap.GetPixel($pad,$cy).A -eq 0) 'Transparent background lacks hover detection'
    foreach ($y in 0..($bitmap.Height-1)) {
        Assert-WindowCondition ($bitmap.GetPixel($pad,$y).A -eq 0) 'Shadow or rim survived full transparency'
    }
    $white = $black = 0
    foreach ($y in ([int]$card.Top)..([int]$card.Bottom-1)) {
        foreach ($x in ($cx-$radius)..($cx+$radius)) {
            $pixel = $bitmap.GetPixel($x,$y)
            if ($pixel.A -eq 255 -and $pixel.R -gt 248) { $white++ }
            if ($pixel.A -eq 255 -and $pixel.R -lt 8) { $black++ }
        }
    }
    Assert-WindowCondition ($white -gt 0 -and $black -gt 0) 'Missing white text or black stroke'
    # Simulate the pointer over an alpha-zero pixel without moving the real cursor.
    $type.GetField('_cardBoundsRect',$private).SetValue($form,[Drawing.RectangleF]::new(-50000,-50000,100000,100000))
    $type.GetMethod('OnPointerPoll',$private).Invoke($form,@($null,[EventArgs]::Empty))
    $render.Invoke($form,@($false))
    Assert-WindowCondition ((Get-OverlayField '_hovered') -and (Get-OverlayField '_toolbarBtns').Count -gt 0 -and
        $bitmap.GetPixel($pad,[int]($card.Y-12*$scale)).A -gt 200) 'Transparent toolbar unreachable'
    $grip = [Drawing.Point]::new([int]($card.Left+3*$scale),[int]$cy)
    Assert-WindowCondition ($bitmap.GetPixel($grip.X,$grip.Y).A -gt 200 -and
        $type.GetMethod('HitTestResizeEdge',$private).Invoke($form,@($grip)) -eq -1) 'Missing transparent resize handle'
    $locked = $clear.Clone()
    $locked.clickThrough = $true
    $form.UpdateConfig($locked)
    $render.Invoke($form,@($true))
    $lockedHover = $type.GetField('_lockedCardHover',$private)
    $syncPill = $type.GetMethod('SyncUnlockPill',$private)
    foreach ($entered in $true,$false,$true) {
        $lockedHover.SetValue($form,$entered)
        $syncPill.Invoke($form,@($true))
        Assert-WindowCondition ((Get-OverlayField '_unlockPill').Visible -eq $entered) 'Transparent unlock visibility mismatch'
    }
    $form.SetPresentation($true)
    Assert-WindowCondition (!$poll.Enabled) 'Hidden overlay kept a pointer timer'
    $form.SetPresentation($false)
    $form.UpdateConfig($one)
    $render.Invoke($form,@($true))
    Assert-WindowCondition (!$poll.Enabled) 'Idle pointer timer leaked after opacity change'
    # Also close the owner with a popup still open, as when the plugin unloads.
    $type.GetField('_popupClosedTick',$private).SetValue($form,0) # skip double-click debounce
    $type.GetMethod('ToggleQuickSettingsPopup',$private).Invoke($form,@())
    Assert-WindowCondition ((Get-OverlayField '_popup').Visible) 'Could not reopen settings'
    Write-Output "Inset $gap. Meeting $bounds. Normal $initial. Expanded $large."
} finally {
    $form.Dispose()
}
