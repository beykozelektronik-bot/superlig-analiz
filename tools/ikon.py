"""Logodaki ev+usta figurunden ikon ve acilis gorseli uretir (GitHub Actions'ta calisir, Pillow gerekir).

kullanim: python tools/ikon.py android|windows
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

BRAND = (27, 58, 107, 255)   # #1B3A6B
NAVY_BG = "#0B1628"


def figur():
    logo = Image.open("assets/anindaustam-logo.png").convert("RGBA")
    zemin = Image.new("RGBA", logo.size, "white")
    zemin.alpha_composite(logo)
    w, h = logo.size
    # sol bolum: ev + usta; yazi ve alt cizgi cokgenle silinir
    f = zemin.crop((0, 0, int(w * 0.38), h)).convert("RGB")
    sil = [(0.332, 0.45), (0.40, 0.45), (0.40, 1.0), (0.275, 1.0), (0.275, 0.92)]
    ImageDraw.Draw(f).polygon([(x * w, y * h) for x, y in sil], fill="white")
    # buyut, gurultuyu temizle, duz renklere ayir (turuncu / beyaz / saydam)
    f = f.resize((f.width * 3, f.height * 3), Image.BICUBIC).filter(ImageFilter.MedianFilter(5))
    sonuc = Image.new("RGBA", f.size, (0, 0, 0, 0))
    giris, cikis = f.load(), sonuc.load()
    for y in range(f.height):
        for x in range(f.width):
            r, g, b = giris[x, y]
            if r > 170 and r - b > 90:
                cikis[x, y] = (247, 132, 30, 255)
            elif (r * 3 + g * 6 + b) // 10 < 140:
                cikis[x, y] = (255, 255, 255, 255)
    return sonuc.crop(sonuc.getbbox())


def ikon(boyut=1024):
    im = Image.new("RGBA", (boyut, boyut), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, boyut - 1, boyut - 1), boyut // 5, fill=BRAND)
    f = figur()
    k = boyut * 0.82 / max(f.size)
    f = f.resize((round(f.width * k), round(f.height * k)), Image.LANCZOS)
    im.alpha_composite(f, ((boyut - f.width) // 2, (boyut - f.height) // 2))
    return im


def yaz(yol, metin):
    os.makedirs(os.path.dirname(yol), exist_ok=True)
    with open(yol, "w", encoding="utf-8") as d:
        d.write(metin)


def android():
    res = "android/app/src/main/res"
    buyuk = ikon()
    for ad, b in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        buyuk.resize((b, b), Image.LANCZOS).save(f"{res}/mipmap-{ad}/ic_launcher.png")
    # acilis: beyaz kart icinde logo
    logo = Image.open("assets/anindaustam-logo.png").convert("RGBA")
    logo = logo.resize((640, round(640 * logo.height / logo.width)), Image.LANCZOS)
    kart = Image.new("RGBA", (720, 260), (0, 0, 0, 0))
    ImageDraw.Draw(kart).rounded_rectangle((0, 0, 719, 259), 40, fill="white")
    kart.alpha_composite(logo, (40, (260 - logo.height) // 2))
    os.makedirs(f"{res}/drawable-xxhdpi", exist_ok=True)
    kart.save(f"{res}/drawable-xxhdpi/splash_card.png")
    zemin = f"""<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item><shape><solid android:color="{NAVY_BG}"/></shape></item>
    <item><bitmap android:gravity="center" android:src="@drawable/splash_card"/></item>
</layer-list>
"""
    for klasor in ("drawable", "drawable-v21"):
        yaz(f"{res}/{klasor}/launch_background.xml", zemin)
    # Android 12+ sistem acilisi genis logo gosteremez: lacivert zemin + ikon
    v31 = f"""<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="LaunchTheme" parent="@android:style/Theme.Black.NoTitleBar">
        <item name="android:windowSplashScreenBackground">{NAVY_BG}</item>
        <item name="android:windowBackground">@drawable/launch_background</item>
    </style>
</resources>
"""
    for klasor in ("values-v31", "values-night-v31"):
        yaz(f"{res}/{klasor}/styles.xml", v31)


def windows():
    ikon(256).save("windows/runner/resources/app_icon.ico",
                   sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])


if __name__ == "__main__":
    hedef = sys.argv[1]
    {"android": android, "windows": windows}[hedef]()
    ikon(512).save("ikon-onizleme.png")
