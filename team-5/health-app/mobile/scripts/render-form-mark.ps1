# Rasterize the project's existing FoldGlyph vector for UIKit template tab icons.
# Source geometry: src/components/FormMark.tsx. No launcher tile/background is included.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assetDirectory = Join-Path $PSScriptRoot '../assets/forme'
foreach ($scale in 1..3) {
  $pixels = 32 * $scale
  $bitmap = [System.Drawing.Bitmap]::new($pixels, $pixels)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.ScaleTransform($scale, $scale)
  $stem = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $stem.AddBezier(25.7, 3.8, 19.2, 0.1, 14.5, 4.8, 12.5, 11.1)
  $stem.AddLine(12.5, 11.1, 8.9, 23)
  $stem.AddBezier(8.9, 23, 7.8, 26.8, 5.8, 28.3, 2.7, 26.8)
  $stem.AddBezier(2.7, 26.8, 6.6, 32.7, 11.9, 29.4, 13.8, 23.1)
  $stem.AddLine(13.8, 23.1, 17.4, 10.9)
  $stem.AddBezier(17.4, 10.9, 18.6, 6.9, 21.1, 4.1, 25.7, 3.8)
  $stem.CloseFigure()
  $fold = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $fold.AddBezier(8.3, 15.1, 13, 12.6, 17.8, 12.8, 22.3, 15.2)
  $fold.AddLine(22.3, 15.2, 20.3, 19.4)
  $fold.AddBezier(20.3, 19.4, 16, 16.9, 11.6, 16.9, 7, 19.3)
  $fold.CloseFigure()
  $brush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::Black)
  $foldBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(212, 0, 0, 0))
  $graphics.FillPath($brush, $stem)
  $graphics.FillPath($foldBrush, $fold)
  $suffix = if ($scale -eq 1) { '' } else { "@${scale}x" }
  $bitmap.Save((Join-Path $assetDirectory "form-mark$suffix.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $foldBrush.Dispose(); $brush.Dispose(); $fold.Dispose(); $stem.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
