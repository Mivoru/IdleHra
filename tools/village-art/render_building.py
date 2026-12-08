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


def pyramid(x, y, z, sx, sy, height, overhang, material):
    """A four-sided (hip) roof rising to a point over the rectangle."""
    x0, y0, x1, y1 = x - overhang, y - overhang, x + sx + overhang, y + sy + overhang
    verts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), ((x0 + x1) / 2, (y0 + y1) / 2, z + height)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)]
    mesh = bpy.data.meshes.new("pyr")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("pyr", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def sphere(x, y, z, radius, material, squash=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=radius, location=(x, y, z))
    obj = bpy.context.object
    obj.scale.z = squash
    obj.data.materials.append(material)
    return obj


def cone(x, y, z, radius, depth, material, vertices=12):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, depth=depth, location=(x, y, z + depth / 2))
    obj = bpy.context.object
    obj.data.materials.append(material)
    return obj


def fence(x0, y0, x1, y1, height, material, step=0.22):
    """A row of stakes with one rail, from (x0, y0) to (x1, y1)."""
    length = math.hypot(x1 - x0, y1 - y0)
    n = max(2, int(length / step) + 1)
    for i in range(n):
        t = i / (n - 1)
        box(x0 + (x1 - x0) * t - 0.03, y0 + (y1 - y0) * t - 0.03, 0.04, 0.06, 0.06, height, material)
    if abs(x1 - x0) >= abs(y1 - y0):
        box(min(x0, x1), y0 - 0.015, 0.04 + height * 0.6, abs(x1 - x0), 0.03, 0.04, material)
    else:
        box(x0 - 0.015, min(y0, y1), 0.04 + height * 0.6, 0.03, abs(y1 - y0), 0.04, material)


def palette(stage=1):
    """The shared materials: one palette for the whole village."""
    return dict(
        timber=mat("timber", (0.42, 0.27, 0.15)),
        timber_dark=mat("timber_dark", (0.28, 0.17, 0.09)),
        log=mat("log", (0.50, 0.34, 0.19)),
        thatch=mat("thatch", (0.72, 0.58, 0.30)),
        shingle=mat("shingle", (0.45, 0.22, 0.14)),
        stone=mat("stone", (0.50, 0.49, 0.46)),
        stone_dark=mat("stone_dark", (0.33, 0.32, 0.31)),
        rock=mat("rock", (0.42, 0.40, 0.37)),
        iron=mat("iron", (0.18, 0.18, 0.2), rough=0.4),
        dirt=mat("dirt", (0.40, 0.31, 0.20)),
        cloth=mat("cloth", (0.62, 0.10, 0.08)),
        gold=mat("gold", (0.80, 0.62, 0.20), rough=0.35),
        leaf=mat("leaf", (0.22, 0.38, 0.14)),
        light=emissive("light", (1.0, 0.72, 0.35), 3.0),
        fire=emissive("fire", (1.0, 0.45, 0.1), 6.0 + stage * 2),
        water=mat("water", (0.20, 0.35, 0.45), rough=0.1),
    )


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


# ----------------------------------------------------------------------------
# The other eight buildings (2026-12-08). Same conventions as the Forge: the
# footprint spans 0..S on x and y, the camera sees the -y face (front left on
# screen) and the +x face (front right), so doors, porches and props face -y.
# Every stage must show the building's JOB growing, not only its size.
# ----------------------------------------------------------------------------

def town_hall(stage):
    m = palette(stage)
    box(0.05, 0.05, 0, 3.9, 3.9, 0.04, m["dirt"])
    if stage == 1:
        # The elders' longhouse: one log hall, thatch, a carved post in front.
        box(0.8, 1.4, 0.04, 2.4, 1.6, 0.7, m["log"])
        gable_roof(0.8, 1.4, 0.74, 2.4, 1.6, 0.7, 0.15, m["thatch"])
        box(1.9, 0.6, 0.04, 0.16, 0.16, 1.0, m["timber_dark"])
        fence(0.4, 0.4, 1.4, 0.4, 0.35, m["timber_dark"])
    elif stage == 2:
        # A bigger hall with a porch on posts and a fire pit for gatherings.
        box(0.6, 1.4, 0.04, 2.8, 1.9, 0.85, m["log"])
        gable_roof(0.6, 1.4, 0.89, 2.8, 1.9, 0.85, 0.16, m["shingle"])
        for px in (0.7, 1.6, 2.4, 3.3):
            box(px, 0.75, 0.04, 0.1, 0.1, 0.7, m["timber_dark"])
        gable_roof(0.6, 0.75, 0.74, 2.8, 0.65, 0.18, 0.05, m["shingle"])
        cylinder(3.3, 0.35, 0.04, 0.22, 0.08, m["stone"])
        box(3.2, 0.25, 0.12, 0.2, 0.2, 0.04, m["fire"])
    elif stage == 3:
        # Stone footing, log hall, a wooden watchtower at the back corner.
        box(0.5, 1.3, 0.04, 2.9, 2.1, 0.4, m["stone"])
        box(0.5, 1.3, 0.44, 2.9, 2.1, 0.75, m["log"])
        gable_roof(0.5, 1.3, 1.19, 2.9, 2.1, 0.95, 0.17, m["shingle"])
        box(0.35, 2.9, 0.04, 0.9, 0.9, 2.3, m["log"])
        pyramid(0.35, 2.9, 2.34, 0.9, 0.9, 0.8, 0.1, m["shingle"])
        for px in (0.6, 1.5, 2.4, 3.3):
            box(px, 0.7, 0.04, 0.1, 0.1, 0.75, m["timber_dark"])
        gable_roof(0.5, 0.7, 0.79, 2.9, 0.6, 0.2, 0.05, m["shingle"])
        box(3.55, 0.3, 0.04, 0.05, 0.05, 1.5, m["timber_dark"])
        box(3.57, 0.3, 1.0, 0.02, 0.35, 0.45, m["cloth"])
    else:
        # The seat of the village: two storeys, a tall tower with an onion
        # dome, carved gables, banners, a stone stair.
        box(0.4, 1.2, 0.04, 3.1, 2.3, 0.55, m["stone"])
        box(0.4, 1.2, 0.59, 3.1, 2.3, 0.75, m["log"])
        box(0.4, 1.2, 1.34, 3.1, 2.3, 0.55, m["log"])
        gable_roof(0.4, 1.2, 1.89, 3.1, 2.3, 1.1, 0.18, m["shingle"])
        box(0.3, 2.8, 0.04, 1.0, 1.0, 3.0, m["stone"])
        box(0.3, 2.8, 3.04, 1.0, 1.0, 0.5, m["log"])
        cylinder(0.8, 3.3, 3.54, 0.42, 0.2, m["shingle"])
        sphere(0.8, 3.3, 3.95, 0.45, m["gold"], squash=1.2)
        cone(0.8, 3.3, 4.3, 0.16, 0.5, m["gold"])
        for px in (0.5, 1.5, 2.5, 3.4):
            box(px, 0.65, 0.04, 0.12, 0.12, 0.85, m["timber_dark"])
        gable_roof(0.4, 0.65, 0.89, 3.1, 0.55, 0.22, 0.06, m["shingle"])
        box(1.6, 0.25, 0.04, 0.8, 0.4, 0.12, m["stone"])
        for bx in (0.2, 3.7):
            box(bx, 0.2, 0.04, 0.05, 0.05, 1.9, m["timber_dark"])
            box(bx + 0.02, 0.2, 1.25, 0.02, 0.4, 0.6, m["cloth"])


def inn(stage):
    m = palette(stage)
    box(0.05, 0.05, 0, 2.9, 2.9, 0.04, m["dirt"])
    if stage == 1:
        # A roadside hut that takes in travellers: bench, barrel, lit window.
        box(0.6, 1.0, 0.04, 1.6, 1.3, 0.6, m["log"])
        gable_roof(0.6, 1.0, 0.64, 1.6, 1.3, 0.5, 0.12, m["thatch"])
        box(0.9, 0.98, 0.3, 0.25, 0.03, 0.2, m["light"])
        box(1.4, 0.6, 0.04, 0.6, 0.15, 0.18, m["timber"])
        cylinder(2.3, 0.6, 0.04, 0.14, 0.3, m["timber"])
    elif stage == 2:
        # A proper inn: hanging sign, porch, a cart by the door.
        box(0.4, 0.9, 0.04, 2.0, 1.6, 0.8, m["log"])
        gable_roof(0.4, 0.9, 0.84, 2.0, 1.6, 0.65, 0.14, m["thatch"])
        for wx in (0.7, 1.5):
            box(wx, 0.88, 0.35, 0.28, 0.03, 0.25, m["light"])
        box(0.4, 0.4, 0.04, 0.08, 0.08, 0.65, m["timber_dark"])
        box(2.32, 0.4, 0.04, 0.08, 0.08, 0.65, m["timber_dark"])
        gable_roof(0.4, 0.4, 0.69, 2.0, 0.5, 0.12, 0.04, m["thatch"])
        box(2.55, 0.5, 0.04, 0.05, 0.05, 1.0, m["timber_dark"])
        box(2.45, 0.5, 0.7, 0.25, 0.03, 0.2, m["timber"])
        cylinder(2.5, 1.6, 0.04, 0.15, 0.32, m["timber"])
    elif stage == 3:
        # Two storeys of logs, a gallery balcony, tables outside.
        box(0.3, 0.9, 0.04, 2.2, 1.7, 0.7, m["stone"])
        box(0.3, 0.9, 0.74, 2.2, 1.7, 0.7, m["log"])
        gable_roof(0.3, 0.9, 1.44, 2.2, 1.7, 0.8, 0.15, m["shingle"])
        box(0.3, 0.6, 0.74, 2.2, 0.3, 0.05, m["timber"])
        for wx in (0.6, 1.3, 2.0):
            box(wx, 0.88, 0.3, 0.28, 0.03, 0.28, m["light"])
            box(wx, 0.88, 1.0, 0.25, 0.03, 0.25, m["light"])
        for px in (0.3, 2.4):
            box(px, 0.6, 0.04, 0.08, 0.08, 0.7, m["timber_dark"])
        box(1.0, 0.15, 0.04, 0.5, 0.3, 0.25, m["timber"])
        box(2.6, 0.4, 0.04, 0.05, 0.05, 1.1, m["timber_dark"])
        box(2.5, 0.4, 0.8, 0.25, 0.03, 0.22, m["timber"])
    else:
        # The great inn: a long two-storey hall, a stable wing with a cart,
        # lanterns at the door, a carved sign, smoke from a stone chimney.
        box(0.2, 0.9, 0.04, 2.0, 1.9, 0.75, m["stone"])
        box(0.2, 0.9, 0.79, 2.0, 1.9, 0.8, m["log"])
        gable_roof(0.2, 0.9, 1.59, 2.0, 1.9, 0.9, 0.16, m["shingle"])
        box(2.2, 1.6, 0.04, 0.7, 1.2, 0.7, m["timber"])
        gable_roof(2.2, 1.6, 0.74, 0.7, 1.2, 0.35, 0.08, m["thatch"], ridge_along_x=False)
        box(0.3, 2.3, 0.04, 0.4, 0.4, 2.4, m["stone"])
        box(0.2, 0.6, 0.79, 2.0, 0.3, 0.05, m["timber"])
        for wx in (0.45, 1.1, 1.75):
            box(wx, 0.88, 0.3, 0.3, 0.03, 0.3, m["light"])
            box(wx, 0.88, 1.05, 0.28, 0.03, 0.3, m["light"])
        for px in (0.2, 1.2, 2.12):
            box(px, 0.6, 0.04, 0.08, 0.08, 0.75, m["timber_dark"])
        box(0.9, 0.2, 0.04, 0.5, 0.3, 0.25, m["timber"])
        box(1.6, 0.2, 0.04, 0.4, 0.3, 0.25, m["timber"])
        box(2.5, 0.5, 0.04, 0.6, 0.35, 0.3, m["timber"])
        cylinder(2.55, 0.45, 0.2, 0.15, 0.06, m["timber_dark"])
        box(2.7, 0.2, 0.04, 0.05, 0.05, 1.2, m["timber_dark"])
        box(2.6, 0.2, 0.9, 0.25, 0.03, 0.25, m["gold"])


def breeding(stage):
    """Where the village's families grow: homesteads round the kin tree (Rod)."""
    m = palette(stage)
    box(0.05, 0.05, 0, 2.9, 2.9, 0.04, m["dirt"])
    def tree(x, y, h, r):
        cylinder(x, y, 0.04, 0.08 + r * 0.08, h, m["timber_dark"])
        sphere(x, y, 0.04 + h + r * 0.4, r, m["leaf"], squash=0.85)
    if stage == 1:
        # One cottage, a cradle bench, a young linden and a wattle fence.
        box(0.9, 1.3, 0.04, 1.3, 1.1, 0.55, m["log"])
        gable_roof(0.9, 1.3, 0.59, 1.3, 1.1, 0.45, 0.12, m["thatch"])
        tree(2.4, 0.7, 0.5, 0.35)
        fence(0.3, 0.4, 1.6, 0.4, 0.3, m["timber_dark"])
        box(1.0, 0.7, 0.04, 0.4, 0.2, 0.15, m["timber"])
    elif stage == 2:
        # A homestead: cottage, a carved kin post, a fenced garden, a bigger tree.
        box(0.7, 1.4, 0.04, 1.6, 1.2, 0.65, m["log"])
        gable_roof(0.7, 1.4, 0.69, 1.6, 1.2, 0.5, 0.13, m["thatch"])
        tree(2.4, 0.8, 0.7, 0.45)
        box(1.3, 0.6, 0.04, 0.14, 0.14, 0.9, m["timber_dark"])
        fence(0.2, 0.3, 2.0, 0.3, 0.3, m["timber_dark"])
        fence(0.2, 0.3, 0.2, 1.2, 0.3, m["timber_dark"])
        box(0.4, 0.5, 0.04, 0.6, 0.5, 0.06, m["leaf"])
    elif stage == 3:
        # Two joined houses round a yard, the linden grown, a well.
        box(0.4, 1.6, 0.04, 1.5, 1.1, 0.7, m["log"])
        gable_roof(0.4, 1.6, 0.74, 1.5, 1.1, 0.55, 0.13, m["shingle"])
        box(1.9, 1.5, 0.04, 0.9, 1.3, 0.6, m["log"])
        gable_roof(1.9, 1.5, 0.64, 0.9, 1.3, 0.45, 0.12, m["shingle"], ridge_along_x=False)
        tree(2.3, 0.6, 0.9, 0.55)
        cylinder(1.0, 0.7, 0.04, 0.22, 0.3, m["stone"])
        box(0.8, 0.68, 0.34, 0.05, 0.05, 0.4, m["timber_dark"])
        box(1.15, 0.68, 0.34, 0.05, 0.05, 0.4, m["timber_dark"])
        box(1.6, 0.4, 0.04, 0.14, 0.14, 1.0, m["timber_dark"])
    else:
        # The kin hall: a long carved house, the great linden hung with
        # ribbons, the Rod idol, a garden and a cradle under a canopy.
        box(0.3, 1.6, 0.04, 2.4, 1.2, 0.7, m["stone"])
        box(0.3, 1.6, 0.74, 2.4, 1.2, 0.6, m["log"])
        gable_roof(0.3, 1.6, 1.34, 2.4, 1.2, 0.7, 0.15, m["shingle"])
        tree(2.3, 0.7, 1.1, 0.7)
        for rx, rz in ((2.0, 1.2), (2.6, 1.4), (2.3, 1.0)):
            box(rx, 0.7, rz, 0.04, 0.04, 0.3, m["cloth"])
        box(1.4, 0.5, 0.04, 0.18, 0.18, 1.3, m["timber_dark"])
        sphere(1.49, 0.59, 1.4, 0.13, m["gold"])
        box(0.3, 0.3, 0.04, 0.8, 0.8, 0.06, m["leaf"])
        for px, py in ((0.3, 0.3), (1.1, 0.3), (0.3, 1.1), (1.1, 1.1)):
            box(px, py, 0.04, 0.06, 0.06, 0.6, m["timber_dark"])
        pyramid(0.3, 0.3, 0.64, 0.86, 0.86, 0.3, 0.05, m["thatch"])


def lumberjack(stage):
    m = palette(stage)
    box(0.05, 0.05, 0, 1.9, 1.9, 0.04, m["dirt"])
    def logs(x, y, rows, length=0.7, axis_x=True):
        for r in range(rows):
            for i in range(rows - r):
                bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.07, depth=length)
                o = bpy.context.object
                o.rotation_euler = (0, math.radians(90), 0) if axis_x else (math.radians(90), 0, 0)
                off = i * 0.15 + r * 0.075
                o.location = (x + (length / 2 if axis_x else off), y + (off if axis_x else length / 2), 0.11 + r * 0.13)
                o.data.materials.append(m["log"])
    if stage == 1:
        # A chopping block with an axe and a stack of logs.
        cylinder(0.7, 0.6, 0.04, 0.16, 0.22, m["log"])
        box(0.68, 0.55, 0.26, 0.04, 0.2, 0.04, m["iron"])
        logs(0.9, 1.1, 2)
        box(0.2, 1.3, 0.04, 0.6, 0.5, 0.4, m["timber"])
        gable_roof(0.2, 1.3, 0.44, 0.6, 0.5, 0.2, 0.06, m["thatch"])
    elif stage == 2:
        # A woodcutter's hut, bigger log stacks, a sawhorse.
        box(0.2, 1.0, 0.04, 0.9, 0.8, 0.5, m["log"])
        gable_roof(0.2, 1.0, 0.54, 0.9, 0.8, 0.35, 0.08, m["thatch"])
        logs(1.15, 1.0, 3)
        cylinder(0.6, 0.5, 0.04, 0.16, 0.22, m["log"])
        box(1.2, 0.3, 0.04, 0.5, 0.06, 0.3, m["timber_dark"])
    elif stage == 3:
        # A saw shed on posts with a pit saw, stacked planks.
        box(0.15, 0.9, 0.04, 1.0, 0.9, 0.55, m["log"])
        gable_roof(0.15, 0.9, 0.59, 1.0, 0.9, 0.4, 0.08, m["shingle"])
        for px, py in ((1.2, 0.3), (1.8, 0.3), (1.2, 0.9), (1.8, 0.9)):
            box(px, py, 0.04, 0.07, 0.07, 0.6, m["timber_dark"])
        gable_roof(1.2, 0.3, 0.64, 0.67, 0.67, 0.25, 0.05, m["shingle"])
        box(1.25, 0.5, 0.25, 0.6, 0.2, 0.08, m["log"])
        logs(1.2, 1.2, 3)
        box(0.3, 0.3, 0.04, 0.6, 0.3, 0.2, m["timber"])
    else:
        # The sawmill: a two-level timber hall with a log crane and big stacks.
        box(0.15, 0.8, 0.04, 1.1, 1.0, 0.5, m["stone"])
        box(0.15, 0.8, 0.54, 1.1, 1.0, 0.5, m["log"])
        gable_roof(0.15, 0.8, 1.04, 1.1, 1.0, 0.5, 0.1, m["shingle"])
        box(1.6, 1.4, 0.04, 0.1, 0.1, 1.4, m["timber_dark"])
        box(1.0, 1.43, 1.35, 0.8, 0.05, 0.05, m["timber_dark"])
        logs(1.2, 0.95, 3)
        logs(1.2, 0.25, 2, 0.6)
        box(0.3, 0.25, 0.04, 0.7, 0.35, 0.25, m["timber"])


def mine(stage):
    m = palette(stage)
    box(0.05, 0.05, 0, 1.9, 1.9, 0.04, m["dirt"])
    # The hill the shaft goes into sits at the back of every stage.
    sphere(0.8, 1.3, 0.0, 0.85, m["rock"], squash=0.55 + stage * 0.08)
    if stage == 1:
        # A timber-propped hole in a rocky mound, a pick, a heap of ore.
        box(0.55, 0.62, 0.04, 0.08, 0.08, 0.45, m["timber_dark"])
        box(0.95, 0.62, 0.04, 0.08, 0.08, 0.45, m["timber_dark"])
        box(0.5, 0.6, 0.49, 0.6, 0.12, 0.08, m["timber_dark"])
        sphere(1.5, 0.5, 0.04, 0.18, m["stone_dark"], squash=0.6)
    elif stage == 2:
        # A framed entrance, rails out to a cart.
        for px in (0.5, 1.05):
            box(px, 0.55, 0.04, 0.1, 0.1, 0.55, m["timber_dark"])
        box(0.45, 0.53, 0.59, 0.75, 0.14, 0.1, m["timber_dark"])
        box(0.68, 0.0, 0.04, 0.03, 0.6, 0.02, m["iron"])
        box(0.88, 0.0, 0.04, 0.03, 0.6, 0.02, m["iron"])
        box(0.62, 0.15, 0.08, 0.35, 0.3, 0.2, m["timber"])
        sphere(1.5, 0.5, 0.04, 0.2, m["stone_dark"], squash=0.6)
    elif stage == 3:
        # A winch frame over the shaft, a lantern, ore carts.
        for px in (0.45, 1.1):
            box(px, 0.5, 0.04, 0.12, 0.12, 0.65, m["timber_dark"])
        box(0.4, 0.48, 0.69, 0.85, 0.15, 0.12, m["timber_dark"])
        for px, py in ((1.35, 0.25), (1.75, 0.25), (1.35, 0.65), (1.75, 0.65)):
            box(px, py, 0.04, 0.06, 0.06, 1.0, m["timber_dark"])
        cylinder(1.58, 0.45, 1.0, 0.12, 0.08, m["timber"])
        box(0.68, 0.0, 0.04, 0.03, 0.5, 0.02, m["iron"])
        box(0.88, 0.0, 0.04, 0.03, 0.5, 0.02, m["iron"])
        box(0.62, 0.1, 0.08, 0.35, 0.3, 0.2, m["timber"])
        box(1.08, 0.48, 0.55, 0.06, 0.06, 0.08, m["light"])
    else:
        # A stone portal, a tall headframe with a wheel, carts of glinting ore.
        box(0.4, 0.5, 0.04, 0.95, 0.25, 0.85, m["stone"])
        box(0.6, 0.48, 0.04, 0.5, 0.03, 0.55, m["timber_dark"])
        for px, py in ((1.3, 0.2), (1.8, 0.2), (1.3, 0.75), (1.8, 0.75)):
            box(px, py, 0.04, 0.08, 0.08, 1.5, m["timber_dark"])
        bpy.ops.mesh.primitive_torus_add(major_radius=0.25, minor_radius=0.03, location=(1.58, 0.48, 1.6))
        o = bpy.context.object
        o.rotation_euler = (math.radians(90), 0, 0)
        o.data.materials.append(m["timber"])
        box(0.68, 0.0, 0.04, 0.03, 0.5, 0.02, m["iron"])
        box(0.88, 0.0, 0.04, 0.03, 0.5, 0.02, m["iron"])
        box(0.62, 0.08, 0.08, 0.35, 0.3, 0.2, m["timber"])
        sphere(0.8, 0.23, 0.3, 0.12, m["gold"], squash=0.5)
        box(0.5, 0.48, 0.7, 0.06, 0.06, 0.08, m["light"])
        box(1.15, 0.48, 0.7, 0.06, 0.06, 0.08, m["light"])


def warehouse(stage):
    m = palette(stage)
    box(0.05, 0.05, 0, 2.9, 2.9, 0.04, m["dirt"])
    def crate(x, y, z=0.04, s=0.25):
        box(x, y, z, s, s, s, m["timber"])
    def barrel(x, y):
        cylinder(x, y, 0.04, 0.12, 0.3, m["timber"])
    if stage == 1:
        # An open shed over crates and sacks.
        for px, py in ((0.6, 0.8), (2.0, 0.8), (0.6, 2.0), (2.0, 2.0)):
            box(px, py, 0.04, 0.1, 0.1, 0.6, m["timber_dark"])
        gable_roof(0.6, 0.8, 0.64, 1.5, 1.3, 0.45, 0.1, m["thatch"])
        crate(0.9, 1.1)
        crate(1.3, 1.2)
        barrel(1.6, 0.6)
    elif stage == 2:
        # A closed log barn with wide doors, barrels outside.
        box(0.5, 0.9, 0.04, 2.0, 1.6, 0.8, m["log"])
        gable_roof(0.5, 0.9, 0.84, 2.0, 1.6, 0.7, 0.13, m["thatch"])
        box(1.2, 0.88, 0.04, 0.6, 0.03, 0.6, m["timber_dark"])
        barrel(0.6, 0.5)
        barrel(0.9, 0.45)
        crate(2.0, 0.4)
    elif stage == 3:
        # A big barn on a stone base, a loading door high up with a hoist beam.
        box(0.35, 0.8, 0.04, 2.3, 1.9, 0.4, m["stone"])
        box(0.35, 0.8, 0.44, 2.3, 1.9, 0.8, m["log"])
        gable_roof(0.35, 0.8, 1.24, 2.3, 1.9, 0.9, 0.15, m["shingle"])
        box(1.2, 0.78, 0.04, 0.6, 0.03, 0.7, m["timber_dark"])
        box(1.35, 0.78, 0.9, 0.3, 0.03, 0.3, m["timber_dark"])
        box(1.45, 0.4, 1.15, 0.1, 0.45, 0.08, m["timber_dark"])
        crate(0.5, 0.3)
        crate(0.5, 0.3, 0.29)
        barrel(2.3, 0.5)
        barrel(2.0, 0.4)
    else:
        # The village storehouse: a stone ground floor, a log granary storey
        # on top, a covered loading dock, a hoist, sacks and carts.
        box(0.25, 0.9, 0.04, 2.5, 1.85, 0.7, m["stone"])
        box(0.15, 0.8, 0.74, 2.7, 2.05, 0.75, m["log"])
        gable_roof(0.15, 0.8, 1.49, 2.7, 2.05, 1.0, 0.15, m["shingle"])
        for px in (0.3, 1.4, 2.5):
            box(px, 0.3, 0.04, 0.1, 0.1, 0.7, m["timber_dark"])
        gable_roof(0.3, 0.3, 0.74, 2.3, 0.6, 0.18, 0.05, m["shingle"])
        box(1.15, 0.88, 0.04, 0.7, 0.03, 0.62, m["iron"])
        box(1.45, 0.4, 1.45, 0.1, 0.5, 0.08, m["timber_dark"])
        crate(0.5, 0.45)
        crate(0.8, 0.45)
        crate(0.65, 0.45, 0.29)
        barrel(2.2, 0.55)
        barrel(2.5, 0.6)


def workshop(stage):
    """The Crafting Workshop: where recipes are made - benches, lathe, racks."""
    m = palette(stage)
    box(0.05, 0.05, 0, 2.9, 2.9, 0.04, m["dirt"])
    def bench(x, y):
        box(x, y, 0.04, 0.6, 0.25, 0.25, m["timber"])
    if stage == 1:
        # A workbench under a thatched awning, a shaving horse, tools on a post.
        for px, py in ((0.6, 0.8), (1.8, 0.8), (0.6, 1.8), (1.8, 1.8)):
            box(px, py, 0.04, 0.09, 0.09, 0.6, m["timber_dark"])
        gable_roof(0.6, 0.8, 0.64, 1.3, 1.1, 0.4, 0.1, m["thatch"])
        bench(0.9, 1.1)
        box(2.2, 0.6, 0.04, 0.5, 0.12, 0.2, m["timber"])
    elif stage == 2:
        # A log workshop with an open front, a lathe and drying racks.
        box(0.4, 1.2, 0.04, 2.0, 1.4, 0.75, m["log"])
        gable_roof(0.4, 1.2, 0.79, 2.0, 1.4, 0.6, 0.13, m["thatch"])
        for px in (0.4, 1.4, 2.32):
            box(px, 0.6, 0.04, 0.08, 0.08, 0.65, m["timber_dark"])
        gable_roof(0.4, 0.6, 0.69, 2.0, 0.6, 0.14, 0.05, m["thatch"])
        bench(0.7, 0.8)
        box(1.5, 0.8, 0.04, 0.5, 0.2, 0.3, m["timber_dark"])
        box(2.5, 0.4, 0.04, 0.06, 0.06, 0.7, m["timber_dark"])
    elif stage == 3:
        # Bigger: stone base, a loft, a covered yard with benches and a kiln.
        box(0.3, 1.2, 0.04, 2.2, 1.5, 0.45, m["stone"])
        box(0.3, 1.2, 0.49, 2.2, 1.5, 0.6, m["log"])
        gable_roof(0.3, 1.2, 1.09, 2.2, 1.5, 0.75, 0.14, m["shingle"])
        for px in (0.3, 1.4, 2.42):
            box(px, 0.5, 0.04, 0.08, 0.08, 0.75, m["timber_dark"])
        gable_roof(0.3, 0.5, 0.79, 2.2, 0.7, 0.18, 0.05, m["shingle"])
        bench(0.6, 0.7)
        bench(1.5, 0.7)
        cone(2.5, 0.35, 0.04, 0.25, 0.55, m["stone"])
        box(2.42, 0.1, 0.12, 0.16, 0.03, 0.12, m["fire"])
    else:
        # The crafters' guild hall: two storeys, carved sign boards of every
        # trade, a covered yard, a kiln and a loom.
        box(0.2, 1.1, 0.04, 2.4, 1.7, 0.6, m["stone"])
        box(0.2, 1.1, 0.64, 2.4, 1.7, 0.65, m["log"])
        box(0.2, 1.1, 1.29, 2.4, 1.7, 0.5, m["log"])
        gable_roof(0.2, 1.1, 1.79, 2.4, 1.7, 0.95, 0.16, m["shingle"])
        for px in (0.2, 1.0, 1.8, 2.52):
            box(px, 0.45, 0.04, 0.1, 0.1, 0.85, m["timber_dark"])
        gable_roof(0.2, 0.45, 0.89, 2.4, 0.65, 0.2, 0.05, m["shingle"])
        for sx in (0.5, 1.2, 1.9):
            box(sx, 1.07, 1.4, 0.35, 0.03, 0.25, m["gold"])
        bench(0.45, 0.6)
        bench(1.3, 0.6)
        cone(2.6, 0.3, 0.04, 0.25, 0.6, m["stone"])
        box(2.52, 0.05, 0.12, 0.16, 0.03, 0.12, m["fire"])


def shrine(stage):
    """The Shrine of the old gods: idols, an eternal fire, a carved roof."""
    m = palette(stage)
    box(0.05, 0.05, 0, 1.9, 1.9, 0.04, m["dirt"])
    def idol(x, y, h, w=0.14):
        box(x - w / 2, y - w / 2, 0.04, w, w, h, m["timber_dark"])
        box(x - w / 2 - 0.02, y - w / 2 - 0.02, 0.04 + h - 0.08, w + 0.04, w + 0.04, 0.08, m["timber"])
    def ring(cx, cy, r, n, size):
        for i in range(n):
            a = 2 * math.pi * i / n
            box(cx + r * math.cos(a) - size / 2, cy + r * math.sin(a) - size / 2, 0.04, size, size, size * 0.9, m["stone"])
    if stage == 1:
        # One carved idol in a ring of stones, a small fire.
        ring(1.0, 1.0, 0.65, 8, 0.16)
        idol(1.0, 1.15, 0.9)
        cylinder(1.0, 0.6, 0.04, 0.12, 0.06, m["stone_dark"])
        box(0.93, 0.53, 0.1, 0.14, 0.14, 0.04, m["fire"])
    elif stage == 2:
        # The idol under a little roof on four posts, a fire bowl, offerings.
        ring(1.0, 1.0, 0.75, 10, 0.17)
        for px, py in ((0.7, 0.85), (1.3, 0.85), (0.7, 1.45), (1.3, 1.45)):
            box(px - 0.04, py - 0.04, 0.04, 0.08, 0.08, 0.9, m["timber_dark"])
        pyramid(0.66, 0.81, 0.94, 0.68, 0.68, 0.35, 0.08, m["shingle"])
        idol(1.0, 1.15, 0.8)
        cylinder(1.0, 0.45, 0.04, 0.14, 0.2, m["stone"])
        box(0.92, 0.37, 0.24, 0.16, 0.16, 0.04, m["fire"])
    elif stage == 3:
        # A small carved temple with a steep roof; idols at the gate.
        box(0.55, 0.9, 0.04, 0.9, 0.8, 0.7, m["log"])
        pyramid(0.55, 0.9, 0.74, 0.9, 0.8, 0.7, 0.1, m["shingle"])
        idol(0.45, 0.5, 0.9)
        idol(1.55, 0.5, 0.9)
        cylinder(1.0, 0.45, 0.04, 0.16, 0.25, m["stone"])
        box(0.9, 0.35, 0.29, 0.2, 0.2, 0.05, m["fire"])
        box(0.85, 0.88, 0.04, 0.3, 0.03, 0.45, m["light"])
    else:
        # The great shrine: a tiered carved temple, a golden finial, four
        # idols, an eternal fire on a stone altar.
        box(0.4, 0.8, 0.04, 1.2, 1.0, 0.2, m["stone"])
        box(0.5, 0.9, 0.24, 1.0, 0.8, 0.8, m["log"])
        pyramid(0.5, 0.9, 1.04, 1.0, 0.8, 0.35, 0.15, m["shingle"])
        box(0.75, 1.1, 1.3, 0.5, 0.4, 0.35, m["log"])
        pyramid(0.75, 1.1, 1.65, 0.5, 0.4, 0.55, 0.1, m["shingle"])
        cone(1.0, 1.3, 2.15, 0.06, 0.3, m["gold"])
        for x, y in ((0.25, 0.35), (1.75, 0.35), (0.25, 1.65), (1.75, 1.65)):
            idol(x, y, 1.0)
        box(0.8, 0.3, 0.04, 0.4, 0.3, 0.3, m["stone"])
        box(0.85, 0.35, 0.34, 0.3, 0.2, 0.05, m["fire"])
        box(0.85, 0.88, 0.25, 0.3, 0.03, 0.5, m["light"])


# Frame sizes follow the footprint: a tile is 128 px wide, a pad of S tiles
# is S*128 wide and S*64 tall; the frame adds 32 px each side and room above
# for the tallest stage. The anchor (footprint centre) sits 36 px above the
# pad's front corner plus half the pad's height from the bottom.
def frame(size, height):
    width = size * TILE_PX + 64
    return width, height, height - 36 - size * TILE_PX // 4


BUILDINGS = {
    # name: (footprint, builder, image width, image height, anchor y)
    "forge": (3, forge, 448, 512, 380),
    "town_hall": (4, town_hall, *frame(4, 704)),
    "inn": (3, inn, *frame(3, 512)),
    "breeding": (3, breeding, *frame(3, 512)),
    "warehouse": (3, warehouse, *frame(3, 512)),
    "workshop": (3, workshop, *frame(3, 512)),
    "lumberjack": (2, lumberjack, *frame(2, 384)),
    "mine": (2, mine, *frame(2, 384)),
    "shrine": (2, shrine, *frame(2, 448)),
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
