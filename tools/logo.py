"""assets/aninda-ustam-logo.jpg -> assets/anindaustam-logo.png (kirli beyaz zemin saydam yapilir; Pillow gerekir)."""
from PIL import Image

im = Image.open("assets/aninda-ustam-logo.jpg").convert("RGBA")
im = im.crop((8, 8, im.width - 8, 428))  # kenardaki gri gecis atilir
px = im.load()
for y in range(im.height):
    for x in range(im.width):
        r, g, b, _ = px[x, y]
        acik, fark = min(r, g, b), max(r, g, b) - min(r, g, b)
        if acik >= 212 and fark < 24:
            px[x, y] = (255, 255, 255, 0)
        elif acik > 180 and fark < 24:
            px[x, y] = (r, g, b, int(255 * (212 - acik) / 32))
kutu = im.getchannel("A").point(lambda a: 255 if a > 60 else 0).getbbox()
im = im.crop(kutu)
im.save("assets/anindaustam-logo.png", optimize=True)
print(im.size)
