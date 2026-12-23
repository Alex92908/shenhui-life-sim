"""Create original geometric prints used in the interior galleries."""
import math
from pathlib import Path

out = Path("client/public/models/world/interiors/blender-designed/art")
out.mkdir(parents=True, exist_ok=True)
palettes = [
    ("#e7d7b9","#496b73","#bd7049","#30444d"),
    ("#dce0d5","#6b8679","#d5a16c","#334d57"),
    ("#f0decb","#92776a","#bf5844","#405569"),
    ("#e5e0d4","#75899a","#bc9770","#384d58"),
    ("#e6d6bd","#a75b44","#738c82","#3e5363"),
    ("#d9d5c2","#778566","#c29057","#3b514b"),
    ("#ede1cc","#bd785b","#82949a","#4c4e5c"),
    ("#e1d8ca","#61808b","#cda76a","#394d59"),
    ("#e9dfce","#8b9d8a","#c37e63","#53606b"),
]
for n,(bg,mid,accent,dark) in enumerate(palettes):
    parts=[f'<svg xmlns="http://www.w3.org/2000/svg" width="768" height="960" viewBox="0 0 384 480"><rect width="384" height="480" fill="{bg}"/>']
    parts.append(f'<circle cx="{85+n*25%230}" cy="{95+n*13%70}" r="39" fill="{accent}"/>')
    for layer in range(4):
        y=205+layer*52
        pts=[(x,y+math.sin(x/(55+n*3)+layer*1.2)* (19+layer*5)) for x in range(-10,405,8)]
        path="M "+" L ".join(f"{x} {v:.1f}" for x,v in pts)+" L 405 490 L -10 490 Z"
        parts.append(f'<path d="{path}" fill="{[mid,accent,mid,dark][layer]}" opacity="{[.72,.60,.82,.92][layer]}"/>')
    for i in range(16):
        x=12+i*24
        parts.append(f'<path d="M{x} 380 Q{x+15} 350 {x+28} 375" stroke="{bg}" stroke-width="1" fill="none" opacity=".45"/>')
    parts.append('</svg>')
    (out/f"print-{n+1}.svg").write_text("".join(parts))
