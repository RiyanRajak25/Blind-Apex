"""Compose the official cover sizes and encode two silent gameplay previews."""
import os
import shutil
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFont, ImageOps

root = Path(__file__).resolve().parents[1]
work = root / "docs/qa/footage"
output = root / "release/submission"
output.mkdir(parents=True, exist_ok=True)
ffmpeg = shutil.which("ffmpeg")
if not ffmpeg:
    import imageio_ffmpeg
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

def encode(*args):
    subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)

for layout, dims in {"landscape": (1920, 1080), "portrait": (800, 1200), "square": (800, 800)}.items():
    source = "landscape" if layout == "square" else layout
    still = work / (source + "-cover.png")
    image = ImageOps.fit(Image.open(still).convert("RGB"), dims, centering=(0.50,0.59))
    width, height = dims
    shade = Image.new("RGBA", dims)
    draw = ImageDraw.Draw(shade)
    for y in range(height//2):
        alpha = int(125 * (1-y/(height/2))**1.7)
        draw.line((0,y,width,y), fill=(8,21,24,alpha))
    image = Image.alpha_composite(image.convert("RGBA"),shade)
    draw = ImageDraw.Draw(image)
    fontdir = Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"
    font = ImageFont.truetype(str(fontdir/"arialbi.ttf"), int(width*.105))
    sub = ImageFont.truetype(str(fontdir/"arialbd.ttf"), int(width*.043))
    left = round(width*.055)
    top = round(height*.075)
    draw.text((left,top),"BLIND APEX", font=font,fill=(255,250,230),anchor="lt",stroke_width=1,stroke_fill=(45,48,43))
    y = top + int(font.size*.92)
    draw.rectangle((left+3,y+sub.size*.25,left+width*.063,y+sub.size*.52),fill=(239,111,42))
    draw.text((left+width*.078,y),"RALLY",font=sub,fill=(255,250,230),anchor="lt")
    cover = output / ("cover-"+layout+".png")
    image.convert("RGB").save(cover,optimize=True)
    if layout == "square":
        continue
    w,h = (1920,1080) if layout=="landscape" else (1080,1620)
    movie = output/("gameplay-preview.mp4" if layout=="landscape" else "gameplay-preview-portrait.mp4")
    graph = (f"[0:v]scale={w}:{h},setsar=1,fps=30,format=yuv420p[c];"
             f"[1:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,fps=30,format=yuv420p[g];"
             "[c][g]concat=n=2:v=1:a=0[v]")
    encode("-loop","1","-t","0.45","-i",cover,"-safe","0","-i",work/source/"timing.ffconcat","-filter_complex",graph,
           "-map","[v]","-an","-t","17","-c:v","libx264","-preset","fast","-crf","22","-movflags","+faststart",movie)
    assert movie.stat().st_size < 50_000_000
