#!/usr/bin/env python3
"""Generate a non-destructive visual-review pilot from existing 4x4 source sheets."""
from pathlib import Path
from PIL import Image
import html, json
from PIL import ImageChops
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'generated/sprite-review-pilot'
OUT.mkdir(parents=True, exist_ok=True)
records = []
for fighter in ('camus', 'anselm'):
    base = ROOT / 'assets/sprites/roster' / fighter / 'source/animation-v2'
    for kind in ('idle_turn', 'walk_forward_backward', 'normal_attacks', 'damage_recovery', 'specials'):
        src = base / f'{fighter}_{kind}_4x4.png'
        if not src.exists():
            continue
        with Image.open(src) as source:
            sheet = source.convert('RGBA')
        if sheet.width % 4 or sheet.height % 4:
            continue
        metadata = json.loads((ROOT / 'characters' / fighter / 'animation-v2.actions.json').read_text())
        entry = next((e for e in metadata['sheets'] if e['kind'] == kind), {})
        cols = entry.get('source_column_edges') or [round(i * sheet.width / 4) for i in range(5)]
        rows = entry.get('source_row_edges') or [round(i * sheet.height / 4) for i in range(5)]
        w, h = max(cols[i+1]-cols[i] for i in range(4)), max(rows[i+1]-rows[i] for i in range(4))
        frames = []
        aligned = []
        baselines = []
        for i in range(16):
            c, r = i % 4, i // 4
            cell = sheet.crop((cols[c], rows[r], cols[c+1], rows[r+1]))
            canvas = Image.new('RGBA',(w,h),(35,37,45,255))
            canvas.alpha_composite(cell)
            frames.append(canvas.convert('RGB'))
            bounds = cell.getchannel('A').point(lambda a: 255 if a >= 128 else 0).getbbox()
            baselines.append(bounds[3] if bounds else None)
            aligned.append((cell,bounds))
        target = OUT / f'{fighter}-{kind}.gif'
        frames[0].save(target,save_all=True,append_images=frames[1:],duration=150,loop=0,optimize=False)
        valid = [v for v in baselines if v is not None]
        anchor = sorted(valid)[len(valid)//2] if valid else h
        corrected=[]
        for cell,bounds in aligned:
            view=Image.new('RGBA',(w,h),(35,37,45,255))
            if bounds:
                dx=(w-cell.width)//2
                dy=anchor-bounds[3]
                view.alpha_composite(cell,(dx,dy))
            corrected.append(view.convert('RGB'))
        aligned_file=OUT/f'{fighter}-{kind}-aligned.gif'
        corrected[0].save(aligned_file,save_all=True,append_images=corrected[1:],duration=150,loop=0,optimize=False)
        records.append({'fighter':fighter,'kind':kind,'gif':target.name,'aligned':aligned_file.name,'source':str(src.relative_to(ROOT)),'frames':16,'baseline_range':max(valid)-min(valid) if valid else None})
(OUT/'assets').symlink_to(ROOT/'assets',target_is_directory=True) if not (OUT/'assets').exists() else None
(OUT/'index.json').write_text(json.dumps(records,indent=2)+'\n')
cards='\n'.join(f'<article><h2>{html.escape(r["fighter"])} · {html.escape(r["kind"])}</h2><p>Original (left) / alpha-ground aligned (right; diagnostic only)</p><div style="display:flex;gap:8px"><img loading="lazy" src="{html.escape(r["gif"])}" alt="source"><img loading="lazy" src="{html.escape(r["aligned"])}" alt="aligned"></div><p>Baseline range: {r["baseline_range"]} px · {html.escape(r["source"])} · {r["frames"]} cells · 150 ms/frame</p></article>' for r in records)
# Provide a keyboard-driven frame inspector alongside the existing GIF comparison.
inspector = """<section id='inspector'><h2>Frame inspector</h2><p>←/→: frame · ↑/↓: animation · Space: play/pause · O: original/aligned</p><div><button id='prev'>◀</button> <span id='counter'></span> <button id='next'>▶</button> <button id='toggle'>Original / aligned</button></div><canvas id='frame' width='512' height='512'></canvas><p id='detail'></p></section><script>
const entries=__RECORDS__;let selected=0,frame=0,aligned=false,playing=false,timer=null;
const canvas=document.getElementById('frame'),ctx=canvas.getContext('2d');
const cache=new Map();
function render(){const e=entries[selected];document.getElementById('counter').textContent=`${selected+1}/${entries.length} · frame ${frame+1}/16`;document.getElementById('detail').textContent=`${e.fighter} · ${e.kind} · baseline spread ${e.baseline_range ?? 'unknown'}px · ${aligned?'aligned diagnostic':'original'}`;
const key=(aligned?e.aligned:e.gif);let img=cache.get(key);if(!img){img=new Image();img.src=key;cache.set(key,img)}
// GIF playback remains in gallery; inspector uses source atlas cells for deterministic stepping.
const atlasKey=e.source;if(!cache.has(atlasKey)){const atlas=new Image();atlas.src='/' + atlasKey;cache.set(atlasKey,atlas)}
const atlas=cache.get(atlasKey);ctx.fillStyle='#23252d';ctx.fillRect(0,0,512,512);
if(atlas.complete&&atlas.naturalWidth){const c=frame%4,r=Math.floor(frame/4),w=atlas.naturalWidth/4,h=atlas.naturalHeight/4;ctx.drawImage(atlas,c*w,r*h,w,h,0,0,512,512)}
else atlas.onload=render;
ctx.strokeStyle='#ffca55';ctx.beginPath();ctx.moveTo(0,480);ctx.lineTo(512,480);ctx.stroke();}
function step(d){frame=(frame+d+16)%16;render()}function change(d){selected=(selected+d+entries.length)%entries.length;frame=0;render()}
document.getElementById('prev').onclick=()=>step(-1);document.getElementById('next').onclick=()=>step(1);document.getElementById('toggle').onclick=()=>{aligned=!aligned;render()};
document.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code))e.preventDefault();if(e.code==='ArrowLeft')step(-1);if(e.code==='ArrowRight')step(1);if(e.code==='ArrowUp')change(-1);if(e.code==='ArrowDown')change(1);if(e.code==='Space'){playing=!playing;clearInterval(timer);if(playing)timer=setInterval(()=>step(1),150)}});render();
</script>""".replace('__RECORDS__',json.dumps(records))
# The inspector uses original source grids as a diagnostic only; not the game's action map.
(OUT/'index.html').write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Ethic Brawl · Sprite review pilot</title><style>body{background:#15171c;color:#eee;font:16px system-ui;margin:2rem}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1rem}article{background:#252932;padding:1rem;border-radius:12px}img{width:45%;max-width:100%;image-rendering:pixelated}p{font-size:12px;overflow-wrap:anywhere;color:#bbb}</style><h1>Ethic Brawl · sprite review pilot</h1><p>Source-cell previews, not validated gameplay clips. No artistic approval implied.</p><main>'+cards+'</main>'+inspector+'</html>')
print(f'Generated {len(records)} GIFs in {OUT}')
