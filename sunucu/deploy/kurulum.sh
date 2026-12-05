#!/usr/bin/env bash
# Anında Maç Analizi sunucusunu kurar / günceller. Tekrar çalıştırılabilir.
# Çalıştırma:  sudo bash /home/enes/projeler/superlig-analiz/sunucu/deploy/kurulum.sh
#
# DİĞER PROGRAMLARA DOKUNMAZ: Anında Ailem (aile-sunucu, 8090), api / guncelleme siteleri olduğu gibi kalır.
# - Kendi kullanıcısı (mac-analiz), kendi klasörleri (/opt/mac-analiz, /var/lib/mac-analiz, /etc/mac-analiz)
# - Sadece 127.0.0.1:8096 dinler (dışarıya port açılmaz, güvenlik duvarına dokunulmaz)
# - Caddy: önce yedek, sadece YENİ blok eklenir, 'caddy validate' geçmezse eski hal geri konur,
#   yeniden başlatma yok, sadece 'reload'; sonra diğer sitelerin hâlâ açıldığı kontrol edilir.
# - Hiçbir dosya silinmez.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Bu betik sudo ile çalıştırılmalı."; exit 1; }

KAYNAK="$(cd "$(dirname "$0")/.." && pwd)"
HEDEF=/opt/mac-analiz
ALAN=mac.anindaustam.com.tr
PORT=8096
ENV=/etc/mac-analiz/mac.env
DIGER_SITELER="aile.anindaustam.com.tr api.anindaustam.com.tr guncelleme.anindaustam.com.tr"

[ -d "$KAYNAK/src" ] && [ -d "$KAYNAK/public" ] || { echo "HATA: $KAYNAK/src veya public bulunamadı."; exit 1; }
command -v node >/dev/null || { echo "HATA: node bulunamadı."; exit 1; }

echo "[0/8] Port $PORT boş mu?"
if ss -ltn "sport = :$PORT" | grep -q LISTEN && ! systemctl is-active --quiet mac-analiz; then
  echo "HATA: $PORT portunu başka bir program kullanıyor. Hiçbir şey değiştirilmedi."; exit 1
fi

echo "[1/8] Diğer sitelerin şu anki durumu (sonra karşılaştırılacak)"
declare -A ONCE
for s in $DIGER_SITELER; do
  # Sunucu kendi dış IP'sine ulaşamayabilir; bu yüzden Caddy'ye doğrudan (127.0.0.1:443) sorulur
  ONCE[$s]=$(curl -s -o /dev/null -m 8 -w '%{http_code}' --resolve "$s:443:127.0.0.1" "https://$s/" || true)
  echo "  $s -> ${ONCE[$s]}"
done

echo "[2/8] 'mac-analiz' sistem kullanıcısı (giriş yapamaz)"
id -u mac-analiz >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin mac-analiz

echo "[3/8] Sunucu dosyaları -> $HEDEF (sahibi root; sunucu sadece okuyabilir)"
install -d -m 755 -o root -g root "$HEDEF" "$HEDEF/src" "$HEDEF/public"
cp -rT "$KAYNAK/src" "$HEDEF/src"
cp -rT "$KAYNAK/public" "$HEDEF/public"
install -m 644 -o root -g root "$KAYNAK/package.json" "$HEDEF/package.json"
chown -R root:root "$HEDEF"
chmod -R u=rwX,go=rX "$HEDEF"

echo "[4/8] Ayar dosyası $ENV (sadece root ve mac-analiz okuyabilir)"
install -d -m 750 -o root -g mac-analiz /etc/mac-analiz
if [ ! -f "$ENV" ]; then
  install -m 640 -o root -g mac-analiz "$KAYNAK/deploy/mac.env.ornek" "$ENV"
  echo "  Yeni ayar dosyası oluşturuldu."
else
  echo "  $ENV zaten var, içindeki değerlere dokunulmadı."
fi
if ! grep -q '^SUNUCU_GIZLI=.\{32,\}' "$ENV"; then
  GIZLI=$(head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 48)
  sed -i "s/^SUNUCU_GIZLI=.*/SUNUCU_GIZLI=$GIZLI/" "$ENV"
  echo "  Sunucu gizli anahtarı üretildi."
fi
chown root:mac-analiz "$ENV"; chmod 640 "$ENV"

echo "[5/8] systemd servisi: mac-analiz"
cat > /etc/systemd/system/mac-analiz.service <<'UNIT'
[Unit]
Description=Anında Maç Analizi sunucusu
After=network-online.target
Wants=network-online.target

[Service]
User=mac-analiz
Group=mac-analiz
WorkingDirectory=/opt/mac-analiz
EnvironmentFile=/etc/mac-analiz/mac.env
Environment=NODE_NO_WARNINGS=1
ExecStart=/usr/bin/node /opt/mac-analiz/src/server.js
Restart=on-failure
RestartSec=3
StateDirectory=mac-analiz
StateDirectoryMode=0700
UMask=0077
MemoryMax=400M
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
LockPersonality=true
RestrictSUIDSGID=true
RestrictNamespaces=true
RestrictRealtime=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
SystemCallArchitectures=native
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable mac-analiz >/dev/null
systemctl restart mac-analiz   # sadece bu programın kendi servisi
sleep 3
systemctl is-active --quiet mac-analiz || { echo "HATA: mac-analiz başlamadı."; journalctl -u mac-analiz -n 25 --no-pager; exit 1; }
SAGLIK=$(curl -fsS -m 5 -H "Host: $ALAN" "http://127.0.0.1:$PORT/api/saglik") || { echo "HATA: yerel sağlık kontrolü başarısız."; exit 1; }
echo "  Yerel sağlık: $SAGLIK"
YABANCI=$(curl -s -m 5 -o /dev/null -w '%{http_code}' -H 'Host: baska.site' "http://127.0.0.1:$PORT/api/saglik")
[ "$YABANCI" = 421 ] || { echo "HATA: yabancı Host reddedilmedi ($YABANCI)."; exit 1; }
echo "  Yabancı adresle gelen istek reddediliyor (421)."

echo "[6/8] Veritabanı izinleri (klasör 700, dosyalar 600)"
chown -R mac-analiz:mac-analiz /var/lib/mac-analiz
chmod 700 /var/lib/mac-analiz
find /var/lib/mac-analiz -type f -exec chmod 600 {} +
find /var/lib/mac-analiz -type d -exec chmod 700 {} +

echo "[7/8] Caddy: $ALAN bloğu"
if grep -qE "^$ALAN[[:space:]]*\{" /etc/caddy/Caddyfile; then
  echo "  Blok zaten var, dokunulmadı."
else
  YEDEK="/etc/caddy/Caddyfile.yedek-$(date +%Y%m%d-%H%M%S)"
  cp -p /etc/caddy/Caddyfile "$YEDEK"
  echo "  Yedek: $YEDEK"
  cat >> /etc/caddy/Caddyfile <<CADDY

$ALAN {
	encode zstd gzip
	request_body {
		max_size 1MB
	}
	# Anında Maç Analizi sunucusuna yönlendirir (sadece içeride 127.0.0.1:$PORT)
	reverse_proxy 127.0.0.1:$PORT
}
CADDY
  if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
    echo "HATA: Caddy ayarı geçersiz, eski hali geri yükleniyor."
    cp -p "$YEDEK" /etc/caddy/Caddyfile
    exit 1
  fi
  systemctl reload caddy
  echo "  Caddy ayarı tazelendi (reload, yeniden başlatma yok)."
fi

echo "[8/8] Kontrol: diğer siteler hâlâ aynı mı?"
sleep 2
SORUN=0
for s in $DIGER_SITELER; do
  SONRA=$(curl -s -o /dev/null -m 8 -w '%{http_code}' --resolve "$s:443:127.0.0.1" "https://$s/" || true)
  if [ "$SONRA" = "${ONCE[$s]}" ] && [ "$SONRA" != 000 ]; then echo "  TAMAM  $s -> $SONRA (önce de ${ONCE[$s]})"
  else echo "  DİKKAT $s -> $SONRA (önce ${ONCE[$s]})"; SORUN=1; fi
done
echo "  Anında Ailem servisi: $(systemctl is-active aile-sunucu 2>/dev/null || echo bilinmiyor)"
MAC=$(curl -s -m 10 --resolve "$ALAN:443:127.0.0.1" "https://$ALAN/api/saglik" || true)
echo "  https://$ALAN/api/saglik -> ${MAC:-cevap yok (alan adı kaydı henüz yayılmamış olabilir)}"
[ "$SORUN" = 0 ] && echo "Kurulum tamam." || echo "UYARI: Bir sitenin durumu değişti, yukarıya bakın."
echo
echo "Sonraki adım: anahtarları ve e-posta parolasını yazmak için:  sudo nano $ENV"
echo "Kaydettikten sonra:  sudo systemctl restart mac-analiz"
