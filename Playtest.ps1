Add-Type -AssemblyName System.Windows.Forms,System.Drawing,Microsoft.VisualBasic
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class GameKeys {
 [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][GameKeys]::SetProcessDPIAware()
$project = Read-Host "Project [Game]"
if (!$project) { $project = "Game" }
Write-Host "Ctrl+Alt+K = capture primary display. Close this window to stop."
while ($true) {
 Start-Sleep -Milliseconds 80
 if ([GameKeys]::GetAsyncKeyState(17) -ge 0 -or [GameKeys]::GetAsyncKeyState(18) -ge 0 -or [GameKeys]::GetAsyncKeyState(75) -ge 0) { continue }
 $bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds
 $bmp = [Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
 $gfx = [Drawing.Graphics]::FromImage($bmp)
 $ms = [IO.MemoryStream]::new()
 try {
  $gfx.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size)
  $title = [Microsoft.VisualBasic.Interaction]::InputBox("Note + primary screen screenshot (Win+H for voice)", "Playtest - $project")
  if (!$title.Trim()) { continue }
  $bmp.Save($ms,[Drawing.Imaging.ImageFormat]::Jpeg)
  $json = @{project=$project;op="playtest";title=$title;image=[Convert]::ToBase64String($ms.ToArray())} | ConvertTo-Json -Compress
  Invoke-RestMethod -Uri "http://127.0.0.1:47631/api" -Method Post -Headers @{Origin="http://127.0.0.1:47631"} -ContentType "application/json" -Body ([Text.Encoding]::UTF8.GetBytes($json)) | Out-Null
  [System.Media.SystemSounds]::Asterisk.Play()
 } catch { [Windows.Forms.MessageBox]::Show($_.Exception.Message) | Out-Null }
 finally { $gfx.Dispose(); $bmp.Dispose(); $ms.Dispose() }
}
