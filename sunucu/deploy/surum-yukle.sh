#!/usr/bin/env bash
set -euo pipefail

# Root kontrolü
if [ "$EUID" -ne 0 ]; then
    echo "Hata: Bu betik root yetkileriyle çalıştırılmalıdır. Lütfen 'sudo' kullanın." >&2
    exit 1
fi

NOTLAR="${1:-Yeni sürüm hazır.}"
KAYNAK=$(cd "$(dirname "$0")/../.." && pwd)
PUBSPEC="$KAYNAK/pubspec.yaml"

if [ ! -f "$PUBSPEC" ]; then
    echo "Hata: pubspec.yaml dosyası bulunamadı: $PUBSPEC" >&2
    exit 1
fi

VERSION_LINE=$(grep '^version:' "$PUBSPEC" || true)
if [ -z "$VERSION_LINE" ]; then
    echo "Hata: pubspec.yaml içinde 'version:' satırı bulunamadı." >&2
    exit 1
fi

RAW_VERSION=$(echo "$VERSION_LINE" | sed 's/version:[[:space:]]*//' | tr -d '[:space:]')
SURUM=$(echo "$RAW_VERSION" | cut -d'+' -f1)
KOD=$(echo "$RAW_VERSION" | cut -d'+' -f2)

if [ -z "$SURUM" ] || [ -z "$KOD" ]; then
    echo "Hata: Sürüm veya yapı numarası (code) çözümlenemedi." >&2
    exit 1
fi

DIZIN="/var/lib/mac-analiz/surumler"
YEDEK="$DIZIN/yedek"

install -d -m 750 -o mac-analiz -g mac-analiz "$DIZIN"
install -d -m 750 -o mac-analiz -g mac-analiz "$YEDEK"

TARIH=$(date +%Y%m%d_%H%M%S)

islem_yap() {
    local dosya="$1"
    local url="https://github.com/beykozelektronik-bot/superlig-analiz/releases/download/son/$dosya"
    local yeni_dosya="$DIZIN/$dosya.yeni"
    local hedef_dosya="$DIZIN/$dosya"

    echo "İndiriliyor: $dosya"
    curl -fL --retry 3 -m 600 -o "$yeni_dosya" "$url"

    if [ ! -f "$yeni_dosya" ]; then
        echo "Hata: $dosya indirilemedi." >&2
        exit 1
    fi

    # İlk iki bayt ZIP (PK) kontrolü (APK ve ZIP formatları PK ile başlar)
    local magic
    magic=$(head -c 2 "$yeni_dosya" | xxd -p 2>/dev/null || od -An -tx1 -N2 "$yeni_dosya" | head -n 1 | tr -d ' \n')
    if [ "$magic" != "504b" ] && [ "$magic" != "504B" ]; then
        echo "Hata: $dosya geçerli bir arşiv dosyası değil (PK imzası bulunamadı)." >&2
        rm -f "$yeni_dosya"
        exit 1
    fi

    local boyut
    boyut=$(stat -f%z "$yeni_dosya" 2>/dev/null || stat -c%s "$yeni_dosya" 2>/dev/null)
    if [ "$boyut" -lt 1000000 ]; then
        echo "Hata: $dosya boyutu çok küçük ($boyut bayt)." >&2
        rm -f "$yeni_dosya"
        exit 1
    fi

    if [ -f "$hedef_dosya" ]; then
        local uzanti="${dosya##*.}"
        local ad="${dosya%.*}"
        cp -p "$hedef_dosya" "$YEDEK/${ad}-${TARIH}.${uzanti}"
    fi

    mv -f "$yeni_dosya" "$hedef_dosya"
    chown mac-analiz:mac-analiz "$hedef_dosya"
    chmod 640 "$hedef_dosya"
}

islem_yap "aninda-mac-analizi.apk"
islem_yap "aninda-mac-analizi-windows.zip"

APK_SHA=$(sha256sum "$DIZIN/aninda-mac-analizi.apk" | awk '{print $1}')
ZIP_SHA=$(sha256sum "$DIZIN/aninda-mac-analizi-windows.zip" | awk '{print $1}')

SURUM_JSON="$DIZIN/surum.json"
SURUM_JSON_YENI="$DIZIN/surum.json.yeni"

node -e '
const fs = require("fs");
const [,, surum, kod, apkDosya, apkSha, zipDosya, zipSha, notlar] = process.argv;

const data = {
  android: {
    surum: surum,
    kod: parseInt(kod, 10),
    dosya: apkDosya,
    sha256: apkSha,
    notlar: notlar
  },
  windows: {
    surum: surum,
    kod: parseInt(kod, 10),
    dosya: zipDosya,
    sha256: zipSha,
    notlar: notlar
  }
};

fs.writeFileSync(process.argv[9], JSON.stringify(data, null, 2));
' "$SURUMEN" "$SURUM" "$KOD" "aninda-mac-analizi.apk" "$APK_SHA" "aninda-mac-analizi-windows.zip" "$ZIP_SHA" "$NOTLAR" "$SURUM_JSON_YENI"

chown mac-analiz:mac-analiz "$SURUM_JSON_YENI"
chmod 640 "$SURUM_JSON_YENI"
mv -f "$SURUM_JSON_YENI" "$SURUM_JSON"

echo "Güncelleme başarıyla tamamlandı."
curl -s --resolve mac.anindaustam.com.tr:443:127.0.0.1 https://mac.anindaustam.com.tr/api/surum?platform=android
echo ""
