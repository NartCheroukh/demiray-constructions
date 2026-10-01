$ErrorActionPreference = "Continue"
$ProjectRoot = (Get-Location).Path
$TargetDir = Join-Path $ProjectRoot "public\uploads\products"
$TempPack = Join-Path $env:TEMP ("demiray_remaining_" + [guid]::NewGuid().ToString("N"))
$ZipOut = Join-Path $ProjectRoot "demiray_diger_urun_gorselleri.zip"
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
New-Item -ItemType Directory -Force -Path $TempPack | Out-Null

$Headers = @{
  "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/154 Safari/537.36"
  "Accept" = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"
}

$Items = @(

  [pscustomobject]@{ File='kereste-5x5.jpg'; Product='Kereste 5x5'; Url='https://bud-platforma.com.ua/image/cache/catalog/image/catalog/product_main/brus_50_50-1024x1024.jpg' },
  [pscustomobject]@{ File='kereste-10x10.jpg'; Product='Kereste 10x10'; Url='https://www.megateksa.com/media/catalog/product/3/3/335505_1.jpg' },
  [pscustomobject]@{ File='membran.png'; Product='Membran'; Url='https://www.rooftopshop.nl/cdn/shop/files/Bosscover-bitumen-toplaag-470k24-1020x1020.png?v=1738757634&width=1020' },
  [pscustomobject]@{ File='nem-bariyeri.jpg'; Product='Nem Bariyeri'; Url='https://www.afacerist.ro/dbp/poze_anunturi/big/costatotalcompany_1588176301.jpg' },
  [pscustomobject]@{ File='kiremit.jpg'; Product='Kiremit'; Url='https://www.proemtia.com/medium/SyncProduct/Image/kilicoglu-akdeniz-1-kiremit-palet/400' },
  [pscustomobject]@{ File='baca-tuglasi.jpg'; Product='Baca Tuğlası'; Url='https://www.demirellertugla.com/images/tugla/urun/30-luk-baca-tuglasi.jpg' },
  [pscustomobject]@{ File='tas-yunu.jpg'; Product='Taş Yünü'; Url='https://www.thermalmineralwool.com/photo/ps161388321-30_100mm_thickness_insulation_material_rock_wool_board_for_wall_insulation.jpg' },
  [pscustomobject]@{ File='eps.jpg'; Product='EPS'; Url='https://duvarmarketi.com/Resim/Minik/1500x1500_thumb_austrotherm58-10.jpg' },
  [pscustomobject]@{ File='xps.jpg'; Product='XPS'; Url='https://i.pinimg.com/originals/1b/0f/d8/1b0fd8c7f0839a750e69f6fb22b128a0.jpg' },
  [pscustomobject]@{ File='fiber-sement.jpg'; Product='Fiber Sement'; Url='https://www.kalelicati.com/uploads/products/big/10657256061672749450.jpg' },
  [pscustomobject]@{ File='sove.jpg'; Product='Söve'; Url='https://cdn03.plentymarkets.com/csse1tl3e797/item/images/10387/full/fassadenstuck-profhome-decor-484001.jpg' },
  [pscustomobject]@{ File='fuga.png'; Product='Fuga / Derz Dolgusu'; Url='https://bestkim.com.tr/wp-content/uploads/2023/02/BD-248-2.png' },
  [pscustomobject]@{ File='seramik.png'; Product='Seramik'; Url='https://www.ceramat.com.mx/EcommerceB2C/images/thumbs/1081557_019884-aureo-white-60x60-9mm-1a-144-mt2-inspiratto_625.png' },
  [pscustomobject]@{ File='kompozit.jpg'; Product='Alüminyum Kompozit Panel'; Url='https://www.jixiang-aluminumcompositepanel.com/uploads/202028906/white-color-acm-alucobond-aluminum-composite34119623873.jpg' },
  [pscustomobject]@{ File='alci-siva.jpg'; Product='Alçı Sıva'; Url='https://cdn.dsmcdn.com/ty276/product/media/images/20211224/10/15857251/344268483/1/1_org_zoom.jpg' },
  [pscustomobject]@{ File='kaba-alci.png'; Product='Kaba Alçı / Kaba Sıva'; Url='https://www.erkalemix.com.tr/upload/temp/kalemix-kaba-siva-harci-24449_w890_.png' },
  [pscustomobject]@{ File='saten-alci.jpg'; Product='Saten Alçı'; Url='https://makroyapi.com.tr/image/cache/data/saten%20alci%2030%20kg%20torba-500x500.jpg' },
  [pscustomobject]@{ File='bordex.jpg'; Product='Bordex / BoardeX'; Url='https://www.grandetr.com/images/urun/buyuk/boardex-dis-cephe-kaplama-levhasi-1.jpg' },
  [pscustomobject]@{ File='dis-cephe-boyasi.jpg'; Product='Dış Cephe Boyası'; Url='https://cdn.akakce.com/z/filli-boya/filli-nucleus-7-5-lt.jpg' },
  [pscustomobject]@{ File='pis-su.jpg'; Product='Pis Su Malzemeleri'; Url='https://www.drainagecentral.co.uk/Graphics/Product_Detail_Images/50mm_Push_Fit_Waste_Pipe_Branch_W983_Drainage_Central1.jpg' },
  [pscustomobject]@{ File='temiz-su.webp'; Product='Temiz Su Malzemeleri'; Url='https://www.asilhanmarket.com.tr/uploads/urunler/-3781.webp' },
  [pscustomobject]@{ File='altyapi-malzemeleri.jpg'; Product='Alt Yapı Malzemeleri'; Url='https://image.made-in-china.com/2f0j00AnWELhQcZous/500mm-HDPE-Corrugated-Plastic-Drainage-Pipe.jpg' },
  [pscustomobject]@{ File='elektrik-altyapi.webp'; Product='Elektrik Alt Yapı Malzemeleri'; Url='https://http2.mlstatic.com/D_NQ_NP_975826-MLB89220709916_082025-O.webp' },
  [pscustomobject]@{ File='pvc-dograma-cam.png'; Product='PVC Doğrama & Camlar'; Url='https://s.alicdn.com/%40sc04/kf/A006658623c664cb3b30c4a4cf15c58bdE/Customized-Glazing-Glass-Window-and-Door-Accessories-Pvc-Extrusions-Manufacturers-Upvc-Profile.png' },
  [pscustomobject]@{ File='aluminyum-dograma-cam.jpg'; Product='Alüminyum Doğrama & Camlar'; Url='https://tiimg.tistatic.com/fp/2/003/734/aluminium-window-124.jpg' },
  [pscustomobject]@{ File='seramik-kaplama.png'; Product='Seramik Kaplama'; Url='https://www.ceramat.com.mx/EcommerceB2C/images/thumbs/1081557_019884-aureo-white-60x60-9mm-1a-144-mt2-inspiratto_625.png' },
  [pscustomobject]@{ File='parke-kaplama.jpg'; Product='Parke Kaplama'; Url='https://www.masterhaus.bg/files/products/10/05/01/1005010590-v1.jpg' },
  [pscustomobject]@{ File='kaba-saten-kaplama.png'; Product='Kaba & Saten Kaplama'; Url='https://www.erkalemix.com.tr/upload/temp/kalemix-kaba-siva-harci-24449_w890_.png' },
  [pscustomobject]@{ File='tesisat-malzemeleri.webp'; Product='Tesisat Malzemeleri'; Url='https://www.asilhanmarket.com.tr/uploads/urunler/-3781.webp' },
  [pscustomobject]@{ File='elektrik-tesisat-malzemeleri.webp'; Product='Elektrik Tesisat Malzemeleri'; Url='https://http2.mlstatic.com/D_NQ_NP_975826-MLB89220709916_082025-O.webp' },
  [pscustomobject]@{ File='mutfak.png'; Product='Mutfak'; Url='https://goldenhomeglobal.com/cdn/shop/articles/kitchen-cabinet-companies-showroom-modern.png?v=1774946708' },
  [pscustomobject]@{ File='kapilar.png'; Product='Kapılar'; Url='https://www.armazensreis.pt/temp/JPG_cf46b14736e25079e4a80bfb2cc84373.png' },
  [pscustomobject]@{ File='dovme-celik-cekic-keskiler.jpeg'; Product='Dövme Çelik Çekiç & Keskiler'; Url='https://media.garwin.ru/images/products/6a/5d/6a5dd823-5eff-4145-a135-db49bede0d7c-w488r.jpeg' },
  [pscustomobject]@{ File='kombine-anahtar-lokma.webp'; Product='Kombine Anahtar & Lokma Takımları'; Url='https://image.made-in-china.com/2f0j00VwLTHWrYsUpO/Craft-61-PCS-CRV-Tools-Socket-Wrench-Tool-Set.webp' },
  [pscustomobject]@{ File='manyetik-su-terazisi.jpg'; Product='Manyetik Profesyonel Su Terazileri'; Url='https://shop.compass.cz/out/pictures/z2/yt-30061_1.jpg' },
  [pscustomobject]@{ File='18v-komursuz-darbeli-matkap.png'; Product='18V Kömürsüz Akülü Darbeli Matkap & Vidalama'; Url='https://osiriss.lv/image/cache/catalog/a_image/products/6/3/8/0/1/4/7ad6558fdca62d770ce11be6d34c7168/440x440-1000x1000.png' },
  [pscustomobject]@{ File='sds-max-kirici-delici.jpg'; Product='Ağır Hizmet SDS-Max Kırıcı Delici'; Url='https://etawredat.com/cdn/shop/products/GBH5-40DCE_1_1000x.jpg?v=1663945808' },
  [pscustomobject]@{ File='avuc-taslama.jpg'; Product='Elektronik Hız Ayarlı Avuç Taşlama'; Url='https://keydigital.ph/cdn/shop/files/ga4030c_76012d88-8db1-40a7-bc1c-8e05f11d1b0b.jpg?v=1721183032' },
  [pscustomobject]@{ File='agir-yuk-celik-dubel.jpg'; Product='Gömlekli Ağır Yük Çelik Dübelleri'; Url='https://media.adeo.com/mkp/2a220e3a999e7856cd34eb4e9677e25a/media.jpg?width=640' },
  [pscustomobject]@{ File='epoksi-ankraj.jpg'; Product='Epoksi Ankraj Kimyasal Dübel Kartuşu'; Url='https://sika.scene7.com/is/image/sikacs/fr-sika-anchorfix-3030-bi-corps385ml-1x1-00293838%3A1-1' },
  [pscustomobject]@{ File='88-galvaniz-civata-somun.jpg'; Product='8.8 Kalite Galvanizli Cıvata & Somun Takımları'; Url='https://image.made-in-china.com/2f0j00WLzopgKJCCbR/Steel-Structure-Supporting-Use-of-Building-Bolt-and-Nut.jpg' },
  [pscustomobject]@{ File='muhendis-bareti.jpg'; Product='Çerçeveli Havalandırmalı Mühendis Bareti'; Url='https://orderpad.interfix.co.uk/images/R0638-EVO3.jpg' },
  [pscustomobject]@{ File='s3-is-ayakkabisi.jpg'; Product='S3 SRC Kompozit Burunlu Su Geçirmez İş Ayakkabısı'; Url='https://balticworkwear.com/17162-large_default/base-be-powerful-s3-src-work-shoes.jpg' },
  [pscustomobject]@{ File='z-profil.jpg'; Product='Z Profil Galvanizli Çatı Aşığı'; Url='https://bu6.channakorn.co.th/assets/images/product/Z_Purlin/Z_Purlin-3.jpg' },
  [pscustomobject]@{ File='c-profil.webp'; Product='C Profil Galvanizli Cephe Aşığı'; Url='https://cdn1.npcdn.net/images/20201203_17ec82.webp?from=jpg&md5id=e7bb2a9a04e354411b083c574e7e1b1b&new_height=1000&new_width=1000&size=max&type=1&w=1750084689' },
  [pscustomobject]@{ File='sigma-profil.jpg'; Product='Sigma Profil Güçlendirilmiş Aşık Sistemleri'; Url='https://www.fabmann.com/uploads/202216222/roll-formed-steel-profiles12373161294.jpg' },
  [pscustomobject]@{ File='hea-heb-profilleri.jpg'; Product='HEA & HEB Geniş Başlıklı Çelik Kolon Profilleri'; Url='https://en.dehametal.com/Upload/Dosyalar/resim-jpg/hea-demirler-2752dc08-5b23-479c-9351-32d889e4b1c5.jpg' },
  [pscustomobject]@{ File='ipe-npi-profilleri.jpeg'; Product='IPE & NPI Çelik Kiriş Profilleri'; Url='https://acerosmapa.com.co/wp-content/uploads/2024/07/VIGAS-IPE-Large.jpeg' },
  [pscustomobject]@{ File='npu-u-profilleri.jpeg'; Product='NPU Çelik U-Profilleri'; Url='https://www.ostim.org.tr/content/images/thumbs/32566_npu-profiller.jpeg' },
  [pscustomobject]@{ File='siyah-dkp-sac.jpg'; Product='Siyah & DKP Sıcak Haddelenmiş Saclar'; Url='https://acdn.mitiendanube.com/stores/383/963/products/chapa-negra-laminada-caliente-021-ea0b5e2fe26f8b3ad516649084415798-1024-1024.jpg' },
  [pscustomobject]@{ File='galvanizli-duz-sac.jpg'; Product='Sıcak Daldırma Galvanizli Düz Sac Levhalar'; Url='https://www.hurdapazari.com/upload/productsImage/1000x1000/119652845_700346210687283_1122729027459751571_n.jpg' },
  [pscustomobject]@{ File='gozyasi-baklavali-sac.webp'; Product='Gözyaşı & Baklavalı Kaydırmaz Çelik Saclar'; Url='https://image.made-in-china.com/2f0j00drkbfuvGqRpY/Customized-10mm-Thickness-Embossing-Metal-Checkered-Mild-Steel-Sheet-Chequered-Diamond-Plate.webp' },
  [pscustomobject]@{ File='q188-q335-celik-hasir.png'; Product='Q188 - Q335 Donatılı Çelik Hasırlar'; Url='https://ueeshop.ly200-cdn.com/u_file/UPAF/UPAF822/2012/products/18/be1157a8ed.png' }
)

$ok = @()
$failed = @()

foreach ($item in $Items) {
    $dest = Join-Path $TargetDir $item.File
    Write-Host ("[INDIRILIYOR] " + $item.Product + " -> " + $item.File)

    $success = $false
    try {
        Invoke-WebRequest -Uri $item.Url -OutFile $dest -Headers $Headers -MaximumRedirection 10 -TimeoutSec 45
        if ((Test-Path $dest) -and ((Get-Item $dest).Length -gt 1024)) {
            $success = $true
        }
    } catch {
        Write-Host ("Invoke-WebRequest hata: " + $_.Exception.Message)
    }

    if (-not $success) {
        try {
            if (Test-Path $dest) { Remove-Item $dest -Force -ErrorAction SilentlyContinue }
            & curl.exe -L --fail --retry 2 --connect-timeout 15 --max-time 60 `
              -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/154 Safari/537.36" `
              -o $dest $item.Url | Out-Null
            if ((Test-Path $dest) -and ((Get-Item $dest).Length -gt 1024)) {
                $success = $true
            }
        } catch {
            Write-Host ("curl hata: " + $_.Exception.Message)
        }
    }

    if ($success) {
        Copy-Item $dest (Join-Path $TempPack $item.File) -Force
        $ok += $item
        Write-Host ("[OK] " + $item.File) -ForegroundColor Green
    } else {
        if (Test-Path $dest) { Remove-Item $dest -Force -ErrorAction SilentlyContinue }
        $failed += $item
        Write-Host ("[BASARISIZ] " + $item.File) -ForegroundColor Red
    }
}

$report = Join-Path $ProjectRoot "demiray_gorsel_indirme_raporu.txt"
"DEMIRAY URUN GORSEL INDIRME RAPORU" | Set-Content $report -Encoding UTF8
("Basarili: " + $ok.Count) | Add-Content $report -Encoding UTF8
("Basarisiz: " + $failed.Count) | Add-Content $report -Encoding UTF8
"" | Add-Content $report -Encoding UTF8
"Basarisiz dosyalar:" | Add-Content $report -Encoding UTF8
foreach ($x in $failed) {
    ($x.File + " | " + $x.Product + " | " + $x.Url) | Add-Content $report -Encoding UTF8
}

if (Test-Path $ZipOut) { Remove-Item $ZipOut -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($TempPack, $ZipOut)
Remove-Item $TempPack -Recurse -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host ("TAMAMLANDI. Basarili: " + $ok.Count + " / " + $Items.Count) -ForegroundColor Cyan
Write-Host ("Gorseller: " + $TargetDir)
Write-Host ("ZIP: " + $ZipOut)
Write-Host ("Rapor: " + $report)
Write-Host ""
Write-Host "Not: Bazi siteler hotlink/otomatik indirmeyi engelleyebilir. Basarisiz olanlar raporda listelenir."
