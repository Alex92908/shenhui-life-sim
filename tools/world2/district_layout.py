"""Offline layout for mapped residential grounds, local parks, and street edges."""

import math
from collections import Counter, defaultdict

from shapely import LineString, Point, Polygon, STRtree, box, make_valid, unary_union
from shapely.ops import nearest_points

CELL = 2000
ROAD_DIMENSIONS = {
    "footway": (2.5, 0), "pedestrian": (2.5, 0), "path": (2.5, 0),
    "steps": (1.8, 0), "cycleway": (2.2, 0), "service": (5, 0.8),
    "living_street": (4.5, 0), "residential": (7, 2), "unclassified": (6, 1.5),
    "tertiary": (8, 2.5), "secondary": (10, 2.5), "primary": (14, 3),
    "secondary_link": (8, 0),
}
PATHS = {"footway", "path", "pedestrian", "steps"}
LOCAL_ACCESS = PATHS | {"service", "living_street", "residential", "unclassified", "tertiary"}
MOTOR_ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
PUBLIC_EDGE = {"tertiary", "secondary", "primary", "residential", "unclassified", "living_street"}
GROUNDS = {"residential_court", "park", "garden", "playground", "recreation_ground"}


def cell_at(x, z):
    return (math.floor(x / CELL), math.floor(z / CELL))


def outline(row):
    return make_valid(Polygon(row["footprint"], row.get("holes") or None))


def coords(line):
    return [[round(x, 2), round(z, 2)] for x, z in line.coords]


def line_parts(geometry):
    if geometry.geom_type == "LineString":
        if geometry.length:
            yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from line_parts(part)


def point_parts(geometry):
    if geometry.geom_type == "Point" and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from point_parts(part)


def road_width(road):
    width, sidewalk = ROAD_DIMENSIONS.get(road["kind"], (7, 0))
    return road.get("widthM") or width, sidewalk


def boxes(center, direction, dimensions):
    x, z = center
    dx, dz = direction
    half_length, half_width = dimensions
    return Polygon([(round(x + dx * u - dz * v, 2), round(z + dz * u + dx * v, 2))
                    for u, v in [(half_length, half_width), (-half_length, half_width),
                                 (-half_length, -half_width), (half_length, -half_width)]])


def direction_at(line, distance):
    start = line.interpolate(max(0, distance - 0.8))
    end = line.interpolate(min(line.length, distance + 0.8))
    dx, dz = end.x - start.x, end.y - start.y
    length = math.hypot(dx, dz)
    return (dx / length, dz / length) if length > 0.05 else None


def trimmed_points(line, spacing, margin=4):
    return range(margin, math.floor(line.length) - margin, spacing)


def add_layout(output, owned, context, municipal_bounds):
    """Build a bounded neighborhood using adjacent source tiles as a safety margin."""
    roads, mapped_buildings, grounds, water, barriers, fixtures, beaches = ({} for _ in range(7))
    for key, tile, supplemental in context:
        tunnels = {f["osmId"] for f in tile.get("underground", []) if f["kind"] in {"road_tunnel", "pedestrian_tunnel"}}
        for road in tile["roads"]:
            if not road.get("bridge") and not road.get("layer") and road["osmId"] not in tunnels and len(road["points"]) > 1:
                roads[road["id"]] = road
        mapped_buildings.update((b["id"], b) for b in tile["buildings"] if len(b["footprint"]) > 3)
        for area in [*tile.get("greenAreas", []), *supplemental["greenAreas"]]:
            if len(area["footprint"]) < 4:
                continue
            if area["kind"] in GROUNDS:
                grounds[area["id"]] = area
            if area["kind"] in {"water", "wetland", "aquaculture", "mud"}:
                water[area["id"]] = area
            if area["kind"] in {"beach", "sand"}:
                beaches[area["id"]] = area
        barriers.update((b["id"], b) for b in tile.get("streetLines", []) if len(b["points"]) > 1)
        fixtures.update((f["id"], f) for f in tile.get("fixtures", []))

    road_rows = [(row, LineString(row["points"])) for row in roads.values()]
    road_tree = STRtree([line for _, line in road_rows])
    road_corridors = [line.buffer(sum((road_width(row)[0] / 2, road_width(row)[1], 0.45)), quad_segs=2)
                      for row, line in road_rows]
    corridor_tree = STRtree(road_corridors)
    lanes = [line.buffer(max(0.55, road_width(row)[0] / 2 - 0.6), quad_segs=2) for row, line in road_rows]
    lane_tree = STRtree(lanes)
    solid_road_rows = [(row, line) for row, line in road_rows if row["kind"] in MOTOR_ROADS]
    drive_tree = STRtree([line for _, line in solid_road_rows])
    mapped_polygons = {}
    for key, tile, supplemental in context:
        for building in tile["buildings"]:
            if building["id"] in mapped_polygons or len(building["footprint"]) <= 3:
                continue
            shape = outline(building)
            core = shape.buffer(-0.65)
            crossings = []
            if not building.get("name") and building["height"] <= 12 and shape.area <= 1_800 and not core.is_empty:
                for i in drive_tree.query(core):
                    road, centerline = solid_road_rows[i]
                    if centerline.difference(shape).length < 8:
                        continue
                    crossings.extend((road["osmId"], arm) for arm in line_parts(centerline.intersection(core)) if arm.length >= 4.5)
            # Two distinct nonparallel road arms through a simple unnamed
            # block are strong evidence of a bad ground-level placement.
            # A lone approach can legitimately reach a terminal or car park.
            blocked = False
            for index, (road_id, arm) in enumerate(crossings):
                direction = direction_at(arm, arm.length / 2)
                if not direction:
                    continue
                for other_id, other in crossings[index + 1:]:
                    alternate = direction_at(other, other.length / 2)
                    if alternate and road_id != other_id and abs(direction[0] * alternate[1] - direction[1] * alternate[0]) > 0.42 and arm.distance(other) < 2:
                        blocked = True
                        break
                if blocked:
                    break
            if blocked:
                if key in owned:
                    output[key]["removeBuildings"].append(building["id"])
                mapped_polygons[building["id"]] = None
            else:
                mapped_polygons[building["id"]] = shape
    # OSM low-rise shapes are admitted once and kept back from the usable carriageway.
    for key, _, supplemental in context:
        for building in supplemental["buildings"]:
            if building["id"] in mapped_polygons:
                continue
            shape = outline(building)
            blocked = any(shape.intersection(lanes[i]).area >= 0.8 for i in lane_tree.query(shape, predicate="intersects"))
            mapped_polygons[building["id"]] = None if blocked else shape
            if not blocked and key in owned:
                output[key]["buildings"].append(building)

    building_shapes = [shape.buffer(0.8, quad_segs=2) for shape in mapped_polygons.values() if shape and not shape.is_empty]
    building_tree = STRtree(building_shapes)
    barrier_shapes = [LineString(b["points"]).buffer(0.8, quad_segs=2) for b in barriers.values()]
    wet_ground = [outline(a).buffer(0.5, quad_segs=2) for a in water.values()]
    sand = [outline(a) for a in beaches.values()]
    fixed_shapes = [*building_shapes, *barrier_shapes, *wet_ground]
    fixed_tree = STRtree(fixed_shapes)
    furniture_tree = STRtree([Point(f["position"]) for f in fixtures.values()
                              if f["kind"] in {"bench", "barrier", "bus_stop", "waste_basket", "street_lamp"}])
    site_tree = STRtree([Point(f["position"]) for f in fixtures.values() if f["kind"] == "barrier"])
    gardens = [outline(area) for area in grounds.values() if area["kind"] in {"park", "garden", "playground"}]
    park_tree = STRtree(gardens)
    shore_tree = STRtree([*wet_ground, *sand])
    sand_tree = STRtree(sand)
    recent = defaultdict(list)
    planned_paths = defaultdict(list)
    placed = Counter()
    planted = Counter()

    def planting_bin(point):
        return (math.floor(point[0] / 112), math.floor(point[1] / 112))

    def clear(pad, include_roads=True):
        return not len(fixed_tree.query(pad, predicate="intersects")) and (
            not include_roads or not len(corridor_tree.query(pad, predicate="intersects")))

    def reserve(x, z):
        gx, gz = math.floor(x / 19), math.floor(z / 19)
        return not any((x - a) ** 2 + (z - b) ** 2 < 19 ** 2 for dx in (-1, 0, 1) for dz in (-1, 0, 1)
                       for a, b in recent[(gx + dx, gz + dz)]) and (gx, gz)

    def seat(center, direction, key, osm_id, area=None, kind="garden_seating"):
        x, z = center
        cell = cell_at(x, z)
        if cell not in owned or placed[cell] >= 90 or not municipal_bounds.covers(Point(center)):
            return False
        bucket = reserve(x, z)
        if not bucket or len(furniture_tree.query(Point(center), predicate="dwithin", distance=7)):
            return False
        pad = boxes(center, direction, (1.8, 0.78))
        if not clear(pad) or (area is not None and not area.contains(pad)):
            return False
        if any(path.distance(pad) < 1.35 for path in planned_paths[cell]):
            return False
        dx, dz = direction
        current = output[cell]
        current["greenAreas"].append({"id": key, "osmId": osm_id, "kind": kind, "name": None,
                                      "surface": "paving_stones", "footprint": coords(pad.exterior), "layout": True})
        for fixture_kind, along in (("bench", -0.35), ("waste_basket", 1.32)):
            current["fixtures"].append({"id": f"{key}-{fixture_kind}", "osmId": osm_id, "kind": fixture_kind,
                                        "subkind": "game_layout", "name": None, "yaw": math.atan2(-dz, dx),
                                        "position": [round(x + dx * along, 2), round(z + dz * along, 2)]})
        recent[bucket].append(center)
        placed[cell] += 1
        return True

    for parcel in sorted(grounds.values(), key=lambda a: a["id"]):
        area = outline(parcel)
        center = area.representative_point()
        owner = cell_at(center.x, center.y)
        if owner not in owned or not municipal_bounds.covers(center) or not 200 <= area.area <= 230_000:
            continue
        exterior = area.boundary
        access_candidates = []
        internal_paths = []
        for i in road_tree.query(area.buffer(23), predicate="intersects"):
            road, line = road_rows[i]
            if road["kind"] not in LOCAL_ACCESS:
                continue
            width, sidewalk = road_width(road)
            if line.intersection(area).length > 3:
                internal_paths.append((line, width / 2 + sidewalk))
            for crossing in point_parts(exterior.intersection(line)):
                if not area.buffer(-1.5).intersects(line):
                    continue
                distance = line.project(crossing)
                vector = direction_at(line, distance)
                if vector:
                    access_candidates.append((crossing, vector, width + 1.2))

        if not access_candidates and not internal_paths and parcel["kind"] in {"residential_court", "park", "garden"} and area.area >= 850:
            # Connect walkable ground to a real local street, keeping the route
            # outside mapped walls, water and buildings. On a dense block this
            # can decline to place a path instead of forcing a passage.
            targets = [center, *[center.buffer(13).boundary.interpolate(f, normalized=True) for f in (0.0, 0.25, 0.5, 0.75)]]
            choices = []
            for i in road_tree.query(area.buffer(15), predicate="intersects"):
                road, line = road_rows[i]
                if road["kind"] not in LOCAL_ACCESS or road["kind"] == "steps":
                    continue
                for target in targets:
                    if not area.contains(target):
                        continue
                    join = nearest_points(target, line)[1]
                    length = join.distance(target)
                    if 11 <= length <= 90:
                        choices.append((length, road["id"], join, target))
            for _, _, join, target in sorted(choices, key=lambda t: t[:2])[:35]:
                path = LineString([join, target])
                if not clear(path.buffer(1.45, quad_segs=2), include_roads=False):
                    continue
                boundaries = list(point_parts(exterior.intersection(path)))
                if len(boundaries) != 1 or join.distance(boundaries[0]) > 15:
                    continue
                crossing = boundaries[0]
                vector = direction_at(path, path.project(crossing))
                if not vector or target.distance(crossing) < 6:
                    continue
                key = f"layout-path-{parcel['id']}"
                output[owner]["roads"].append({"id": key, "osmId": parcel["osmId"], "name": None, "kind": "footway",
                                               "widthM": 2.5, "surface": "paving_stones", "points": coords(path), "layout": True})
                internal_paths.append((path, 1.25))
                for cell in owned:
                    if box(cell[0] * CELL, cell[1] * CELL, (cell[0] + 1) * CELL, (cell[1] + 1) * CELL).intersects(path):
                        planned_paths[cell].append(path)
                access_candidates.append((crossing, vector, 3.05))
                break

        gate_clearance = []
        count_gates = 0
        for crossing, direction, width in sorted(access_candidates, key=lambda v: (v[2], v[0].x, v[0].y)):
            gate_clearance.append(crossing.buffer(max(3.0, width * 0.7), quad_segs=3))
            if count_gates >= 2 or width > 7.0 or len(site_tree.query(crossing, predicate="dwithin", distance=11)):
                continue
            # Put a gate only where both posts fit beside a usable approach.
            dx, dz = direction
            side = width / 2 + 0.35
            posts = [Point(crossing.x - dz * side * sign, crossing.y + dx * side * sign).buffer(0.37) for sign in (-1, 1)]
            if not all(clear(post) for post in posts):
                continue
            cell = cell_at(crossing.x, crossing.y)
            if cell not in owned:
                continue
            key = f"layout-gate-{parcel['id']}-{count_gates}"
            output[cell]["fixtures"].append({"id": key, "osmId": parcel["osmId"], "kind": "barrier", "subkind": "gate",
                                              "layout": True, "name": parcel["name"], "widthM": width,
                                              "yaw": math.atan2(dx, dz), "position": [round(crossing.x, 2), round(crossing.y, 2)]})
            count_gates += 1
            if parcel["kind"] == "residential_court" and count_gates == 1 and width > 4 and area.area > 3500:
                for sign in (-1, 1):
                    origin = (crossing.x - dz * (side + 2.2) * sign, crossing.y + dx * (side + 2.2) * sign)
                    room = boxes(origin, direction, (1.4, 1.05))
                    if not area.contains(room) or not clear(room):
                        continue
                    output[cell]["buildings"].append({"id": f"{key}-booth", "osmId": parcel["osmId"], "name": "门岗",
                                                      "kind": "public", "footprint": coords(room.exterior), "height": 3.1,
                                                      "levels": 1, "material": "stone", "enterable": None, "layout": True})
                    # Keep this small, newly planned site free of benches.
                    gate_clearance.append(room.buffer(2))
                    break

        # Leave all existing entrances and roads clear, including driveways
        # without nodes on the original parcel boundary. Keep an open side
        # on parcels without a known approach or where roads cannot be joined.
        if area.area >= 650 and exterior.length >= 38:
            edge = area.buffer(-0.8).boundary
            if not access_candidates:
                # A short front section gives a sense of enclosure without sealing a park.
                front = exterior.interpolate(0.5, normalized=True)
                edge = edge.intersection(front.buffer(min(28, exterior.length * 0.16)))
            if not edge.is_empty:
                obstacles = [road_corridors[i] for i in corridor_tree.query(edge, predicate="intersects")]
                obstacles += [fixed_shapes[i] for i in fixed_tree.query(edge, predicate="intersects")]
                obstacles += gate_clearance
                safe = edge.difference(unary_union(obstacles)) if obstacles else edge
                for i, line in enumerate(line_parts(safe)):
                    if line.length < 5:
                        continue
                    if len(list(line.coords)) > 2:
                        line = line.simplify(0.16)
                    # Clip to cells so an old tile releases its own scenery.
                    west, south = cell_at(*line.bounds[:2])
                    east, north = cell_at(*line.bounds[2:])
                    for cx in range(west, east + 1):
                        for cz in range(south, north + 1):
                            cell = (cx, cz)
                            if cell not in owned:
                                continue
                            clipped = line.intersection(box(cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL))
                            for j, segment in enumerate(line_parts(clipped)):
                                if segment.length < 2:
                                    continue
                                output[cell]["streetLines"].append({"id": f"layout-edge-{parcel['id']}-{i}-{cx}-{cz}-{j}",
                                                                     "osmId": parcel["osmId"], "kind": "fence" if parcel["kind"] == "residential_court" else "hedge",
                                                                     "layout": True, "points": coords(segment)})

        seats = 0
        limit = min(7, 1 + int(area.area / 4500))
        for path, clearance in internal_paths:
            for distance in trimmed_points(path, 15):
                point = path.interpolate(distance)
                if not area.contains(point):
                    continue
                direction = direction_at(path, distance)
                if not direction:
                    continue
                dx, dz = direction
                for sign in (-1, 1):
                    offset = (clearance + 1.9) * sign
                    spot = (point.x - dz * offset, point.y + dx * offset)
                    if any(gap.distance(Point(spot)) < 1.5 for gap in gate_clearance):
                        continue
                    if seat(spot, direction, f"garden-seat-{parcel['id']}-{seats}", parcel["osmId"], area):
                        seats += 1
                        break
                if seats >= limit:
                    break
            if seats >= limit:
                break

    for road, path in road_rows:
        if road["kind"] not in PUBLIC_EDGE or path.length < 30:
            continue
        width, sidewalk = road_width(road)
        for at in trimmed_points(path, 94, 18):
            point = path.interpolate(at)
            cell = cell_at(point.x, point.y)
            if cell not in owned or placed[cell] >= 70 or not len(building_tree.query(point, predicate="dwithin", distance=32)):
                continue
            direction = direction_at(path, at)
            if not direction:
                continue
            dx, dz = direction
            for side in (1, -1):
                offset = side * (width / 2 + sidewalk + 1.65)
                spot = (point.x - dz * offset, point.y + dx * offset)
                if len(park_tree.query(Point(spot), predicate="within")):
                    continue
                if seat(spot, direction, f"street-seat-{road['id']}-{at}", road["osmId"], kind="street_seating"):
                    break

    for road, path in road_rows:
        if road["kind"] not in PUBLIC_EDGE or path.length < 24:
            continue
        width, sidewalk = road_width(road)
        for at in trimmed_points(path, 30, 12):
            point = path.interpolate(at)
            cell = cell_at(point.x, point.y)
            if cell not in owned or not len(building_tree.query(point, predicate="dwithin", distance=63)):
                continue
            direction = direction_at(path, at)
            if not direction:
                continue
            dx, dz = direction
            for sign in (1, -1):
                offset = (width / 2 + sidewalk + 1.48) * sign
                spot = (point.x - dz * offset, point.y + dx * offset)
                bucket = planting_bin(spot)
                if planted[bucket] >= 6 or not municipal_bounds.covers(Point(spot)) or not reserve(*spot):
                    continue
                bed = boxes(spot, direction, (3.8, 0.85))
                if not clear(bed) or len(park_tree.query(bed, predicate="intersects")):
                    continue
                if len(furniture_tree.query(bed, predicate="dwithin", distance=2.0)) or any(p.distance(bed) < 1.4 for p in planned_paths[cell]):
                    continue
                output[cell]["greenAreas"].append({"id": f"streetside-bed-{road['id']}-{at}", "osmId": road["osmId"],
                                                   "kind": "street_planting", "name": None, "surface": "grass",
                                                   "footprint": coords(bed.exterior), "layout": True})
                planted[bucket] += 1
                break
            # Sparse neighborhood edges can have an open shoulder wider than
            # a street planter. Keep the paving clear and build a continuous
            # green verge in those pockets, including the approach to Sha Jing.
            if road["kind"] not in {"unclassified", "residential", "living_street"} or at + 10 > path.length:
                continue
            for sign in (-1, 1):
                offset = (width / 2 + sidewalk + 6.2) * sign
                spot = (point.x - dz * offset, point.y + dx * offset)
                verge = boxes(spot, direction, (9.5, 3.35))
                if not municipal_bounds.covers(verge) or not clear(verge) or len(park_tree.query(verge, predicate="intersects")):
                    continue
                if len(furniture_tree.query(verge, predicate="dwithin", distance=1.2)) or any(p.distance(verge) < 1.4 for p in planned_paths[cell]):
                    continue
                owner = cell_at(*spot)
                bucket = planting_bin(spot)
                if owner not in owned or planted[bucket] >= 6:
                    continue
                output[owner]["greenAreas"].append({"id": f"streetside-verge-{road['id']}-{at}-{sign}", "osmId": road["osmId"],
                                                    "kind": "street_planting", "name": None, "surface": "grass",
                                                    "footprint": coords(verge.exterior), "layout": True})
                planted[bucket] += 1

    for road, path in road_rows:
        if road["kind"] not in {"footway", "pedestrian", "cycleway"} or path.length < 45:
            continue
        if not len(shore_tree.query(path, predicate="dwithin", distance=26)):
            continue
        width, _ = road_width(road)
        for at in trimmed_points(path, 72, 15):
            point = path.interpolate(at)
            cell = cell_at(point.x, point.y)
            if cell not in owned or not municipal_bounds.covers(point):
                continue
            # Keep seating on the developed side of a beach or waterfront
            # park path. A bare riverbank or a mountain trail stays open.
            if not len(shore_tree.query(point, predicate="dwithin", distance=26)) or not (
                len(park_tree.query(point, predicate="dwithin", distance=8)) or
                len(sand_tree.query(point, predicate="dwithin", distance=12))
            ):
                continue
            direction = direction_at(path, at)
            if not direction:
                continue
            dx, dz = direction
            for side in (-1, 1):
                offset = side * (width / 2 + 1.85)
                spot = (point.x - dz * offset, point.y + dx * offset)
                if len(sand_tree.query(boxes(spot, direction, (1.8, 0.78)), predicate="intersects")):
                    continue
                if seat(spot, direction, f"shore-seat-{road['id']}-{at}", road["osmId"], kind="street_seating"):
                    break
