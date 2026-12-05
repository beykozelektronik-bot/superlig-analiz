"""Futbol topu ve grafik cizgili ikon ve acilis gorseli uretir (GitHub Actions'ta calisir, Pillow gerekir).

kullanim: python tools/ikon.py android|windows
"""
import math
import os
import sys

from PIL import Image, ImageDraw

BRAND = (27, 58, 107, 255)   # #1B3A6B
NAVY_BG = "#0B1628"
ORANGE = (247, 132, 30, 255) # #F7841E


def ikon(boyut=1024):
    scale = 4
    b = boyut * scale
    im = Image.new("RGBA", (b, b), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)

    corner_radius = int((b / 5))
    draw.rounded_rectangle((0, 0, b - 1, b - 1), corner_radius, fill=BRAND)
    
    # --- FUTBOL TOPU ---
    ball_radius = int(b * 0.23)
    ball_center = (int(b * 0.36), int(b * 0.66))
    
    mask = Image.new("L", (b, b), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.ellipse(
        (
            ball_center[0] - ball_radius,
            ball_center[1] - ball_radius,
            ball_center[0] + ball_radius,
            ball_center[1] + ball_radius
        ),
        fill=255
    )

    ball_layer = Image.new("RGBA", (b, b), (0, 0, 0, 0))
    ball_draw = ImageDraw.Draw(ball_layer)
    
    ball_draw.ellipse(
        (
            ball_center[0] - ball_radius,
            ball_center[1] - ball_radius,
            ball_center[0] + ball_radius,
            ball_center[1] + ball_radius
        ),
        fill=(255, 255, 255, 255)
    )

    pentagon_radius = int(ball_radius * 0.35)
    pentagon_points = []
    for i in range(5):
        angle = math.radians(i * 72 - 18)
        px = ball_center[0] + pentagon_radius * math.cos(angle)
        py = ball_center[1] + pentagon_radius * math.sin(angle)
        pentagon_points.append((px, py))
    ball_draw.polygon(pentagon_points, fill=BRAND)

    stitch_width = int(b * 0.018)
    for i in range(5):
        angle = math.radians(i * 72 - 18)
        x1 = ball_center[0] + pentagon_radius * math.cos(angle)
        y1 = ball_center[1] + pentagon_radius * math.sin(angle)
        x2 = ball_center[0] + ball_radius * math.cos(angle)
        y2 = ball_center[1] + ball_radius * math.sin(angle)
        ball_draw.line([(x1, y1), (x2, y2)], fill=BRAND, width=stitch_width)

    for i in range(5):
        angle = math.radians(i * 72)
        cx = ball_center[0] + (ball_radius * 0.85) * math.cos(angle)
        cy = ball_center[1] + (ball_radius * 0.85) * math.sin(angle)
        part_pts = []
        for j in range(5):
            p_angle = math.radians(j * 72 - 18)
            px = cx + (pentagon_radius * 0.6) * math.cos(p_angle)
            py = cy + (pentagon_radius * 0.6) * math.sin(p_angle)
            part_pts.append((px, py))
        ball_draw.polygon(part_pts, fill=BRAND)

    ball_layer.putalpha(Image.composite(mask, Image.new("L", (b, b), 0), mask))
    im.alpha_composite(ball_layer)

    # --- TURUNCU GRAFİK VE SÜTUNLAR ---
    line_layer = Image.new("RGBA", (b, b), (0, 0, 0, 0))
    line_draw = ImageDraw.Draw(line_layer)

    # Sağda yükselen 3 turuncu sütun
    sutunlar = [
        (int(b * 0.64), int(b * 0.70), int(b * 0.70)),
        (int(b * 0.73), int(b * 0.58), int(b * 0.79)),
        (int(b * 0.82), int(b * 0.46), int(b * 0.88))
    ]
    alt_y = int(b * 0.86)
    for x_bas, ust_y, x_bit in sutunlar:
        line_draw.rectangle([x_bas, ust_y, x_bit, alt_y], fill=ORANGE)

    # Grafik noktaları (Topa değmeyen, üstünde ve sağında kalan)
    points = [
        (int(b * 0.13), int(b * 0.38)),
        (int(b * 0.34), int(b * 0.24)),
        (int(b * 0.52), int(b * 0.36)),
        (int(b * 0.82), int(b * 0.18))
    ]

    line_width = int(b * 0.065)
    dot_radius = int(b * 0.045)

    for i in range(len(points) - 1):
        line_draw.line([points[i], points[i+1]], fill=ORANGE, width=line_width, joint="curve")

    for pt in points:
        line_draw.ellipse(
            (
                pt[0] - dot_radius,
                pt[1] - dot_radius,
                pt[0] + dot_radius,
                pt[1] + dot_radius
            ),
            fill=ORANGE
        )

    last_pt = points[-1]
    prev_pt = points[-2]
    angle_end = math.atan2(last_pt[1] - prev_pt[1], last_pt[0] - prev_pt[0])
    
    arrow_len = int(b * 0.11)
    arrow_angle = math.radians(30)
    
    tip_pt = (
        last_pt[0] + arrow_len * math.cos(angle_end),
        last_pt[1] + arrow_len * math.sin(angle_end)
    )
    p1 = (
        tip_pt[0] - arrow_len * 0.8 * math.cos(angle_end - arrow_angle),
        tip_pt[1] - arrow_len * 0.8 * math.sin(angle_end - arrow_angle)
    )
    p2 = (
        tip_pt[0] - arrow_len * 0.8 * math.cos(angle_end + arrow_angle),
        tip_pt[1] - arrow_len * 0.8 * math.sin(angle_end + arrow_angle)
    )
    line_draw.polygon([tip_pt, p1, p2], fill=ORANGE)

    im.alpha_composite(line_layer)

    return im.resize((boyut, boyut), Image.LANCZOS)


def yaz(yol, metin):
    os.makedirs(os.path.dirname(yol), exist_ok=True)
    with open(yol, "w", encoding="utf-8") as d:
        d.write(metin)


def android():
    res = "android/app/src/main/res"
    buyuk = ikon()
    for ad, b in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        buyuk.resize((b, b), Image.LANCZOS).save(f"{res}/mipmap-{ad}/ic_launcher.png")
    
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

# <a href="https://anindaustam.com.tr">Anında Yazılım tarafından yapılmıştır</a>
