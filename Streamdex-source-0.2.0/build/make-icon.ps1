# Generates build/icon.ico (multi-size) and build/icon.png for Streamdex.
# Run from PowerShell: powershell -ExecutionPolicy Bypass -File build/make-icon.ps1
Add-Type -AssemblyName System.Drawing

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$sizes = @(256, 128, 64, 48, 32, 24, 16)
$pngs = @{}

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

foreach ($s in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $pad = [Math]::Max(1.0, $s * 0.045)
  $tile = New-RoundedPath $pad $pad ($s - 2 * $pad) ($s - 2 * $pad) ($s * 0.23)
  $rect = New-Object System.Drawing.RectangleF $pad, $pad, ($s - 2 * $pad), ($s - 2 * $pad)
  $bg = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, [System.Drawing.Color]::FromArgb(255, 26, 24, 30), [System.Drawing.Color]::FromArgb(255, 5, 5, 8), [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
  $g.FillPath($bg, $tile)

  # soft top highlight
  $hiRect = New-Object System.Drawing.RectangleF $pad, $pad, ($s - 2 * $pad), ($s * 0.42)
  $hi = [System.Drawing.Drawing2D.LinearGradientBrush]::new($hiRect, [System.Drawing.Color]::FromArgb(26, 255, 255, 255), [System.Drawing.Color]::FromArgb(0, 255, 255, 255), [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
  $g.FillPath($hi, $tile)

  # red play disc
  $cx = $s / 2; $cy = $s / 2; $r = $s * 0.335
  $disc = New-Object System.Drawing.RectangleF ($cx - $r), ($cy - $r), (2 * $r), (2 * $r)
  $red = [System.Drawing.Drawing2D.LinearGradientBrush]::new($disc, [System.Drawing.Color]::FromArgb(255, 255, 61, 76), [System.Drawing.Color]::FromArgb(255, 190, 8, 22), [System.Drawing.Drawing2D.LinearGradientMode]::ForwardDiagonal)
  $g.FillEllipse($red, $disc)

  # white play triangle, optically centred
  $tx = $cx - $s * 0.105
  $ty = $cy - $s * 0.155
  $pts = @(
    (New-Object System.Drawing.PointF ($tx), ($ty)),
    (New-Object System.Drawing.PointF ($tx + $s * 0.245), ($cy)),
    (New-Object System.Drawing.PointF ($tx), ($ty + $s * 0.31))
  )
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 255, 255))
  $g.FillPolygon($white, $pts)

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $out = Join-Path $here ("icon-{0}.png" -f $s)
  [System.IO.File]::WriteAllBytes($out, $bytes)
  $pngs[$s] = $bytes
  if ($s -eq 256) { [System.IO.File]::WriteAllBytes((Join-Path $here 'icon.png'), $bytes) }

  $ms.Dispose(); $white.Dispose(); $red.Dispose(); $hi.Dispose(); $bg.Dispose(); $tile.Dispose(); $g.Dispose(); $bmp.Dispose()
  Remove-Item $out -ErrorAction SilentlyContinue
}

$count = $sizes.Count
$dir = New-Object byte[] (6 + 16 * $count)
[BitConverter]::GetBytes([UInt16]0).CopyTo($dir, 0)
[BitConverter]::GetBytes([UInt16]1).CopyTo($dir, 2)
[BitConverter]::GetBytes([UInt16]$count).CopyTo($dir, 4)
$offset = $dir.Length
$data = New-Object System.Collections.Generic.List[byte]
for ($i = 0; $i -lt $count; $i++) {
  $s = $sizes[$i]
  $buf = $pngs[$s]
  $e = 6 + 16 * $i
  $dir[$e] = if ($s -ge 256) { 0 } else { [byte]$s }
  $dir[$e + 1] = if ($s -ge 256) { 0 } else { [byte]$s }
  $dir[$e + 2] = 0
  $dir[$e + 3] = 0
  [BitConverter]::GetBytes([UInt16]1).CopyTo($dir, $e + 4)
  [BitConverter]::GetBytes([UInt16]32).CopyTo($dir, $e + 6)
  [BitConverter]::GetBytes([UInt32]$buf.Length).CopyTo($dir, $e + 8)
  [BitConverter]::GetBytes([UInt32]$offset).CopyTo($dir, $e + 12)
  $offset += $buf.Length
  $data.AddRange($buf)
}
$ico = New-Object byte[] ($dir.Length + $data.Count)
$dir.CopyTo($ico, 0)
$data.CopyTo($ico, $dir.Length)
[System.IO.File]::WriteAllBytes((Join-Path $here 'icon.ico'), $ico)
Write-Host "Wrote build/icon.ico and build/icon.png"
