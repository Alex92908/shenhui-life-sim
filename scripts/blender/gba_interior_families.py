"""Original interior furniture families used by the Blender recipe."""

HOME_FILES = {
    "modular-l-sofa": "sofa", "modern-coffee-table": "coffee_table",
    "tv-console": "tvconsole", "bed-07": "bed", "wardrobe": "wardrobe",
    "nightstand": "nightstand", "dresser": "dresser", "dining-table": "table",
    "dining_chair_02_1k": "chair", "sideboard": "sideboard",
    "kitchen-cabinet": "kitchen", "sink_with_faucet": "sink", "kitchen-sink": "sink",
    "range-hood": "hood", "bar_counter_wood": "counter", "adjustable-desk": "desk",
    "office_chair": "officechair", "steel-frame-shelves": "shelf",
    "bathroom-vanity": "vanity", "bathroom-toilet": "toilet", "bathtub": "bathtub",
    "glass-shower": "shower", "pbr-floor-lamp": "floorlamp", "potted-plant": "plant",
    "tv_curved": "tv", "speaker": "speaker", "ac_indoor": "ac",
    "fridge_haier": "fridge", "washing_machine": "washer", "microwave": "microwave",
    "oven_builtin": "oven", "rice_cooker": "cooker", "kettle_electric": "kettle",
    "monitor": "monitor", "pc_futuristic": "pc", "chandelier_osgona": "chandelier",
    "pendant_saturno": "pendant", "ceiling_led": "ceiling", "lamp_marble": "tablelamp",
    "screen-door": "screen", "moon-gate": "arch", "espresso_machine": "espresso",
    "cake_display": "display", "pos_register": "pos", "menu_chalkboard": "board",
    "bar_stool": "stool", "cafe_table_set": "cafe_set", "diner_booth": "booth",
    "drink_fridge": "display_fridge", "back_bar_bottles": "backbar",
    "conference_table": "conference", "whiteboard": "board", "water_dispenser": "dispenser",
    "server_rack": "rack", "arch-door": "door", "arch-window": "window",
    "modern-curtains": "curtain",
}

CATEGORY = {
    "dining_table": "table", "coffee_table": "coffee_table", "dining_chair": "chair",
    "office_chair": "officechair", "desk": "desk", "bookshelf": "shelf", "storage": "sideboard",
    "kitchen_cabinet": "kitchen", "wardrobe": "wardrobe", "nightstand": "nightstand",
    "dresser": "dresser", "sideboard": "sideboard", "tv_unit": "tvconsole",
    "bathroom_vanity": "vanity", "kitchen_sink": "sink", "toilet": "toilet",
    "bathtub": "bathtub", "shower": "shower", "refrigerator": "fridge",
    "range_hood": "hood", "floor_lamp": "floorlamp", "plant": "plant",
    "curtain": "curtain", "rug": "rug", "counter": "counter", "bath_accessory": "towel",
    "electrical": "dispenser", "outdoor_structure": "outdoor", "outdoor_hardscape": "outdoor",
    "pet": "pet", "electronics": "monitor", "appliance": "microwave", "lamp": "tablelamp",
    "sofa": "sofa", "decor": "vase", "toy": "toy",
}


def family(key, category):
    k = key.lower()
    if category in ("vehicle", "stair", "toy", "pet"): return None
    if category == "bookshelf": return "shelf"
    if category == "outdoor_plant": return "vase"
    if category == "plant": return "flowers" if "flower" in k else "plant"
    if category == "bed":
        return "bunk" if "bunk" in k else "hospital_bed" if "hospital" in k else "bed"
    if category == "sofa":
        return "booth" if "booth" in k else "armchair" if "armchair" in k else "sofa"
    if category == "dining_table":
        return "roundtable" if "round" in k or "small" in k else "conference" if "conference" in k else "table"
    if category == "dining_chair": return "stool" if "stool" in k else "chair"
    if category == "outdoor_hardscape":
        return "pergola" if "pergola" in k else "outdoor"
    if category == "bath_accessory":
        return "sink" if "basin" in k or "faucet" in k else "towel"
    if category == "counter":
        return "backbar" if "bottles" in k else "display" if "display" in k else "counter"
    if category == "appliance":
        for word, result in [
            ("ac-indoor","ac"), ("espresso","espresso"), ("coffee","espresso"),
            ("cooktop","cooktop"), ("washer","washer"), ("oven","oven"),
            ("microwave","microwave"), ("dishwasher","oven"), ("kettle","kettle"),
            ("toaster","toaster"), ("hood","hood"), ("fridge","display_fridge"),
            ("dispenser","dispenser"), ("vacuum","vacuum"), ("gym-bench","gym_bench"),
            ("dumbbell","dumbbell"), ("treadmill","treadmill")
        ]:
            if word in k: return result
        return "kettle"
    if category == "electronics":
        for word, result in [("server","rack"),("data-center","rack"),("keyboard","keyboard"),
                             ("laptop","laptop"),("tv","tv"),("speaker","speaker"),
                             ("personal-computer","pc"),("pos","pos"),("terminal","pos")]:
            if word in k: return result
        return "monitor"
    if category == "lamp":
        for word,result in [("chandelier","chandelier"),("pendant","pendant"),
                            ("ceiling","ceiling"),("sconce","sconce")]:
            if word in k:return result
        return "tablelamp"
    if category == "decor":
        for word,result in [
            ("chalkboard","board"),("whiteboard","board"),("sign","board"),
            ("menu","board"),("basin","sink"),("metal-cup","cup"),
            ("copper-pots","dishes"),("pots-pans","dishes"),("tableware","dishes"),
            ("cutlery","dishes"),("spice-rack","shelf"),("pedestal","column"),
            ("garden-urn","vase"),("umbrella-stand","vase"),("record-player","monitor"),
            ("book","books"),("cappuccino","cup"),("coffee-mug","cup"),
            ("coffee-cups","cup"),("cocktail","cup"),("tea-set","tea"),
            ("fruit","bowl"),("dinner","dishes"),("dinnerware","dishes"),
            ("utensil","dishes"),("tulip","flowers"),("vase","vase"),
            ("trash","bin"),("bin-","bin"),("tissue","tissue"),
            ("pillow","cushion"),("blanket","blanket"),("clothes","clothes"),
            ("phone","phone"),("clock","clock"),("globe","globe"),
            ("suitcase","suitcase"),("basket","basket"),("box","box"),
            ("mirror","mirror"),("treadmill","treadmill"),("ottoman","cushion")
        ]:
            if word in k:return result
        return None
    if "reception" in k or "judge-bench" in k or "witness-stand" in k: return "counter"
    if "meeting-table" in k:return "conference"
    if "whiteboard" in k:return "board"
    if "ktv-screen" in k:return "tv"
    if "chandelier" in k:return "chandelier"
    if category == "storage": return "shelf" if "shel" in k else "box" if "box" in k or "crate" in k else "sideboard"
    return CATEGORY.get(category)
