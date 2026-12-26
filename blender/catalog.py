"""Every crop: which builder makes it, and what sets it apart from its relatives.

Sizes are metres for a full-grown plant. To add a crop, copy its closest
relative and change what differs.
"""
from plantkit import rgb

# name, growth 0..1, ripeness 0..1, wilted
STAGES = [("s0", 0.09, 0.0, 0), ("s1", 0.34, 0.10, 0), ("s2", 0.70, 0.55, 0), ("s3", 1.0, 1.0, 0),
          ("wilt", 0.86, 0.85, 1)]

VINE = (rgb("#6d9440"), rgb("#a3c25e"))

CROPS = {
    # --- upright, hanging fruit ---
    "tomato": dict(
        family="fruiting", height=1.42, head=0.125, leaves=21, leaf=0.42, leaf_type="compound",
        leaf_colors=(rgb("#4f8f3e"), rgb("#93c455")), iris=rgb("#5f8f2f"), flower=rgb("#f7cf3a"), stake=True,
        fruit_shape="tomato", fruit_colors=[rgb("#a3c05a"), rgb("#f0a03c"), rgb("#e23a22")], fruit_r=0.046,
        trusses=4, per_truss=3,
        portrait=(0.44, 0.0),
    ),
    "pepper": dict(
        family="fruiting", height=0.62, head=0.092, leaves=26, leaf=0.20, leaf_type="simple",
        leaf_colors=(rgb("#3d8438"), rgb("#7cba4b")), iris=rgb("#7a4a1c"), flower=rgb("#fdfbf0"),
        fruit_shape="bell", fruit_colors=[rgb("#5fa238"), rgb("#f2b233"), rgb("#ee8a1c")], fruit_r=0.042,
        trusses=4, per_truss=1,
        portrait=(0.36, 0.0),
        face=0.92,
    ),
    "eggplant": dict(
        family="fruiting", height=0.80, head=0.084, leaves=22, leaf=0.28, leaf_type="simple",
        leaf_colors=(rgb("#55804a"), rgb("#93b06c")), iris=rgb("#c9a227"), flower=rgb("#a77bd0"),
        fruit_shape="egg", fruit_colors=[rgb("#b7c79a"), rgb("#7d4f96"), rgb("#5b2f7d")], fruit_r=0.040,
        trusses=4, per_truss=1,
        portrait=(0.42, 0.02),
        eyes=-0.32,
        face=0.92,
    ),
    # --- leafy rosettes ---
    "lettuce": dict(
        family="greens", kind="rosette", skin="lettuce", head=0.070, blade=0.185, stalk=0.0, stalk_width=0.01, leaves=23, splay=(22, 84), crown=0.026, forward=0.062,
        outline="fan", broad=0.96, droop=0.75, cup=0.42, frill=0.105, waves=6, margin=0.30, rows=52, half=5, hero=(1.04, 1.04), hero_shape=dict(frill=0.075, waves=9, margin=0.50),
        eyes=0.47, face=0.33, puff=0.34, hero_droop=-0.35, front_leaves=-1, lid=rgb("#6c9a38"),
        leaf_colors=(rgb("#b9e276"), rgb("#a6dc5c")), young=rgb("#f1fbb8"), edge=rgb("#8fd048"), hero_pale=0.55, portrait=(0.36, 0.0), iris=rgb("#7a8f2a"),
    ),
    "cabbage": dict(
        family="greens", kind="cabbage", spread=0.225, head=0.108, leaves=15, leaf_colors=(rgb("#5d9a78"), rgb("#86bd97")), edge=rgb("#cfe5c4"),
        head_colors=(rgb("#dcefc0"), rgb("#8fc389")), portrait=(0.42, -0.01), iris=rgb("#3f7f6a"),
    ),
    "kale": dict(
        family="greens", kind="rosette", skin="kale", head=0.062, blade=0.215, stalk=0.15, stalk_width=0.0085, leaves=17, splay=(34, 88), crown=0.020, forward=0.055,
        outline="oblong", broad=0.42, droop=0.85, cup=0.30, frill=0.0, waves=10, margin=0.30, rows=14, half=3, hero=(1.0, 0.62), hero_stalk=0.62, eyes=0.52, face=0.40, puff=0.26, hero_droop=0.15,
        leaf_colors=(rgb("#2f6a4a"), rgb("#4f8d58")), young=rgb("#8fbf74"), edge=rgb("#79b36c"), rib=rgb("#d5e3b4"), hero_pale=0.22, portrait=(0.42, 0.01), iris=rgb("#2f7a5a"),
        clear=0.5,
        curls=8,
        front_leaves=-1,
        hero_curls=11,
    ),
    "chard": dict(
        family="greens", kind="rosette", skin="chard", tiles=3, head=0.060, blade=0.225, stalk=0.20, stalk_width=0.0135, broad_stalk=True, raised_rib=True, leaves=15, splay=(44, 88), crown=0.024, forward=0.055,
        ribs=[rgb("#e8286a"), rgb("#ffab14"), rgb("#fbf1e0")], outline="ovate", broad=0.60, droop=0.70, cup=0.25, frill=0.055, waves=4, margin=0.35, rows=34, hero=(1.0, 0.78), hero_stalk=0.66, eyes=0.45, face=0.36,
        puff=0.30, hero_droop=0.12, leaf_colors=(rgb("#ffffff"), rgb("#f4f8e6")), young=rgb("#ffffff"), rough=0.42, gloss=0.2, portrait=(0.48, -0.03), iris=rgb("#a5305a"),
        clear=0.45,
        half=4,
    ),
    "spinach": dict(
        family="greens", kind="rosette", skin="spinach", head=0.055, blade=0.125, stalk=0.085, stalk_width=0.0052, leaves=20, splay=(20, 80), crown=0.012, forward=0.050, blush_root=True,
        outline="spoon", broad=0.98, droop=0.80, cup=-0.22, rows=14, half=4, hero=(1.02, 1.02), hero_stalk=0.55, eyes=0.45, face=0.36, puff=0.42, hero_droop=0.10,
        leaf_colors=(rgb("#2f8238"), rgb("#4ca03f")), young=rgb("#7cc255"), rib=rgb("#a9d47a"), rough=0.32, gloss=0.35, hero_pale=0.25, portrait=(0.28, 0.0), iris=rgb("#3d8a34"),
        show=0.9,
    ),
    # --- roots with a leafy top ---
    "carrot": dict(
        family="roots", kind="carrot", head=0.056, head_squash=2.55, sunk=0.10, heap=1.15, lumps=0.012, bow=0.10, eyes=0.42, face=0.94, rough=0.42, gloss=0.15,
        top="feather", leaves=8, spread=0.30, splay=(52, 86), crown=0.24, stalk=1.0, stalk_width=0.013, leaf_colors=(rgb("#4a9a3a"), rgb("#7cc248")), rib=rgb("#7fb74a"), scars=8,
        lid=rgb("#c85a10"), portrait=(0.42, 0.02), iris=rgb("#8a4a12"),
    ),
    "beet": dict(
        family="roots", kind="beet", head=0.078, head_squash=0.92, sunk=0.0, heap=0.80, lumps=0.016, tail=0.085, tail_width=0.16, tail_colors=(rgb("#7a2446"), rgb("#4d2030")), hairs=9, eyes=0.06, face=0.92, rough=0.62, gloss=0.0,
        top="blade", leaf_skin="beetleaf", painted=1.0, leaves=11, spread=0.31, splay=(46, 86), crown=0.26, stalk=0.46, stalk_width=0.021, outline="ovate", broad=0.52, droop=0.75, frill=0.06, waves=4, rows=28,
        leaf_colors=(rgb("#ffffff"), rgb("#ffffff")), rib=rgb("#b3164c"), scars=14, blush=rgb("#ff6a8a"), lid=rgb("#6a1a3c"), portrait=(0.42, 0.04), iris=rgb("#c2447a"),
    ),
    "radish": dict(
        family="roots", kind="radish", head=0.056, head_squash=1.02, sunk=0.0, heap=0.85, tail=0.090, tail_width=0.11, tail_colors=(rgb("#fdf4ef"), rgb("#e6d5cc")), hairs=4, eyes=0.10, face=0.94, rough=0.22, gloss=0.55,
        top="blade", leaf_skin="spinach", leaves=8, spread=0.20, splay=(44, 84), crown=0.18, stalk=0.40, stalk_width=0.018, outline="spoon", broad=0.62, droop=0.80, frill=0.09, waves=5, rows=30, lobes=2,
        leaf_colors=(rgb("#4f9a40"), rgb("#7fc04e")), rib=rgb("#c9dc92"), blush=rgb("#ffb3c0"), lid=rgb("#c11f45"), portrait=(0.32, 0.03), iris=rgb("#b02a55"),
    ),
    "onion": dict(
        family="roots", kind="onion", head=0.080, head_squash=0.96, sunk=0.0, heap=0.62, tail=0.026, tail_width=0.10, tail_colors=(rgb("#e9dcbc"), rgb("#c9b58c")), hairs=0, beard=44, eyes=-0.06, face=0.88, rough=0.34, gloss=0.30,
        neck=0.85, neck_width=0.23, paper=(rgb("#d9a259"), rgb("#eac98c")), peels=4, top="pipe", leaves=8, spread=0.34, splay=(56, 86), crown=0.1, droop=0.5, stalk_width=0.021,
        leaf_colors=(rgb("#4f8f62"), rgb("#7fb67a")), rib=rgb("#6fae66"), lid=rgb("#a8662a"), portrait=(0.42, 0.05), iris=rgb("#8a5a1a"),
    ),
    # --- climbers ---
    "beans": dict(
        family="climbing", head_kind="bean", height=1.62, head=0.036, long=0.46, drop=0.42, leaves=48, leaf=0.125, leaf_type="three", broad=0.80, leaf_colors=(rgb("#478c3b"), rgb("#8cc653")), stem_colors=VINE,
        pods=13, pod=(0.19, 0.0090, 7), pod_colors=(rgb("#7ab648"), rgb("#98cc5c")), flower=rgb("#b77ad6"), head_colors=(rgb("#6fb23e"), rgb("#a5db62")), portrait=(0.56, -0.08), iris=rgb("#7a4aa0"),
        eye=1.15,
    ),
    "peas": dict(
        family="climbing", head_kind="pod", height=1.26, head=0.056, long=0.40, drop=0.12, leaves=45, leaf=0.085, leaf_type="three", broad=0.72, leaf_colors=(rgb("#5c9f58"), rgb("#9fd07a")), stem_colors=VINE,
        pods=13, pod=(0.105, 0.0115, 5), pod_colors=(rgb("#8fca52"), rgb("#a9d968")), flower=rgb("#f6b6d2"), tendrils=True, shell=(rgb("#5fa63a"), rgb("#7fc250")), head_colors=(rgb("#7cc63c"), rgb("#b5ea6c")),
        portrait=(0.50, 0.0), iris=rgb("#3f8a3a"),
    ),
    "cucumber": dict(
        family="climbing", head_kind="cuke", leaf_texture="palmate", height=1.50, head=0.056, long=0.42, drop=0.36, leaves=33, leaf=0.17, leaf_type="palm", leaf_colors=(rgb("#4c8f3c"), rgb("#83bd4e")), stem_colors=VINE,
        pods=9, pod=(0.18, 0.024, 1), pod_colors=(rgb("#4f8f3a"), rgb("#8abb58")), flower=rgb("#f8d23c"), tendrils=True, head_colors=(rgb("#3f8038"), rgb("#7db450")), portrait=(0.54, -0.07), iris=rgb("#2f7a3a"),
    ),
    # --- bushy herbs ---
    "basil": dict(
        family="herb", skin="basil", height=0.27, spread=0.125, head=0.055, leaf=0.098, shoots=9, outline="ovate", broad=0.72, dome=0.42, droop=0.95, stem_colors=(rgb("#8fb75c"), rgb("#b3d67e")),
        leaf_colors=(rgb("#35882f"), rgb("#58ad3c")), young=rgb("#a5df62"), top=0.150, hero=(1.02, 0.86), puff=0.46, eyes=0.42, face=0.31, rough=0.30, gloss=0.40, portrait=(0.36, 0.0), iris=rgb("#3f7a30"),
    ),
    "mint": dict(
        family="herb", skin="mint", height=0.27, spread=0.140, head=0.052, leaf=0.082, shoots=10, outline="lance", broad=0.60, dome=0.14, droop=0.70, saw=8, bite=0.20, stem_colors=(rgb("#7d4f58"), rgb("#9a8a6a")),
        leaf_colors=(rgb("#2f8f62"), rgb("#4fb27a")), young=rgb("#9fe3a8"), flower=rgb("#b48fdc"), spikes=(2, 4, 6, 8), top=0.150, hero=(1.04, 0.82), puff=0.28, eyes=0.44, face=0.29, rough=0.62, gloss=0.0,
        portrait=(0.36, 0.0), iris=rgb("#2a8a6a"),
    ),
    # --- fruit on the ground ---
    "squash": dict(
        family="sprawling", leaf_texture="palmate", head=0.175, head_squash=0.78, dimple=0.26, ribs=10, rib_depth=0.17,
        leaves=16, leaf=0.180, leaf_type="palm", lobes=5, depth=0.22, reach=0.50, stalk=0.0085, forward=0.24,
        leaf_colors=(rgb("#4b8a40"), rgb("#86b957")), stem_colors=VINE, flower=rgb("#ffb422"), cap="stub",
        fruit_colors=[rgb("#8fae4a"), rgb("#e8a53a"), rgb("#f0801e")], groove=rgb("#b84f12"), fruit_r=0.070,
        side_fruit=2, iris=rgb("#5d7f2c"),
        skin="pumpkin",
        rough=0.40,
        gloss=0.20,
        stub=(0.62, 0.15, 7),
        face=0.86,
        portrait=(0.62, 0.02),
    ),
    "zucchini": dict(
        family="sprawling", leaf_texture="palmate", head=0.064, head_squash=3.9, neck=0.12, ribs=6, rib_depth=0.05,
        leaves=12, leaf=0.150, leaf_type="palm", lobes=5, depth=0.44, reach=0.46, stalk=0.0090, forward=0.20,
        leaf_colors=(rgb("#3f8040"), rgb("#7aae58")), stem_colors=VINE, flower=rgb("#ffb422"), cap="stub",
        fruit_colors=[rgb("#8dbb58"), rgb("#5b9640"), rgb("#3f7f38")], groove=rgb("#2c5f2c"), flecks=True,
        fruit_r=0.034, side_fruit=2, iris=rgb("#c99a22"),
        lying=True,
        skin="zucchini",
        rough=0.26,
        gloss=0.40,
        portrait=(0.62, 0.06),
        eye=1.2,
    ),
    "watermelon": dict(
        family="sprawling", leaf_texture="palmate", head=0.180, head_squash=0.90, leaves=13, leaf=0.125,
        leaf_type="palm", lobes=7, depth=0.52, reach=0.48, stalk=0.0065, forward=0.25,
        leaf_colors=(rgb("#578f5a"), rgb("#8fb97a")), stem_colors=VINE, flower=rgb("#f8dc4a"), cap="stub",
        fruit_colors=[rgb("#ffffff"), rgb("#ffffff"), rgb("#ffffff")], groove=rgb("#d5e6c5"), stripes=9,
        fruit_r=0.075, side_fruit=1, iris=rgb("#d0405a"), lid=rgb("#3f8a48"),
        skin="watermelon",
        rough=0.26,
        gloss=0.40,
        face=0.84,
        stub=(0.40, 0.085, 7),
        portrait=(0.62, 0.02),
    ),
    "strawberry": dict(
        family="sprawling", head=0.082, head_squash=1.20, taper=0.62, dimple=0.12, leaves=15, leaf=0.075,
        leaf_type="three", lobes=3, depth=0.2, reach=0.20, stalk=0.0032, forward=0.13,
        leaf_colors=(rgb("#3f8f3c"), rgb("#7cc04e")), stem_colors=(rgb("#8fae55"), rgb("#b9d27c")),
        flower=rgb("#ffffff"), cap="collar", fruit_colors=[rgb("#d9e6a0"), rgb("#f58a6a"), rgb("#e8283a")],
        groove=rgb("#b01527"), fruit_r=0.030, side_fruit=4, seeds=True, iris=rgb("#4f8f34"), face_pitch=0.18,
        skin="strawberry",
        rough=0.26,
        gloss=0.45,
        face=0.80,
        eyes=0.10,
        portrait=(0.32, 0.01),
    ),
    # --- shade ---
    "fern": dict(
        family="fern", head=0.056, leaves=15, reach=0.50, neck=0.17,
        leaf_colors=(rgb("#3a8548"), rgb("#67b25e")), young=rgb("#a5dc78"), stem_colors=(rgb("#7a6a3a"), rgb("#8fbf62")),
        coil_colors=(rgb("#8a9a48"), rgb("#a8d468")), head_colors=(rgb("#c4ec92"), rgb("#8ccb66")), iris=rgb("#3a8a5a"),
        portrait=(0.42, 0.0),
    ),
    # --- flowers ---
    "sunflower": dict(
        family="bloom", kind="sunflower", height=1.75, head=0.115, petal=0.115, leaves=16, leaf=0.31,
        leaf_colors=(rgb("#477f34"), rgb("#8abb4a")), stem_colors=(rgb("#5f8a3a"), rgb("#98b957")),
        petal_colors=(rgb("#f29a0c"), rgb("#ffd21f")), iris=rgb("#4f8f34"),
        portrait=(0.56, -0.01),
    ),
    "marigold": dict(
        family="bloom", kind="marigold", height=0.36, spread=0.125, head=0.043, leaf=0.092, blooms=5, bloom=0.036,
        leaf_colors=(rgb("#2f7a35"), rgb("#62ac46")), stem_colors=(rgb("#6f7f3a"), rgb("#8fae50")),
        petal_colors=(rgb("#e85d0c"), rgb("#ff9a14")), iris=rgb("#7a4a1c"),
        portrait=(0.26, -0.01),
    ),
    "lavender": dict(
        family="bloom", kind="lavender", height=0.50, head=0.036, head_squash=2.25, stalks=23, leaf=0.075,
        leaf_colors=(rgb("#7d9a80"), rgb("#b0c4a4")), stem_colors=(rgb("#7f9468"), rgb("#a9bd86")),
        petal_colors=(rgb("#6a48b8"), rgb("#a585ea")), iris=rgb("#6a3fc0"),
        portrait=(0.34, 0.0),
    ),
    # --- blades and ground cover ---
    "corn": dict(
        family="grass", kind="corn", leaf_texture="parallel", height=1.90, head=0.082, head_squash=1.72, ear=0.54, leaves=13, leaf=0.58,
        leaf_colors=(rgb("#3f8a3a"), rgb("#86bd4c")), stem_colors=(rgb("#6d9a42"), rgb("#a5c763")),
        fruit_colors=[rgb("#f1efbe"), rgb("#fbd23a"), rgb("#f9bf1d")], iris=rgb("#3f8a3a"),
        portrait=(0.52, 0.02),
    ),
    "grass": dict(
        family="grass", kind="grass", leaf_texture="parallel", height=0.150, spread=0.115, head=0.043, blades=330, seed_heads=7,
        leaf_colors=(rgb("#3c8a34"), rgb("#7cc24a")), head_colors=(rgb("#b9e57a"), rgb("#77bd48")), iris=rgb("#3f7a30"),
        blade=0.0085,
        portrait=(0.30, 0.03),
    ),
    "clover": dict(
        family="grass", kind="clover", height=0.115, spread=0.165, head=0.033, leaves=46, leaf=0.037, blooms=5,
        leaf_colors=(rgb("#2f8238"), rgb("#58ad48")), stem_colors=(rgb("#7fa650"), rgb("#a9cc72")), iris=rgb("#3a8a3a"),
        trefoil=0.072,
        portrait=(0.27, 0.0),
    ),
    # --- crowns, bulbs and stalks ---
    "broccoli": dict(
        family="leafy", kind="broccoli", leaf_texture="cabbage", head=0.074, trunk=0.190, dome=0.150, florets=92, floret=0.215, spread=0.27, leaves=13, splay=(8, 40), clear=0.80, stalk=0.34, stalk_width=0.030,
        crown_colors=(rgb("#5f9f48"), rgb("#23592f")), head_colors=(rgb("#c3e096"), rgb("#8fc066")), leaf_colors=(rgb("#4f8a68"), rgb("#7cb088")), young=rgb("#a3cf96"), rib=rgb("#c9dfb0"),
        outline="ovate", broad=0.60, droop=0.70, portrait=(0.50, 0.05), iris=rgb("#2f7a3a"),
    ),
    "cauliflower": dict(
        family="leafy", kind="cauliflower", leaf_texture="cabbage", head=0.112, head_squash=0.90, florets=150, floret=0.20, forward=0.045, spread=0.33, leaves=17, splay=(46, 82), clear=0.90, stalk=0.26, stalk_width=0.032,
        crown_colors=(rgb("#fffaea"), rgb("#dccca0")), head_colors=(rgb("#fff8e4"), rgb("#efe1ba")), leaf_colors=(rgb("#5d9668"), rgb("#8dbd86")), young=rgb("#cfe8a8"), rib=rgb("#e3efc8"),
        outline="fan", broad=0.74, droop=0.60, portrait=(0.46, 0.0), iris=rgb("#5f8f3f"),
    ),
    "celery": dict(
        family="greens", kind="celery", head=0.066, stalk=0.345, stalk_width=0.029, top=0.150, stem_colors=(rgb("#c3e08c"), rgb("#8dc25a")), leaf_colors=(rgb("#3f8f35"), rgb("#7fc04a")), young=rgb("#d3ec8c"),
        portrait=(0.56, 0.10), iris=rgb("#4f9034"),
    ),
    "parsley": dict(
        family="greens", kind="parsley", head=0.047, stem=0.135, dome=0.098, tufts=62, leaf_colors=(rgb("#2a7d31"), rgb("#4fa53c")), young=rgb("#8fd257"), edge=rgb("#79c44c"),
        stem_colors=(rgb("#a9d47a"), rgb("#7fbb52")), head_colors=(rgb("#8ccb5a"), rgb("#4f9d40")), portrait=(0.33, -0.03), iris=rgb("#2f8a36"),
    ),
    "garlic": dict(
        family="roots", kind="garlic", head=0.068, head_squash=0.92, sunk=0.0, heap=0.60, tail=0.024, tail_width=0.10, tail_colors=(rgb("#e9dcbc"), rgb("#c9b58c")), hairs=0, beard=40, eyes=-0.16, face=0.88, rough=0.46, gloss=0.12,
        neck=1.35, neck_width=0.25, paper=(rgb("#f6efe4"), rgb("#e3d6c4")), peels=2, top="strap", leaves=7, spread=0.34, splay=(56, 86), crown=0.1, broad=0.062, droop=0.95,
        leaf_colors=(rgb("#5a9a5e"), rgb("#9acb80")), rib=rgb("#9acb80"), lid=rgb("#cbb9ab"), portrait=(0.40, 0.05), iris=rgb("#8a5aa0"),
    ),
    "turnip": dict(
        family="roots", kind="turnip", head=0.092, head_squash=0.86, sunk=0.0, heap=0.65, tail=0.075, tail_width=0.12, tail_colors=(rgb("#f3eadb"), rgb("#cdb898")), hairs=7, eyes=0.12, face=0.80, rough=0.34, gloss=0.30,
        top="blade", leaf_skin="spinach", leaves=10, spread=0.27, splay=(48, 86), crown=0.16, stalk=0.42, stalk_width=0.017, outline="oblong", broad=0.44, droop=0.65, frill=0.10, waves=5, rows=30, lobes=3,
        leaf_colors=(rgb("#458f3c"), rgb("#86c452")), rib=rgb("#b9d486"), scars=6, lid=rgb("#a34a90"), portrait=(0.42, 0.04), iris=rgb("#8a2f80"),
    ),
    # --- a berry bush and a netted melon ---
    "blueberry": dict(
        family="shrubs", kind="blueberry", height=0.66, spread=0.22, head=0.082, stems=8, leaf=0.066,
        leaf_colors=(rgb("#3f8a52"), rgb("#7fb96a")), iris=rgb("#3f5fb0"), flower=rgb("#fdf6f0"),
        fruit_shape="berry", fruit_colors=[rgb("#b7cf8a"), rgb("#b5688f"), rgb("#4a5cb4")], fruit_r=0.0165,
        portrait=(0.36, 0.0),
    ),
    "melon": dict(
        family="sprawling", leaf_texture="palmate", netted=True, head=0.158, head_squash=0.94, ribs=10, rib_depth=0.045, leaves=14, leaf=0.135,
        leaf_type="palm", lobes=5, depth=0.14, reach=0.46, stalk=0.0065, forward=0.25,
        leaf_colors=(rgb("#4f9148"), rgb("#8cbf60")), stem_colors=VINE, flower=rgb("#f9d53e"), cap="stub",
        fruit_colors=[rgb("#a6c37a"), rgb("#d9c07c"), rgb("#edc68c")], groove=rgb("#9aa25e"), fruit_r=0.068, side_fruit=1, iris=rgb("#d07a2a"),
        skin="cantaloupe",
        rough=0.66,
        gloss=0.0,
        face=0.84,
        stub=(0.34, 0.12, 8),
        portrait=(0.56, 0.02),
    ),
    # --- tubers ---
    "potato": dict(
        family="shrubs", kind="potato", height=0.46, mound=0.150, head=0.080, head_squash=1.42, stems=6, leaves=5, leaf=0.165, blooms=4,
        leaf_colors=(rgb("#3a7d3a"), rgb("#78b052")), flower=rgb("#f6effc"), head_colors=(rgb("#e8c088"), rgb("#b98348")), iris=rgb("#6a4a24"),
        portrait=(0.46, 0.05),
    ),
    "sweetpotato": dict(
        family="shrubs", kind="sweetpotato", mound=0.150, head=0.066, head_squash=2.55, leaves=19, leaf=0.105, reach=0.165, run=0.34,
        leaf_colors=(rgb("#3b8440"), rgb("#7dba50")), stem_colors=(rgb("#7a4a5c"), rgb("#8fae5c")), flower=rgb("#f7d9ee"),
        head_colors=(rgb("#cf7f58"), rgb("#93404a")), iris=rgb("#9a4a2a"),
        portrait=(0.46, 0.05),
    ),
}


def _type(of, **changes):
    """One type of a crop: the same plant with its own leaves."""
    return {**CROPS[of], **changes}


# Types of one plant that nobody would mistake for each other in a bed. The scan page names them, so they look the part.
CROPS |= {
    "lettuce-red": _type(
        "lettuce", leaf_colors=(rgb("#c23a5e"), rgb("#b81f4e")), young=rgb("#d98a78"), edge=rgb("#8a1038"), hero_pale=0.0, lid=rgb("#7d2440"), iris=rgb("#8fae3a"),
        frill=0.125, waves=7, leaves=21, splay=(18, 80),
    ),
    "lettuce-cos": _type(
        "lettuce", outline="spoon", broad=0.52, blade=0.265, leaves=17, splay=(48, 87), droop=0.30, cup=0.55, frill=0.020, waves=3, margin=0.40, rows=22, half=5,
        hero=(0.98, 0.72), hero_shape=dict(frill=0.012, waves=3, margin=0.5), eyes=0.50, puff=0.30, hero_droop=-0.10, forward=0.050,
        leaf_colors=(rgb("#cfe89a"), rgb("#9fcf5c")), young=rgb("#f0f9c4"), edge=rgb("#8fc452"), hero_pale=0.35, portrait=(0.42, 0.0),
    ),
    "lettuce-frilly": _type(
        "lettuce", leaf_colors=(rgb("#fbff8c"), rgb("#f2ff5e")), young=rgb("#ffffc0"), edge=rgb("#e6ff4a"), frill=0.150, waves=9, margin=0.22, leaves=27, blade=0.165,
        hero_shape=dict(frill=0.110, waves=12, margin=0.40), lid=rgb("#7fae2c"),
    ),
    "lettuce-head": _type(
        "lettuce", outline="spoon", broad=1.10, blade=0.165, leaves=20, splay=(8, 80), droop=0.10, cup=0.95, clear=1.0, front_leaves=-1, forward=0.085, frill=0.018, waves=3, margin=0.40, rows=22,
        hero=(0.96, 1.06), hero_shape=dict(frill=0.012, waves=3, margin=0.5), leaf_colors=(rgb("#e2f2ae"), rgb("#b6dc7c")), young=rgb("#f6fbc6"), edge=rgb("#a9d46c"), eyes=0.62, portrait=(0.36, 0.0),
    ),
    "cabbage-red": _type(
        "cabbage", leaf_colors=(rgb("#6a4a78"), rgb("#84618f")), edge=rgb("#b7a0c4"), head_colors=(rgb("#a56aa0"), rgb("#6e2f68")), iris=rgb("#7a4f92"),
    ),
}
