#!/bin/bash
# kullanim: bash tools/yap.sh dosya "baglam dosyalari" "ek gorev"
cd "$(dirname "$0")/.." || exit 1
a=(--baglam PLAN2.md); for c in $2; do a+=(--baglam "$c"); done
echo "== $1"
python3 ~/.claude/skills/usta/usta.py yap --dosya "$1" --gorev "PLAN2.md sözleşmesine birebir uyarak $1 dosyasının TAMAMINI yaz/güncelle. Flutter güncel kararlı sürüm, derleme hatasız olsun. CrossAxisAlignment ve FontWeight.w800 gibi gerçek adları kullan. $3" "${a[@]}" 2>&1 | tail -n 4
echo "kod=${PIPESTATUS[0]}"
