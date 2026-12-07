"""Village building renders: one fixed camera, light and scale for every building.

Run headless:
    blender -b -P tools/village-art/render_building.py -- forge out_dir

Writes <building>_<stage>.png (stage 1-4) with a transparent background and
<building>.json with the anchor the client needs.

THE CONTRACT WITH THE MAP (client_web/src/lib/village/iso.ts):
  - true 2:1 isometric: an orthographic camera tilted 60 degrees from vertical
    and turned 45 degrees, so one grid tile is a diamond exactly twice as
    wide as it is tall;
  - one tile is TILE_PX (128) pixels wide in the image;
  - the footprint's centre on the ground lands at the anchor pixel written in
    the manifest, so the client places the image by that point.
Every building shares this file's camera and light, which is what keeps forty
images looking like one village. Models are built from primitives here; the
painted look comes from the stylisation pass afterwards, not from this script.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

TILE_PX = 128
PX_PER_UNIT = TILE_PX / math.sqrt(2)  # a tile's diagonal is the image width of its diamond


# ----------------------------------------------------------------------------
# Scene
# ----------------------------------------------------------------------------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    # AgX keeps bright thatch and lit stone from clipping to flat white.
    transforms = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in transforms else "Standard"
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.75, 0.78, 0.85, 1)
    bg.inputs[1].default_value = 0.35
    scene.world = world
    return scene


def camera_and_light(scene, size, width_px, height_px, anchor_y_px):
    """Camera over the footprint centre; the centre lands at (width/2, anchor_y)."""
    scene.render.resolution_x = width_px
    scene.render.resolution_y = height_px
    centre = Vector((size / 2, size / 2, 0))
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(width_px, height_px) / PX_PER_UNIT
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    direction = cam.rotation_euler.to_matrix() @ Vector((0, 0, 1))
    cam.location = centre + direction * 40
    # Shift so the ground centre sits at anchor_y instead of the image centre.
    # Shift is a fraction of the larger image side.
    cam_data.shift_y = (anchor_y_px - height_px / 2) / max(width_px, height_px)
    scene.camera = cam

    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = 1.4
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new("Sun", sun_data)
    scene.collection.objects.link(sun)
    # Light from the upper left of the screen, the same for every building.
    sun.rotation_euler = (math.radians(50), 0, math.radians(-20))


# ----------------------------------------------------------------------------
# Building blocks
# ----------------------------------------------------------------------------

_materials = {}


def mat(name, rgb, rough=0.85):
    if name in _materials:
        return _materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    _materials[name] = m
    return m


def emissive(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Emission Color"].default_value = (*rgb, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
    return m


def box(x, y, z, sx, sy, sz, material, rot_z=0.0):
    """A box with its bottom-left-front corner at (x, y, z)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x + sx / 2, y + sy / 2, z + sz / 2))
    obj = bpy.context.object
    obj.scale = (sx, sy, sz)
    obj.rotation_euler.z = rot_z
    obj.data.materials.append(material)
    return obj


def cylinder(x, y, z, radius, depth, material, vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=(x, y, z + depth / 2))
    obj = bpy.context.object
    obj.data.materials.append(material)
    return obj


def gable_roof(x, y, z, sx, sy, height, overhang, material, ridge_along_x=True):
    """A pitched roof as a prism over the rectangle (x, y, sx, sy)."""
    x0, y0 = x - overhang, y - overhang
    x1, y1 = x + sx + overhang, y + sy + overhang
    if ridge_along_x:
        ym = (y0 + y1) / 2
        verts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (x0, ym, z + height), (x1, ym, z + height)]
        faces = [(0, 1, 5, 4), (3, 4, 5, 2), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    else:
        xm = (x0 + x1) / 2
        verts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (xm, y0, z + height), (xm, y1, z + height)]
        faces = [(0, 4, 5, 3), (1, 2, 5, 4), (0, 1, 4), (3, 5, 2), (0, 3, 2, 1)]
    mesh = bpy.data.meshes.new("roof")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("roof", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


# ----------------------------------------------------------------------------
# The Forge, four stages. Footprint 3x3 (VillageLayout.FootprintOf).
# Slavic village smithy: log walls, thatch giving way to wooden shingles,
# a stone hearth chimney that grows, an anvil in the yard.
# ----------------------------------------------------------------------------

def forge(stage):
    timber = mat("timber", (0.42, 0.27, 0.15))
    timber_dark = mat("timber_dark", (0.28, 0.17, 0.09))
    thatch = mat("thatch", (0.72, 0.58, 0.30))
    shingle = mat("shingle", (0.45, 0.22, 0.14))
    stone = mat("stone", (0.50, 0.49, 0.46))
    stone_dark = mat("stone_dark", (0.33, 0.32, 0.31))
    iron = mat("iron", (0.18, 0.18, 0.2), rough=0.4)
    dirt = mat("dirt", (0.40, 0.31, 0.20))
    fire = emissive("fire", (1.0, 0.45, 0.1), 6.0 + stage * 2)
    cloth = mat("cloth", (0.62, 0.10, 0.08))

    # Yard: packed earth over the whole footprint.
    box(0.05, 0.05, 0, 2.9, 2.9, 0.04, dirt)

    if stage == 1:
        # A lean log shed with a thatched roof and a clay-stone hearth.
        box(0.5, 0.9, 0.04, 1.4, 1.3, 0.55, timber)
        gable_roof(0.5, 0.9, 0.59, 1.4, 1.3, 0.45, 0.12, thatch)
        box(1.95, 1.2, 0.04, 0.35, 0.35, 0.75, stone)
        cylinder(1.75, 0.45, 0.04, 0.12, 0.25, timber_dark)  # anvil stump
        box(1.66, 0.38, 0.29, 0.22, 0.12, 0.08, iron)
    elif stage == 2:
        # A proper log smithy, stone chimney, an open front lean-to.
        box(0.35, 0.9, 0.04, 1.7, 1.5, 0.7, timber)
        gable_roof(0.35, 0.9, 0.74, 1.7, 1.5, 0.55, 0.14, thatch)
        box(2.1, 1.3, 0.04, 0.45, 0.45, 1.3, stone)
        box(2.17, 1.37, 1.34, 0.31, 0.31, 0.15, stone_dark)
        box(0.35, 0.35, 0.04, 0.08, 0.08, 0.6, timber_dark)  # lean-to posts
        box(1.97, 0.35, 0.04, 0.08, 0.08, 0.6, timber_dark)
        gable_roof(0.35, 0.35, 0.64, 1.7, 0.55, 0.12, 0.05, thatch)
        box(1.0, 0.5, 0.04, 0.4, 0.3, 0.25, stone)  # forge hearth
        box(1.08, 0.58, 0.29, 0.24, 0.14, 0.03, fire)
        cylinder(1.75, 0.55, 0.04, 0.12, 0.25, timber_dark)
        box(1.66, 0.48, 0.29, 0.22, 0.12, 0.08, iron)
    elif stage == 3:
        # Stone ground floor, log upper walls, shingles, a glowing forge.
        box(0.3, 0.8, 0.04, 1.9, 1.7, 0.45, stone)
        box(0.3, 0.8, 0.49, 1.9, 1.7, 0.5, timber)
        gable_roof(0.3, 0.8, 0.99, 1.9, 1.7, 0.7, 0.15, shingle)
        box(2.15, 1.25, 0.04, 0.55, 0.55, 1.75, stone)
        box(2.22, 1.32, 1.79, 0.41, 0.41, 0.15, stone_dark)
        box(0.3, 0.25, 0.04, 0.1, 0.1, 0.75, timber_dark)
        box(2.1, 0.25, 0.04, 0.1, 0.1, 0.75, timber_dark)
        gable_roof(0.3, 0.25, 0.79, 1.9, 0.6, 0.15, 0.05, shingle)
        box(0.8, 0.4, 0.04, 0.55, 0.35, 0.3, stone)
        box(0.88, 0.48, 0.34, 0.39, 0.19, 0.03, fire)
        box(1.45, 0.4, 0.04, 0.3, 0.25, 0.2, timber_dark)  # bellows
        cylinder(1.95, 0.5, 0.04, 0.13, 0.27, timber_dark)
        box(1.85, 0.43, 0.31, 0.24, 0.13, 0.09, iron)
    else:
        # The master smithy: two storeys, carved gable, two chimneys, a banner.
        box(0.2, 0.75, 0.04, 2.1, 1.85, 0.55, stone)
        box(0.2, 0.75, 0.59, 2.1, 1.85, 0.65, timber)
        box(0.2, 0.73, 1.0, 2.1, 0.04, 0.05, timber_dark)  # carved band
        gable_roof(0.2, 0.75, 1.24, 2.1, 1.85, 0.85, 0.16, shingle)
        box(2.2, 1.2, 0.04, 0.6, 0.6, 2.2, stone)
        box(2.27, 1.27, 2.24, 0.46, 0.46, 0.18, stone_dark)
        box(0.35, 2.1, 0.04, 0.4, 0.4, 2.05, stone)
        box(0.4, 2.15, 2.09, 0.3, 0.3, 0.14, stone_dark)
        box(0.2, 0.15, 0.04, 0.12, 0.12, 0.85, timber_dark)
        box(2.18, 0.15, 0.04, 0.12, 0.12, 0.85, timber_dark)
        gable_roof(0.2, 0.15, 0.89, 2.1, 0.65, 0.18, 0.06, shingle)
        box(0.7, 0.3, 0.04, 0.65, 0.4, 0.32, stone)
        box(0.78, 0.38, 0.36, 0.49, 0.24, 0.03, fire)
        box(1.45, 0.3, 0.04, 0.32, 0.28, 0.22, timber_dark)
        cylinder(2.0, 0.45, 0.04, 0.14, 0.28, timber_dark)
        box(1.89, 0.38, 0.32, 0.26, 0.14, 0.1, iron)
        box(2.6, 0.2, 0.04, 0.04, 0.04, 1.3, timber_dark)  # banner pole
        box(2.62, 0.2, 0.85, 0.02, 0.3, 0.42, cloth)


BUILDINGS = {
    # id: (footprint, builder, image width, image height, anchor y)
    "forge": (3, forge, 448, 512, 380),
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    name = argv[0] if argv else "forge"
    out_dir = os.path.abspath(argv[1] if len(argv) > 1 else "village-art-out")
    os.makedirs(out_dir, exist_ok=True)
    size, build, width, height, anchor_y = BUILDINGS[name]
    for stage in (1, 2, 3, 4):
        scene = reset()
        _materials.clear()
        camera_and_light(scene, size, width, height, anchor_y)
        build(stage)
        scene.render.filepath = os.path.join(out_dir, f"{name}_{stage}.png")
        bpy.ops.render.render(write_still=True)
    with open(os.path.join(out_dir, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump({"footprint": size, "tilePx": TILE_PX, "width": width, "height": height,
                   "anchor": {"x": width / 2, "y": anchor_y}}, f, indent=2)


main()
