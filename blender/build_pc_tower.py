"""
Builds the PC tower interior (matching the real build photo) in Blender and
exports it as a GLB for the Three.js scene.

Run headless:
  blender -b -P blender/build_pc_tower.py

All geometry is authored in the Three.js local frame of the tower:
  +X = right, +Y = up, +Z = towards the glass side panel.
Blender coordinates are derived with T(x, y, z) = (x, -z, y) and the glTF
exporter converts back to Y-up, so the exported GLB shares the exact same
local frame as the Three.js tower group.
"""

import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")
OUT = os.path.join(OUT_DIR, "pc_tower.glb")
os.makedirs(OUT_DIR, exist_ok=True)

FONT_BOLD_ITALIC = r"C:\Windows\Fonts\arialbi.ttf"
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.data.collections.new("PC_Tower")
bpy.context.scene.collection.children.link(col)


# --------------------------------------------------------------------------
#  Helpers
# --------------------------------------------------------------------------

def T(p):
    """Three.js local (x, y, z) -> Blender (x, -z, y)."""
    return Vector((p[0], -p[2], p[1]))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_mat(name, color, rough=0.5, metal=0.0, emission=None, emit_strength=0.0):
    """Colours are authored as sRGB (like the Three.js hex values) and converted to linear."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    lin = tuple(srgb_to_linear(c) for c in color)
    b.inputs["Base Color"].default_value = (lin[0], lin[1], lin[2], 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emission is not None:
        elin = tuple(srgb_to_linear(c) for c in emission)
        b.inputs["Emission Color"].default_value = (elin[0], elin[1], elin[2], 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    return m


def finish_bm(name, bm, material, smooth=True, auto_smooth_deg=38.0, location=None):
    for v in bm.verts:
        v.co = T(v.co)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    mesh.materials.append(material)
    if location is not None:
        obj.location = T(location)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
        bpy.context.view_layer.update()
        for o in bpy.context.selected_objects:
            o.select_set(False)
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_auto_smooth(angle=math.radians(auto_smooth_deg))
        except Exception as exc:  # pragma: no cover - depends on Blender build
            print("auto smooth failed for", name, exc)
        obj.select_set(False)
    return obj


def euler_mat(rot):
    return Euler((math.radians(rot[0]), math.radians(rot[1]), math.radians(rot[2])), "XYZ").to_matrix()


def add_box(name, size, loc, material, bevel=0.0, seg=2, rot=(0, 0, 0)):
    w, h, d = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            offset_type="OFFSET",
            segments=seg,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    R = euler_mat(rot)
    for v in bm.verts:
        v.co = R @ v.co + Vector(loc)
    return finish_bm(name, bm, material)


def add_cyl(name, radius, depth, loc, material, axis="z", verts=48, bevel=0.0, seg=2, rot=(0, 0, 0), radius2=None, smooth=True):
    r2 = radius if radius2 is None else radius2
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=radius,
        radius2=r2,
        depth=depth,
    )
    if bevel > 0:
        edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            offset_type="OFFSET",
            segments=seg,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    if axis == "y":
        Rax = Euler((math.radians(-90), 0, 0), "XYZ").to_matrix()
    elif axis == "x":
        Rax = Euler((0, math.radians(90), 0), "XYZ").to_matrix()
    else:
        Rax = Matrix.Identity(3)
    R = euler_mat(rot) @ Rax
    for v in bm.verts:
        v.co = R @ v.co + Vector(loc)
    return finish_bm(name, bm, material, smooth=smooth)


def add_torus(name, R, r, loc, material, segs=56, sides=12, rot=(0, 0, 0)):
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(sides):
            b = 2 * math.pi * j / sides
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(segs):
        for j in range(sides):
            v1 = rings[i][j]
            v2 = rings[(i + 1) % segs][j]
            v3 = rings[(i + 1) % segs][(j + 1) % sides]
            v4 = rings[i][(j + 1) % sides]
            bm.faces.new((v1, v2, v3, v4))
    Rm = euler_mat(rot)
    for v in bm.verts:
        v.co = Rm @ v.co + Vector(loc)
    return finish_bm(name, bm, material)


def add_prism(name, pts, z_front, depth, material, center=(0.0, 0.0), bevel=0.0, seg=2, rot_z=0.0, smooth=False):
    bm = bmesh.new()
    cz = math.cos(math.radians(rot_z))
    sz = math.sin(math.radians(rot_z))
    front = []
    back = []
    for px, py in pts:
        rx = center[0] + px * cz - py * sz
        ry = center[1] + px * sz + py * cz
        front.append(bm.verts.new((rx, ry, z_front)))
        back.append(bm.verts.new((rx, ry, z_front - depth)))
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            offset_type="OFFSET",
            segments=seg,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    return finish_bm(name, bm, material, smooth=smooth)


def add_tube(name, pts, radius, material, bevel_res=5, resolution=18):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.resolution_u = resolution
    curve.use_fill_caps = True
    spline = curve.splines.new("NURBS")
    spline.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        bp = T(p)
        spline.points[i].co = (bp.x, bp.y, bp.z, 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(pts))
    obj = bpy.data.objects.new(name, curve)
    col.objects.link(obj)
    bpy.context.view_layer.update()
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.select_set(False)
    return obj


def add_text(name, body, size, loc, material, extrude=0.002, bold_italic=False, bold=False, rot_z=0.0):
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    font_path = FONT_BOLD_ITALIC if bold_italic else (FONT_BOLD if bold else None)
    if font_path and os.path.exists(font_path):
        curve.font = bpy.data.fonts.load(font_path)
    obj = bpy.data.objects.new(name, curve)
    col.objects.link(obj)
    obj.rotation_euler = (math.radians(90), math.radians(rot_z), 0.0)
    obj.location = T(loc)
    bpy.context.view_layer.update()
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = False
    obj.select_set(False)
    return obj


def ngon(n, r, rot=0.0):
    return [(math.cos(rot + 2 * math.pi * i / n) * r, math.sin(rot + 2 * math.pi * i / n) * r) for i in range(n)]


# --------------------------------------------------------------------------
#  Materials
# --------------------------------------------------------------------------

M_frame = make_mat("frame_metal", (0.045, 0.05, 0.065), 0.38, 0.6)
M_panel = make_mat("case_panel", (0.055, 0.062, 0.08), 0.5, 0.4)
M_dark = make_mat("interior_dark", (0.03, 0.033, 0.042), 0.6, 0.25)
M_dark2 = make_mat("interior_black", (0.012, 0.013, 0.018), 0.42, 0.3)
M_pcb = make_mat("pcb", (0.022, 0.032, 0.033), 0.7, 0.1)
M_silver = make_mat("silver", (0.62, 0.65, 0.70), 0.3, 0.85)
M_pearl = make_mat("pearl", (0.80, 0.78, 0.74), 0.36, 0.25)
M_ice = make_mat("white_alu", (0.78, 0.82, 0.87), 0.32, 0.5)
M_steel = make_mat("steel", (0.42, 0.44, 0.48), 0.4, 0.5)
M_steel_dark = make_mat("steel_dark", (0.11, 0.12, 0.145), 0.42, 0.55)
M_gpu = make_mat("gpu_dark", (0.045, 0.05, 0.065), 0.4, 0.5)
M_rubber = make_mat("rubber", (0.012, 0.012, 0.016), 0.85, 0.0)
M_tube = make_mat("aio_tube", (0.085, 0.09, 0.105), 0.58, 0.2)
M_cable = make_mat("cable", (0.022, 0.023, 0.028), 0.7, 0.05)
M_white_glow = make_mat("emissive_white", (0.9, 0.92, 0.95), 0.4, 0.0, emission=(1.0, 1.0, 1.0), emit_strength=2.2)
M_logo_silver = make_mat("logo_silver", (0.85, 0.87, 0.9), 0.3, 0.5, emission=(0.9, 0.92, 0.95), emit_strength=0.7)
M_red = make_mat("logo_red", (0.72, 0.08, 0.12), 0.35, 0.2, emission=(0.7, 0.08, 0.12), emit_strength=0.5)
M_led = make_mat("led_cyan", (0.1, 0.6, 0.9), 0.4, 0.0, emission=(0.5, 0.9, 1.0), emit_strength=2.2)


def rgb_mat(name, col):
    return make_mat(name, (0.02, 0.02, 0.02), 0.35, 0.0, emission=col, emit_strength=3.0)


M_ring_rear = rgb_mat("rgb_rear_ring", (1.0, 0.45, 0.8))
M_pump_ring = rgb_mat("rgb_pump_ring", (0.55, 0.85, 1.0))
M_rad_edge = rgb_mat("rgb_rad_edge", (0.85, 0.5, 1.0))
M_ram0 = rgb_mat("rgb_ram_0", (0.4, 0.85, 1.0))
M_ram1 = rgb_mat("rgb_ram_1", (1.0, 0.5, 0.85))
M_strip_slot = make_mat("gpu_strip_slot", (0.012, 0.012, 0.016), 0.5, 0.2)


# --------------------------------------------------------------------------
#  Case shell
# --------------------------------------------------------------------------

for sx in (-1, 1):
    for sz in (-1, 1):
        add_cyl(f"foot_{sx}_{sz}", 0.042, 0.06, (sx * 0.34, 0.03, sz * 0.24), M_rubber, axis="y", verts=24, bevel=0.006)

add_box("base_plate", (0.88, 0.04, 0.68), (0, 0.08, 0), M_panel, bevel=0.018, seg=4)
add_box("top_plate", (0.90, 0.06, 0.70), (0, 1.31, 0), M_panel, bevel=0.024, seg=4)

# Perforated top mesh: two rows of vent slots.
for row, zc in enumerate((-0.15, 0.0)):
    for i in range(9):
        add_box(
            f"top_slot_{row}_{i}",
            (0.03, 0.004, 0.105),
            (-0.28 + i * 0.07, 1.3415, zc),
            M_rubber,
            bevel=0.0015,
            seg=1,
        )

add_box("back_panel", (0.82, 1.18, 0.025), (0, 0.69, -0.3175), M_panel, bevel=0.006)
for sx in (-1, 1):
    add_box(f"side_panel_{sx}", (0.028, 1.18, 0.6), (sx * 0.416, 0.69, -0.03), M_panel, bevel=0.008)
for i in range(6):
    add_box(f"side_slit_{i}", (0.006, 0.022, 0.24), (0.4325, 0.34 + i * 0.055, -0.06), M_rubber, bevel=0.0015, seg=1)

for sx in (-1, 1):
    add_box(f"front_pillar_{sx}", (0.06, 1.18, 0.06), (sx * 0.4, 0.69, 0.3), M_frame, bevel=0.016, seg=3)
add_box("bottom_rail", (0.74, 0.04, 0.06), (0, 0.12, 0.3), M_frame, bevel=0.014, seg=3)
add_box("top_rail", (0.74, 0.045, 0.06), (0, 1.2575, 0.3), M_frame, bevel=0.014, seg=3)
for sx in (-1, 1):
    add_box(f"pillar_strip_{sx}", (0.005, 1.04, 0.006), (sx * 0.431, 0.69, 0.33), M_silver, bevel=0.0015, seg=1)

# Power button + LED on the front-right pillar.
add_cyl("power_btn", 0.02, 0.012, (0.4, 1.17, 0.332), M_frame, axis="z", verts=24, bevel=0.003)
add_cyl("power_led", 0.007, 0.004, (0.4, 1.17, 0.3385), M_led, axis="z", verts=16)

# Front I/O on the top plate.
add_cyl("io_button", 0.021, 0.012, (0.32, 1.344, 0.27), M_frame, axis="y", verts=24, bevel=0.003)
for k, dx in enumerate((-0.03, -0.065)):
    add_box(f"io_port_{k}", (0.026, 0.004, 0.011), (0.32 + dx, 1.341, 0.275), M_rubber, bevel=0.002, seg=1)


# --------------------------------------------------------------------------
#  PSU shroud + motherboard
# --------------------------------------------------------------------------

add_box("psu_shroud", (0.77, 0.215, 0.55), (0, 0.2075, -0.025), M_dark, bevel=0.022, seg=4)
# Subtle top lip / cable grommet on the shroud.
add_box("shroud_lip", (0.77, 0.012, 0.02), (0, 0.318, 0.245), M_dark2, bevel=0.005, seg=2)

add_box("motherboard", (0.64, 0.88, 0.025), (-0.05, 0.76, -0.2925), M_pcb, bevel=0.006, seg=2)

# VRM heatsinks.
add_box("vrm_top", (0.2, 0.052, 0.036), (-0.05, 1.13, -0.26), M_ice, bevel=0.012, seg=3)
add_box("vrm_left_plate", (0.055, 0.11, 0.012), (-0.245, 0.925, -0.258), M_pearl, bevel=0.008, seg=3, rot=(0, 0, -4.5))
add_box("vrm_left_back", (0.06, 0.13, 0.03), (-0.245, 0.925, -0.272), M_steel, bevel=0.008, seg=2, rot=(0, 0, -4.5))
add_text("pro_text", "PRO", 0.027, (-0.245, 0.925, -0.2425), M_dark, extrude=0.0015, rot_z=90, bold=True)

# Chipset heatsink.
add_box("chipset", (0.1, 0.1, 0.026), (0.16, 0.43, -0.265), M_steel, bevel=0.014, seg=3)
add_text("chipset_text", "ASRock", 0.017, (0.16, 0.43, -0.2505), M_ice, extrude=0.001, rot_z=0, bold=True)

# Capacitors around the socket.
for i in range(5):
    add_cyl(f"cap_vrm_{i}", 0.012, 0.03, (-0.16 + i * 0.03, 1.078, -0.264), M_silver, axis="z", verts=14, bevel=0.003, seg=1)
for i in range(3):
    add_cyl(f"cap_audio_{i}", 0.011, 0.028, (-0.315 + i * 0.0, 0.62 - i * 0.03, -0.264), M_silver, axis="z", verts=14, bevel=0.003, seg=1)

# M.2 heatsink, PCIe slot, 24-pin connector, SATA ports.
add_box("m2_heatsink", (0.2, 0.045, 0.012), (0.08, 0.585, -0.272), M_steel_dark, bevel=0.008, seg=2)
add_box("pcie_slot", (0.34, 0.018, 0.014), (-0.11, 0.445, -0.271), M_rubber, bevel=0.004, seg=1)
add_box("atx_24pin", (0.026, 0.11, 0.022), (0.255, 0.95, -0.268), M_pearl, bevel=0.005, seg=2)
for i in range(2):
    add_box(f"sata_port_{i}", (0.032, 0.018, 0.022), (0.252, 0.52 - i * 0.03, -0.268), M_red if i == 0 else M_rubber, bevel=0.004, seg=1)


# --------------------------------------------------------------------------
#  AIO liquid cooler: pump block, hexagonal logo, tubes, top radiator
# --------------------------------------------------------------------------

pumpX, pumpY, pumpZ = -0.03, 0.9, -0.245
add_cyl("pump_body", 0.105, 0.06, (pumpX, pumpY, pumpZ), M_dark, axis="z", verts=56, bevel=0.008)
add_cyl("pump_face", 0.098, 0.006, (pumpX, pumpY, pumpZ + 0.032), M_dark2, axis="z", verts=56)
add_torus("pump_ring", 0.087, 0.0075, (pumpX, pumpY, pumpZ + 0.037), M_pump_ring, segs=56, sides=10)

add_prism("pump_hex_outer", ngon(6, 0.054, math.pi / 6), pumpZ + 0.040, 0.003, M_white_glow, center=(pumpX, pumpY), bevel=0.002, seg=1)
add_prism("pump_hex_inner", ngon(6, 0.042, math.pi / 6), pumpZ + 0.042, 0.003, M_dark, center=(pumpX, pumpY))
add_cyl("pump_hex_dot", 0.013, 0.004, (pumpX, pumpY, pumpZ + 0.045), M_white_glow, axis="z", verts=24)

tube_paths = [
    [(-0.09, 0.955, -0.238), (-0.13, 1.045, -0.205), (-0.06, 1.15, -0.175), (0.05, 1.218, -0.145), (0.18, 1.235, -0.115)],
    [(0.015, 0.965, -0.238), (0.03, 1.06, -0.205), (0.09, 1.16, -0.17), (0.17, 1.222, -0.14), (0.25, 1.238, -0.11)],
]
for idx, pts in enumerate(tube_paths):
    add_tube(f"aio_tube_{idx}", pts, 0.012, M_tube)

# Top-mounted radiator with a glowing front edge.
add_box("radiator", (0.46, 0.05, 0.24), (0.14, 1.243, -0.115), M_frame, bevel=0.014, seg=3)
add_box("radiator_fins", (0.4, 0.02, 0.22), (0.14, 1.213, -0.115), M_dark2, bevel=0.006, seg=2)
add_box("rad_edge", (0.44, 0.008, 0.006), (0.14, 1.243, 0.007), M_rad_edge, bevel=0.002, seg=1)


# --------------------------------------------------------------------------
#  RAM
# --------------------------------------------------------------------------

for i, x in enumerate((0.095, 0.135)):
    add_box(f"ram_body_{i}", (0.032, 0.285, 0.088), (x, 0.86, -0.255), M_silver if i == 0 else M_pearl, bevel=0.009, seg=3)
    add_box(f"ram_bar_{i}", (0.03, 0.02, 0.072), (x, 1.012, -0.255), M_ram0 if i == 0 else M_ram1, bevel=0.005, seg=2)


# --------------------------------------------------------------------------
#  Graphics card (MSI, no support bracket underneath)
# --------------------------------------------------------------------------

gpuX, gpuY, gpuZ = -0.11, 0.54, -0.125
add_box("gpu_body", (0.48, 0.11, 0.29), (gpuX, gpuY, gpuZ), M_gpu, bevel=0.026, seg=5)
add_box("gpu_backplate", (0.46, 0.014, 0.27), (gpuX, gpuY + 0.061, gpuZ), M_steel_dark, bevel=0.008, seg=3)

# Silver accent trims on the glass-facing side.
add_box("gpu_trim_low", (0.36, 0.012, 0.008), (gpuX, gpuY - 0.036, gpuZ + 0.143), M_silver, bevel=0.004, seg=2)
add_box("gpu_trim_top", (0.2, 0.01, 0.008), (gpuX - 0.1, gpuY + 0.032, gpuZ + 0.143), M_silver, bevel=0.003, seg=2)

# Red shield + white dragon mark + silver "msi" wordmark.
shield = [(0.0, 0.032), (0.03, 0.032), (0.03, 0.002), (0.0, -0.032), (-0.03, 0.002)]
add_prism("gpu_shield", shield, gpuZ + 0.148, 0.004, M_red, center=(gpuX - 0.2, gpuY), bevel=0.003, seg=1)
dragon = [(0.0, 0.014), (0.012, 0.008), (0.0, -0.014), (-0.012, 0.008)]
add_prism("gpu_dragon", dragon, gpuZ + 0.151, 0.003, M_white_glow, center=(gpuX - 0.2, gpuY))
add_text("gpu_msi_text", "msi", 0.066, (gpuX - 0.1, gpuY + 0.002, gpuZ + 0.1465), M_logo_silver, extrude=0.003, bold_italic=True)

# Dark slots where the JS adds the animated rainbow strip.
add_box("gpu_strip_slot_front", (0.44, 0.02, 0.006), (gpuX, gpuY + 0.062, gpuZ + 0.1455), M_strip_slot, bevel=0.003, seg=1)
add_box("gpu_strip_slot_top", (0.44, 0.006, 0.028), (gpuX, gpuY + 0.0685, gpuZ + 0.13), M_strip_slot, bevel=0.003, seg=1)

# 8-pin power sockets on the top edge.
for k, zz in enumerate((-0.135, -0.168)):
    add_box(f"gpu_power_socket_{k}", (0.03, 0.02, 0.024), (0.07, 0.602, zz), M_rubber, bevel=0.004, seg=1)

# PCI bracket on the rear-left end.
add_box("gpu_bracket", (0.012, 0.14, 0.3), (gpuX - 0.245, gpuY + 0.01, gpuZ - 0.005), M_silver, bevel=0.003, seg=2)
add_box("gpu_bracket_tab", (0.03, 0.02, 0.05), (gpuX - 0.235, gpuY + 0.06, gpuZ + 0.12), M_silver, bevel=0.004, seg=1)


# --------------------------------------------------------------------------
#  Rear RGB exhaust fan (blades are a separate node for JS animation)
# --------------------------------------------------------------------------

fanX, fanY, fanZ = -0.27, 1.095, -0.291
add_cyl("rear_fan_housing", 0.108, 0.024, (fanX, fanY, fanZ), M_dark, axis="z", verts=48, bevel=0.006)
add_torus("rear_fan_ring", 0.0925, 0.0085, (fanX, fanY, fanZ + 0.018), M_ring_rear, segs=56, sides=10)
add_torus("rear_fan_inner", 0.076, 0.006, (fanX, fanY, fanZ + 0.018), M_dark2, segs=48, sides=8)
add_cyl("rear_fan_cap", 0.021, 0.006, (fanX, fanY, fanZ + 0.035), M_ring_rear, axis="z", verts=24)


def build_fan_blades(name, center, material, blades=7, hub_r=0.028):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=hub_r,
        radius2=hub_r,
        depth=0.03,
    )
    for i in range(blades):
        a = 2 * math.pi * i / blades
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co.x *= 0.042
            v.co.y *= 0.082
            v.co.z *= 0.006
            v.co.y += 0.062
            v.co = Matrix.Rotation(0.55, 3, "Y") @ v.co
            v.co = Matrix.Rotation(a, 3, "Z") @ v.co
    return finish_bm(name, bm, material, location=center)


build_fan_blades("fan_rear_blades", (fanX, fanY, fanZ + 0.02), M_steel_dark)


# --------------------------------------------------------------------------
#  Neat cable runs
# --------------------------------------------------------------------------

add_tube("cable_gpu_0", [(0.08, 0.605, -0.14), (0.19, 0.6, -0.13), (0.265, 0.52, -0.12), (0.275, 0.42, -0.14), (0.25, 0.325, -0.17)], 0.0085, M_cable)
add_tube("cable_gpu_1", [(0.08, 0.605, -0.17), (0.2, 0.59, -0.165), (0.285, 0.5, -0.155), (0.292, 0.4, -0.17), (0.265, 0.32, -0.19)], 0.0085, M_cable)

for i in range(3):
    x = 0.285 + i * 0.013
    add_tube(
        f"cable_24pin_{i}",
        [(x - 0.025, 1.0, -0.272), (x, 0.965, -0.25), (x + 0.01, 0.75, -0.24), (x, 0.5, -0.235), (x - 0.01, 0.34, -0.23)],
        0.0055,
        M_cable,
    )

add_box("cable_comb_24", (0.05, 0.028, 0.026), (0.305, 0.62, -0.238), M_rubber, bevel=0.006, seg=2)
add_box("cable_comb_gpu", (0.02, 0.05, 0.03), (0.262, 0.47, -0.128), M_rubber, bevel=0.005, seg=2)


# --------------------------------------------------------------------------
#  Export
# --------------------------------------------------------------------------

for o in bpy.context.selected_objects:
    o.select_set(False)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
)
print("EXPORTED", OUT, os.path.getsize(OUT))
