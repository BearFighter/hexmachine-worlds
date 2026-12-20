# Copy the war room's Quaternius models (CC0) into public/hall, with their textures as 1k WebP.
# Usage: py -I tools/hall/prep_hall.py public/hall <SmallFlame01_16x4.tga> <folder with dark_wood_*_2k.jpg>
import json, os, shutil, sys
from PIL import Image
OUT = sys.argv[1]
FL = sys.argv[2]  # flame sheet tga
WOOD = sys.argv[3]  # dir with dark_wood jpgs
P = r'F:/Game Assets/Quaternius/Fantasy/Fantasy Props MegaKit[Source]/Exports/glTF/'
PB = r'F:/Game Assets/Quaternius/Fantasy/Fantasy Props MegaKit[Source]/Blends/'
V = r'F:/Game Assets/Quaternius/Fantasy/Medieval Village MegaKit[Source]/glTF/'
props = 'BookGroup_Medium_1 BookGroup_Medium_2 BookGroup_Medium_3 BookGroup_Small_1 BookGroup_Small_2 Book_Stack_1 Torch_Metal Bookcase_2 WeaponStand Barrel Crate_Wooden Chest_Wood Banner_Vertical_1 Banner_Vertical_2 Shield_Metal Shield_Wooden CandleStick_Stand Desk Book_Open Scroll_1 Parchment Chair_1'.split()
village = 'Wall_UnevenBrick_Straight Wall_UnevenBrick_Window_Wide_Round Floor_UnevenBrick Wall_BottomCover Window_Wide_Round1 Wall_UnevenBrick_Door_Round DoorFrame_Round_Brick Door_2_Round'.split()
os.makedirs(OUT + '/models', exist_ok=True)
os.makedirs(OUT + '/tex', exist_ok=True)
done = {}
def tex(uri, src):
    name = os.path.splitext(uri)[0] + '.webp'
    if name in done: return name
    path = src + uri
    if not os.path.exists(path): path = PB + uri
    im = Image.open(path)
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA') else 'RGB')
    if max(im.size) > 1024: im = im.resize((1024, 1024 * im.size[1] // im.size[0]), Image.LANCZOS)
    normal = 'Normal' in uri
    im.save(OUT + '/tex/' + name, 'WEBP', quality=92 if normal else 86, method=6)
    done[name] = 1
    return name
for src, names in ((P, props), (V, village)):
    for n in names:
        d = json.load(open(src + n + '.gltf'))
        for img in d.get('images', []):
            img['uri'] = '../tex/' + tex(img['uri'], src)
            img['mimeType'] = 'image/webp'
        for b in d['buffers']:
            shutil.copy(src + b['uri'], OUT + '/models/' + b['uri'])
        json.dump(d, open(OUT + '/models/' + n + '.gltf', 'w'), separators=(',', ':'))
# the flame: Unity's SmallFlame01 flipbook (CC0), 16 x 4 frames
Image.open(FL).convert('RGBA').save(OUT + '/flame_16x4.webp', 'WEBP', quality=90, method=6)
# Poly Haven Dark Wood (CC0), 1k
for f in ('diff', 'nor_gl', 'rough'):
    im = Image.open(f'{WOOD}/dark_wood_{f}_2k.jpg').resize((1024, 1024), Image.LANCZOS)
    im.save(f'{OUT}/wood_{f}.jpg', 'JPEG', quality=88)
total = 0
for root, _, fs in os.walk(OUT):
    for f in fs: total += os.path.getsize(os.path.join(root, f))
print('textures', len(done), 'total MB', round(total / 1e6, 1))
