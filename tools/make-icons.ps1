Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Drawing
$root = 'D:\SIP FINAL PROJECT\PromptVeil-Website\PromptVeil-Final-Version'
$logo = Join-Path $root 'public\pv-logo.png'
$dst = Join-Path $root 'products\browser-guard\browser\extension\src\icons'
Copy-Item (Join-Path $dst 'icon-128.png') (Join-Path $dst 'logo-128.png') -Force

foreach ($size in 16, 32, 48, 128) {
  $tile = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($tile)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $r = [math]::Round($size * 0.22)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $size - 1
  $path.AddArc(0, 0, $r, $r, 180, 90)
  $path.AddArc($d - $r, 0, $r, $r, 270, 90)
  $path.AddArc($d - $r, $d - $r, $r, $r, 0, 90)
  $path.AddArc(0, $d - $r, $r, $r, 90, 90)
  $path.CloseFigure()
  $g.FillPath([System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 244, 243, 239)), $path)
  $pad = [math]::Round($size * 0.06)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
  $src = [System.Drawing.Image]::FromFile($logo)
  $iw = $size - 2 * $pad
  $g.DrawImage($src, $pad, $pad, $iw, $iw)
  $g.Dispose()
  $path.Dispose()
  $tile.Save((Join-Path $dst "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $c = $tile.GetPixel(0, 0)
  $in = $tile.GetPixel([math]::Floor($size / 2), [math]::Floor($size / 2))
  $lum = 0.2126*$in.R + 0.7152*$in.G + 0.0722*$in.B
  "icon-$size tile: cornerAlpha=$($c.A) markLum=$([math]::Round($lum,1))"
  $tile.Dispose()
  $src.Dispose()
}
