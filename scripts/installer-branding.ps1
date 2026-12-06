$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
function New-BrandBitmap([string]$name,[int]$w,[int]$h,[bool]$sidebar) {
  $bmp=[System.Drawing.Bitmap]::new($w,$h,[System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g=[System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint=[System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $rect=[System.Drawing.Rectangle]::new(0,0,$w,$h)
  $gradient=[System.Drawing.Drawing2D.LinearGradientBrush]::new($rect,[System.Drawing.Color]::FromArgb(205,0,100),[System.Drawing.Color]::FromArgb(255,125,38),55.0)
  $g.FillRectangle($gradient,$rect)
  $white=[System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
  $font=[System.Drawing.Font]::new('Segoe UI Light',$(if($sidebar){30}else{19}),[System.Drawing.FontStyle]::Regular,[System.Drawing.GraphicsUnit]::Pixel)
  $small=[System.Drawing.Font]::new('Segoe UI',11,[System.Drawing.FontStyle]::Regular,[System.Drawing.GraphicsUnit]::Pixel)
  if($sidebar){
    $pen=[System.Drawing.Pen]::new([System.Drawing.Color]::White,6)
    $g.DrawLines($pen,[System.Drawing.Point[]]@([System.Drawing.Point]::new(49,86),[System.Drawing.Point]::new(115,86),[System.Drawing.Point]::new(49,151),[System.Drawing.Point]::new(115,151)))
    $g.DrawString('ZHD2',$font,$white,35,173)
    $g.DrawString('M E D I A  P L A Y E R',$small,$white,17,211)
    $g.DrawString('Rediscover your music.',$small,$white,16,279)
    $pen.Dispose()
  } else {
    $g.DrawString('ZHD2',$font,$white,7,4)
    $g.DrawString('MEDIA PLAYER',$small,$white,8,30)
  }
  $bmp.Save((Join-Path $PWD "electron/$name"),[System.Drawing.Imaging.ImageFormat]::Bmp)
  $small.Dispose();$font.Dispose();$white.Dispose();$gradient.Dispose();$g.Dispose();$bmp.Dispose()
}
New-BrandBitmap 'installer-sidebar.bmp' 164 314 $true
New-BrandBitmap 'installer-header.bmp' 150 57 $false
