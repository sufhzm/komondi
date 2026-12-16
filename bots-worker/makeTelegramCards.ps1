# Generates branded product cards (PNG) for Telegram posts that have no usable
# media. Reads bots-worker/products-export.json (see exportProducts.ts) and
# writes assets/telegram-cards/<productId>.png using WPF (proper Arabic shaping).
param(
  [string]$InFile = "D:\KOMONDI\bots-worker\products-export.json",
  [string]$OutDir = "D:\KOMONDI\assets\telegram-cards"
)

Add-Type -AssemblyName PresentationCore, PresentationFramework, WindowsBase
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$products = Get-Content -Raw -Encoding UTF8 $InFile | ConvertFrom-Json
$fontFamily = New-Object System.Windows.Media.FontFamily('Segoe UI')
$boldFace = New-Object System.Windows.Media.Typeface($fontFamily)
$regularFace = New-Object System.Windows.Media.Typeface($fontFamily)

foreach ($p in $products) {
  $w = 1080; $h = 1080
  $visual = New-Object System.Windows.Media.DrawingVisual
  $dc = $visual.RenderOpen()

  # Background
  $bg = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromRgb(13, 20, 32))
  $dc.DrawRectangle($bg, $null, (New-Object System.Windows.Rect(0, 0, $w, $h)))

  # Top accent bar
  $cyan = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromRgb(37, 244, 238))
  $pink = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromRgb(254, 44, 85))
  $white = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromRgb(255, 255, 255))
  $muted = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromRgb(160, 174, 192))
  $dc.DrawRectangle($cyan, $null, (New-Object System.Windows.Rect(0, 0, $w, 12)))
  $dc.DrawRectangle($pink, $null, (New-Object System.Windows.Rect(0, 12, $w, 6)))

  # Brand
  $brand = New-Object System.Windows.Media.FormattedText(
    'Komondi',
    [System.Globalization.CultureInfo]::InvariantCulture,
    [System.Windows.FlowDirection]::LeftToRight,
    $boldFace,
    64,
    $pink,
    1.0
  )
  $dc.DrawText($brand, (New-Object System.Windows.Point(60, 60)))

  # Title (Arabic, RTL)
  $titleFace = $boldFace
  $title = New-Object System.Windows.Media.FormattedText(
    $p.title,
    (New-Object System.Globalization.CultureInfo('ar')),
    [System.Windows.FlowDirection]::RightToLeft,
    $titleFace,
    76,
    $white,
    1.0
  )
  $title.MaxTextWidth = $w - 120
  $title.Trimming = [System.Windows.TextTrimming]::CharacterEllipsis
  $title.MaxLineCount = 5
  $dc.DrawText($title, (New-Object System.Windows.Point(60, 240)))

  # Price box
  $priceY = [double](240 + $title.Height + 80)
  $boxW = [double]($w - 120)
  $panel = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromArgb(255, 28, 39, 57))
  $dc.DrawRoundedRectangle($panel, $null, (New-Object System.Windows.Rect(60, $priceY, $boxW, 180)), 24, 24)

  $priceText = ('{0:N0} {1}' -f [double]$p.price, $p.currency)
  $price = New-Object System.Windows.Media.FormattedText(
    $priceText,
    (New-Object System.Globalization.CultureInfo('ar')),
    [System.Windows.FlowDirection]::RightToLeft,
    $titleFace,
    96,
    $cyan,
    1.0
  )
  $pw = [double]$price.Width; $dc.DrawText($price, (New-Object System.Windows.Point(([double](60 + ($w - 120 - $pw) / 2)), ($priceY + 20))))

  if ($p.oldPrice -and [double]$p.oldPrice -gt [double]$p.price) {
    $old = New-Object System.Windows.Media.FormattedText(
      ('{0:N0} {1}' -f [double]$p.oldPrice, $p.currency),
      (New-Object System.Globalization.CultureInfo('ar')),
      [System.Windows.FlowDirection]::RightToLeft,
      $titleFace,
      40,
      $muted,
      1.0
    )
    $ow = [double]$old.Width; $dc.DrawText($old, (New-Object System.Windows.Point(([double](60 + ($w - 120 - $ow) / 2)), ($priceY + 130))))
  }

  # Footer
  $footer = New-Object System.Windows.Media.FormattedText(
    'الدفع عند الاستلام - التوصيل لجميع مدن المغرب',
    (New-Object System.Globalization.CultureInfo('ar')),
    [System.Windows.FlowDirection]::RightToLeft,
    $regularFace,
    40,
    $white,
    1.0
  )
  $fw = [double]$footer.Width; $dc.DrawText($footer, (New-Object System.Windows.Point(([double](($w - $fw) / 2)), ($h - 120))))
  $dc.Close()

  $rtb = New-Object System.Windows.Media.Imaging.RenderTargetBitmap($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
  $rtb.Render($visual)
  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($rtb))
  $outFile = Join-Path $OutDir ($p.id + '.png')
  $stream = [System.IO.File]::Create($outFile)
  $encoder.Save($stream)
  $stream.Close()
  Write-Output ("card: " + $outFile)
}

