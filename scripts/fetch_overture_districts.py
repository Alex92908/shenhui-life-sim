"""Run with DuckDB 2 and httpfs, then run build_overture_districts.py."""
import duckdb,json,math,urllib.request,sys
from pathlib import Path

out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
centres={'sz': [5, -3994], 'hk': [24005, 30006], 'hz': [48005, -59994], 'gz': [-69995, -65994], 'dg': [-19995, -49994], 'fs': [-85995, -51994], 'zh': [-41995, 34006], 'zs': [-57995, 4006], 'jm': [-89995, -3994], 'zq': [-149995, -59994], 'mo': [-41995, 38006]}
# Bay waterfront sample windows. Keep the original districts in the same export.
centres.update({
    "shekou": [-3700, 6000], "shenzhen_bay": [6200, 3000], "yantian": [30000, 0],
    "dapeng": [55000, -5000], "huizhou_bay": [61000,-20500],
    "zhuhai_port": [-37300,38000], "hengqin": [-44600,49200],
    "tsuen_wan": [16400,20200], "victoria": [24500,25500],
    "nansha": [-38700,-24800], "humen": [-30800,-30000],
    "cuiheng": [-42900,10000], "jiangmen_port": [-84600,8600],
    "pearl_river": [-64100,-62850], "foshan_river": [-81900,-45300],
    "xijiang": [-151345,-54830],
})
# Extend only the supplemental survey when explicitly requested. Keep
# existing source windows so imports can be compared by the Overture ID.
if '--expand' in sys.argv:
 centres.update({
    'tseung_kwan_o': (33500,24800), 'sha_tin': (24800,16900),
    'tuen_mun': (2600,17600), 'lantau': (-3500,28500), 'aberdeen': (21700,33300),
    'taipa': (-40500,43300), 'coloane': (-40900,48200),
    'baoan': (-7000,-9300), 'longgang': (32300,-18400), 'longhua': (10600,-14300),
    'panyu': (-60800,-42800), 'baiyun': (-69300,-77800),
    'doumen': (-68500,34000), 'jinwan': (-58800,46300),
    'changan': (-19700,-29200), 'huidong': (78800,-47400),
    'shunde': (-68500,-31400), 'xinhui': (-95800,10200),
    'nanlang': (-43100,6040), 'dinghu': (-134000,-70300),
 })
db=duckdb.connect()
db.sql("load httpfs;set threads=6;set memory_limit='2GB'; set http_timeout=60;")
for tile in [377,378,379]:
 if '--resume' in sys.argv and (out/f'ov{tile}.parquet').exists():continue
 u=json.load(urllib.request.urlopen(f'https://stac.overturemaps.org/2026-12-16.0/buildings/building/{tile:05}/{tile:05}.json'))['assets']['aws']['href']
 bounds=[]
 for city,(x,z) in centres.items():
  lon=113.9515+x/(111320*math.cos(math.radians(22.54875)))
  lat=22.54875-z/111320
  if tile==377 and lat-.045>22.856:continue
  if tile!=377 and lat+.045<22.856:continue
  if tile==378 and lon-.045>113.828:continue
  if tile==379 and lon+.045<113.828:continue
  bounds.append(f'(bbox.xmin>{lon-.045} and bbox.xmax<{lon+.045} and bbox.ymin>{lat-.045} and bbox.ymax<{lat+.045})')
 try:
  db.sql(f"""copy (select id,hex(geometry::blob) as geom, height,num_floors,sources[1].dataset as dataset,is_underground from read_parquet('{u}') where {' or '.join(bounds)}) to '{out}/ov{tile}.part' (format parquet)""")
  (out/f'ov{tile}.part').replace(out/f'ov{tile}.parquet')
  print(db.sql(f"select dataset,count(*) from '{out}/ov{tile}.parquet' group by 1"),flush=True)
 except Exception:
  raise
