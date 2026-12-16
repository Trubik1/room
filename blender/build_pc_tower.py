"""
Builds the PC tower (matching the real build photo) in Blender and exports it
as GLB + an editable .blend file for the Three.js scene.

Run headless:
  blender -b -P blender/build_pc_tower.py

Layout in Three.js local frame of the tower:
  +X = right (front panel side: AIO radiator + 2 intake fans)
  -X = left (rear: exhaust fan, GPU bracket)
  +Y = up
  +Z = towards the glass side panel

Blender coordinates are derived with T(x, y, z) = (x, -z, y), so the glTF
exporter (Y-up) writes the exact same local frame into the GLB.

Hello Kitty is modelled here (node "helloKitty"), so she is part of both the
Blender file and the GLB. Glass panel, rainbow GPU strip animation and RGB
cycling are handled in Three.js (pcTower.js).
"""

import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")
OUT = os.path.join(OUT_DIR, "pc_tower.glb")
BLEND = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pc_tower.blend")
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


def make_mat(name, color, rough=0.5, metal=0.0, emission=None, emit_strength=0.0, coat=0.0):
    """Colours are authored as sRGB (like Three.js hex values) and converted to linear."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    lin = tuple(srgb_to_linear(c) for c in color)
    b.inputs["Base Color"].default_value = (lin[0], lin[1], lin[2], 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat > 0:
        try:
            b.inputs["Coat Weight"].default_value = coat
        except Exception:
            pass
    if emission is not None:
        elin = tuple(srgb_to_linear(c) for c in emission)
        b.inputs["Emission Color"].default_value = (elin[0], elin[1], elin[2], 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    return m


def euler_mat(rot):
    return Euler((math.radians(rot[0]), math.radians(rot[1]), math.radians(rot[2])), "XYZ").to_matrix()


def finish_bm(name, bm, material, smooth=True, auto_smooth_deg=38.0, location=None, parent=None):
    for v in bm.verts:
        v.co = T(v.co)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    mesh.materials.append(material)
    if parent is not None:
        obj.parent = parent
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
        except Exception as exc:  # pragma: no cover
            print("auto smooth failed for", name, exc)
        obj.select_set(False)
    return obj


def add_box(name, size, loc, material, bevel=0.0, seg=2, rot=(0, 0, 0), parent=None):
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
    return finish_bm(name, bm, material, parent=parent)


def add_cyl(name, radius, depth, loc, material, axis="z", verts=48, bevel=0.0, seg=2, rot=(0, 0, 0), radius2=None, parent=None):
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
    return finish_bm(name, bm, material, parent=parent)


def add_sphere(name, radius, loc, material, scale=(1, 1, 1), segs=32, rings=20, rot=(0, 0, 0), parent=None, smooth_deg=80.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    Rs = Matrix.Diagonal((scale[0], scale[1], scale[2]))
    R = euler_mat(rot) @ Rs
    for v in bm.verts:
        v.co = R @ v.co + Vector(loc)
    return finish_bm(name, bm, material, auto_smooth_deg=smooth_deg, parent=parent)


def add_torus(name, R, r, loc, material, segs=56, sides=12, rot=(0, 0, 0), parent=None):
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
    return finish_bm(name, bm, material, parent=parent)


def add_prism(name, pts, z_front, depth, material, center=(0.0, 0.0), bevel=0.0, seg=2, rot_z=0.0, smooth=False, parent=None):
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
    return finish_bm(name, bm, material, smooth=smooth, parent=parent)


def add_tube(name, pts, radius, material, bevel_res=6, resolution=22, parent=None):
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
    if parent is not None:
        obj.parent = parent
    obj.select_set(False)
    return obj


def add_text(name, body, size, loc, material, extrude=0.002, bold_italic=False, bold=False, rot_z=0.0, parent=None, rot_extra=(0, 0, 0)):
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
    obj.rotation_euler = (math.radians(90 + rot_extra[0]), math.radians(rot_z + rot_extra[1]), math.radians(rot_extra[2]))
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
    if parent is not None:
        obj.parent = parent
    obj.select_set(False)
    return obj


def ngon(n, r, rot=0.0):
    return [(math.cos(rot + 2 * math.pi * i / n) * r, math.sin(rot + 2 * math.pi * i / n) * r) for i in range(n)]


# --------------------------------------------------------------------------
#  Materials
# --------------------------------------------------------------------------

M_frame = make_mat("frame_metal", (0.035, 0.04, 0.052), 0.32, 0.75)
M_panel = make_mat("case_panel", (0.05, 0.056, 0.072), 0.42, 0.55)
M_dark = make_mat("interior_dark", (0.028, 0.03, 0.04), 0.55, 0.35)
M_dark2 = make_mat("interior_black", (0.009, 0.01, 0.014), 0.4, 0.4)
M_pcb = make_mat("pcb", (0.02, 0.03, 0.03), 0.62, 0.15)
M_silver = make_mat("silver", (0.72, 0.75, 0.8), 0.25, 0.95)
M_pearl = make_mat("pearl", (0.85, 0.83, 0.79), 0.32, 0.3)
M_ice = make_mat("white_alu", (0.82, 0.86, 0.9), 0.28, 0.65)
M_steel = make_mat("steel", (0.5, 0.52, 0.56), 0.35, 0.7)
M_steel_dark = make_mat("steel_dark", (0.12, 0.13, 0.16), 0.38, 0.7)
M_gpu = make_mat("gpu_dark", (0.04, 0.045, 0.06), 0.32, 0.65)
M_fin = make_mat("heatsink_fin", (0.3, 0.32, 0.36), 0.3, 0.85)
M_rubber = make_mat("rubber", (0.01, 0.01, 0.012), 0.9, 0.0)
M_tube = make_mat("aio_tube", (0.075, 0.08, 0.095), 0.55, 0.25)
M_cable = make_mat("cable", (0.018, 0.019, 0.024), 0.75, 0.05)
M_white_glow = make_mat("emissive_white", (0.9, 0.92, 0.95), 0.4, 0.0, emission=(1.0, 1.0, 1.0), emit_strength=2.2)
M_logo_silver = make_mat("logo_silver", (0.85, 0.87, 0.9), 0.3, 0.5, emission=(0.9, 0.92, 0.95), emit_strength=0.7)
M_red = make_mat("logo_red", (0.74, 0.07, 0.11), 0.35, 0.2, emission=(0.7, 0.08, 0.12), emit_strength=0.5)
M_led = make_mat("led_cyan", (0.1, 0.6, 0.9), 0.4, 0.0, emission=(0.5, 0.9, 1.0), emit_strength=2.2)
M_gold = make_mat("gold_contact", (0.85, 0.66, 0.25), 0.3, 0.9)
M_strip_slot = make_mat("gpu_strip_slot", (0.01, 0.01, 0.013), 0.5, 0.2)

# Hello Kitty materials.
M_kw = make_mat("kitty_white", (0.97, 0.96, 0.94), 0.36, 0.0, coat=0.15)
M_kr = make_mat("kitty_red", (0.86, 0.11, 0.15), 0.34, 0.0, coat=0.15)
M_kb = make_mat("kitty_black", (0.03, 0.03, 0.035), 0.28, 0.0)
M_ky = make_mat("kitty_yellow", (0.96, 0.72, 0.18), 0.34, 0.0)
M_kwh = make_mat("kitty_whisker", (0.24, 0.24, 0.28), 0.55, 0.0)


def rgb_mat(name, col):
    return make_mat(name, (0.02, 0.02, 0.02), 0.35, 0.0, emission=col, emit_strength=3.2)


M_ring_rear = rgb_mat("rgb_rear_ring", (1.0, 0.45, 0.8))
M_pump_ring = rgb_mat("rgb_pump_ring", (0.55, 0.85, 1.0))
M_front_ring = rgb_mat("rgb_front_ring", (0.75, 0.55, 1.0))
M_ram0 = rgb_mat("rgb_ram_0", (0.4, 0.85, 1.0))
M_ram1 = rgb_mat("rgb_ram_1", (1.0, 0.5, 0.85))


# --------------------------------------------------------------------------
#  Case shell
# --------------------------------------------------------------------------

for sx in (-1, 1):
    for sz in (-1, 1):
        add_cyl(f"foot_{sx}_{sz}", 0.044, 0.06, (sx * 0.34, 0.03, sz * 0.24), M_rubber, axis="y", verts=24, bevel=0.008)

add_box("base_plate", (0.88, 0.04, 0.68), (0, 0.08, 0), M_panel, bevel=0.018, seg=4)
add_box("top_plate", (0.90, 0.06, 0.70), (0, 1.31, 0), M_panel, bevel=0.024, seg=4)

# Top mesh vents: three rows of slots.
for row, zc in enumerate((-0.18, -0.04, 0.10)):
    for i in range(9):
        add_box(
            f"top_slot_{row}_{i}",
            (0.032, 0.004, 0.085),
            (-0.28 + i * 0.07, 1.3415, zc),
            M_rubber,
            bevel=0.0015,
            seg=1,
        )

add_box("back_panel", (0.82, 1.18, 0.025), (0, 0.69, -0.3175), M_panel, bevel=0.006)
for sx in (-1, 1):
    add_box(f"side_panel_{sx}", (0.028, 1.18, 0.6), (sx * 0.416, 0.69, -0.03), M_panel, bevel=0.008)

# Intake vent grille on the +X panel (behind the front radiator).
for col_i, zc in enumerate((-0.15, -0.05, 0.05)):
    for i in range(10):
        add_box(
            f"intake_slit_{col_i}_{i}",
            (0.006, 0.026, 0.065),
            (0.4325, 0.3 + i * 0.052, zc),
            M_rubber,
            bevel=0.0015,
            seg=1,
        )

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
add_box("shroud_lip", (0.77, 0.012, 0.02), (0, 0.318, 0.245), M_dark2, bevel=0.005, seg=2)

# Vent slots on the shroud top.
for i in range(6):
    add_box(f"shroud_vent_{i}", (0.07, 0.004, 0.02), (-0.26 + i * 0.085, 0.316, 0.13), M_rubber, bevel=0.0015, seg=1)
# Cable grommet at the right end of the shroud.
add_box("shroud_grommet", (0.07, 0.012, 0.05), (0.27, 0.319, 0.06), M_rubber, bevel=0.009, seg=2)

add_box("motherboard", (0.64, 0.88, 0.025), (-0.05, 0.76, -0.2925), M_pcb, bevel=0.006, seg=2)

# Board mounting screws.
for sx, sy in [(-0.345, 1.16), (0.245, 1.16), (-0.345, 0.36), (0.245, 0.36), (0.245, 0.76)]:
    add_cyl(f"mb_screw_{sx}_{sy}", 0.009, 0.006, (sx, sy, -0.277), M_silver, axis="z", verts=14, bevel=0.0015, seg=1)

# VRM heatsinks with a finned top block.
add_box("vrm_top", (0.2, 0.052, 0.036), (-0.05, 1.13, -0.26), M_ice, bevel=0.012, seg=3)
for i in range(5):
    add_box(f"vrm_top_fin_{i}", (0.026, 0.008, 0.034), (-0.12 + i * 0.035, 1.158, -0.26), M_steel, bevel=0.002, seg=1)

add_box("vrm_left_back", (0.06, 0.14, 0.03), (-0.245, 0.93, -0.272), M_steel, bevel=0.008, seg=2, rot=(0, 0, -4.5))
add_box("vrm_left_plate", (0.055, 0.11, 0.012), (-0.245, 0.925, -0.256), M_pearl, bevel=0.008, seg=3, rot=(0, 0, -4.5))
add_text("pro_text", "PRO", 0.027, (-0.245, 0.925, -0.2405), M_dark, extrude=0.0015, rot_z=90, bold=True)

# Chipset heatsink with grooves + ASRock label.
add_box("chipset", (0.105, 0.105, 0.026), (0.16, 0.43, -0.265), M_steel, bevel=0.014, seg=3)
for i in range(4):
    add_box(f"chipset_groove_{i}", (0.008, 0.07, 0.005), (0.13 + i * 0.02, 0.445, -0.2505), M_dark, bevel=0.0015, seg=1)
add_text("chipset_text", "ASRock", 0.017, (0.16, 0.41, -0.2505), M_ice, extrude=0.001, rot_z=0, bold=True)

# Capacitors (solid-state, with silver cans) around the socket and audio area.
for i in range(6):
    add_cyl(f"cap_vrm_{i}", 0.012, 0.03, (-0.16 + i * 0.03, 1.078, -0.264), M_silver, axis="z", verts=14, bevel=0.003, seg=1)
for i in range(3):
    add_cyl(f"cap_audio_{i}", 0.011, 0.028, (-0.315, 0.64 - i * 0.032, -0.264), M_silver, axis="z", verts=14, bevel=0.003, seg=1)
    add_cyl(f"cap_audio_top_{i}", 0.008, 0.004, (-0.315, 0.64 - i * 0.032, -0.248), M_gold, axis="z", verts=14)

# M.2 heatsink with ribs, PCIe slots, 24-pin + 8-pin EPS, SATA ports, headers.
add_box("m2_heatsink", (0.2, 0.05, 0.014), (0.08, 0.585, -0.272), M_steel_dark, bevel=0.008, seg=2)
for i in range(5):
    add_box(f"m2_rib_{i}", (0.03, 0.006, 0.006), (-0.01 + i * 0.04, 0.585, -0.2635), M_dark2, bevel=0.0015, seg=1)
add_box("pcie_slot", (0.34, 0.018, 0.014), (-0.11, 0.445, -0.271), M_rubber, bevel=0.004, seg=1)
add_box("pcie_slot_1", (0.1, 0.016, 0.014), (-0.24, 0.385, -0.271), M_rubber, bevel=0.004, seg=1)
add_box("atx_24pin", (0.026, 0.11, 0.024), (0.255, 0.95, -0.267), M_pearl, bevel=0.005, seg=2)
add_box("eps_8pin", (0.07, 0.024, 0.024), (-0.25, 1.185, -0.267), M_dark2, bevel=0.005, seg=2)
for i in range(2):
    add_box(f"sata_port_{i}", (0.034, 0.018, 0.024), (0.25, 0.52 - i * 0.03, -0.266), M_red if i == 0 else M_rubber, bevel=0.004, seg=1)
add_box("front_panel_header", (0.09, 0.018, 0.02), (0.12, 0.362, -0.27), M_steel_dark, bevel=0.004, seg=1)
add_box("usb3_header", (0.08, 0.02, 0.02), (0.19, 0.345, -0.27), M_dark2, bevel=0.004, seg=1)
add_text("board_model_text", "B450M", 0.016, (0.05, 0.35, -0.274), M_ice, extrude=0.001, rot_z=0, bold=True)


# --------------------------------------------------------------------------
#  AIO liquid cooler: pump block, tubes, FRONT-mounted radiator
# --------------------------------------------------------------------------

pumpX, pumpY, pumpZ = -0.03, 0.9, -0.245
add_cyl("pump_body", 0.105, 0.06, (pumpX, pumpY, pumpZ), M_dark, axis="z", verts=56, bevel=0.008)
add_cyl("pump_face", 0.098, 0.006, (pumpX, pumpY, pumpZ + 0.032), M_dark2, axis="z", verts=56)
add_torus("pump_ring", 0.087, 0.0075, (pumpX, pumpY, pumpZ + 0.037), M_pump_ring, segs=56, sides=10)

add_prism("pump_hex_outer", ngon(6, 0.054, math.pi / 6), pumpZ + 0.040, 0.003, M_white_glow, center=(pumpX, pumpY), bevel=0.002, seg=1)
add_prism("pump_hex_inner", ngon(6, 0.042, math.pi / 6), pumpZ + 0.042, 0.003, M_dark, center=(pumpX, pumpY))
add_cyl("pump_hex_dot", 0.013, 0.004, (pumpX, pumpY, pumpZ + 0.045), M_white_glow, axis="z", verts=24)

# Braided tubes sweeping right and down into the top of the front radiator.
tube_paths = [
    [(-0.09, 0.955, -0.238), (-0.145, 1.06, -0.21), (-0.07, 1.18, -0.18), (0.10, 1.235, -0.155), (0.26, 1.215, -0.15), (0.335, 1.12, -0.145)],
    [(0.015, 0.965, -0.238), (0.035, 1.07, -0.205), (0.10, 1.17, -0.17), (0.22, 1.205, -0.14), (0.315, 1.16, -0.08), (0.34, 1.09, -0.075)],
]
for idx, pts in enumerate(tube_paths):
    add_tube(f"aio_tube_{idx}", pts, 0.0125, M_tube)

# Tube fittings at the radiator top tank.
add_cyl("rad_fitting_0", 0.019, 0.035, (0.335, 1.125, -0.145), M_steel_dark, axis="y", verts=20, bevel=0.004)
add_cyl("rad_fitting_1", 0.019, 0.035, (0.34, 1.095, -0.075), M_steel_dark, axis="y", verts=20, bevel=0.004)

# Front-mounted radiator (vertical, along the +X front panel).
rad_x = 0.365
add_box("radiator_core", (0.034, 0.78, 0.215), (rad_x, 0.76, -0.10), M_steel_dark, bevel=0.006, seg=2)
# Fins visible from the side.
for i in range(22):
    add_box(f"radiator_fin_{i}", (0.04, 0.008, 0.205), (rad_x, 0.39 + i * 0.035, -0.10), M_fin, bevel=0.0015, seg=1)
add_box("radiator_tank_top", (0.052, 0.06, 0.235), (rad_x, 1.16, -0.10), M_frame, bevel=0.014, seg=3)
add_box("radiator_tank_bottom", (0.052, 0.06, 0.235), (rad_x, 0.36, -0.10), M_frame, bevel=0.014, seg=3)
for zc in (-0.205, 0.005):
    add_box(f"radiator_rail_{zc}", (0.048, 0.78, 0.016), (rad_x, 0.76, zc), M_frame, bevel=0.005, seg=2)


# --------------------------------------------------------------------------
#  Fans (swept blades, ARGB ring, frame) — rear exhaust + 2 front intake
# --------------------------------------------------------------------------

def build_blades_bm(blade_count=9, hub_r=0.028, r_in=0.03, r_out=0.098):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24, radius1=hub_r, radius2=hub_r, depth=0.024)
    hub_edges = [e for e in bm.edges if abs(abs(e.verts[0].co.z) - 0.012) < 1e-6 and abs(e.verts[1].co.z - e.verts[0].co.z) < 1e-6]
    try:
        bmesh.ops.bevel(bm, geom=hub_edges, offset=0.003, offset_type="OFFSET", segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    except Exception:
        pass
    for i in range(blade_count):
        a0 = 2 * math.pi * i / blade_count
        pts = []
        for k in range(3):
            t = k / 2
            ang = -0.34 + 0.28 * t
            pts.append((math.cos(ang) * r_in, math.sin(ang) * r_in))
        for k in range(4):
            t = k / 3
            ang = 0.12 + 0.58 * (1 - t)
            r = r_in + 0.035 + (r_out - r_in - 0.035) * (0.6 + 0.4 * (1 - t))
            pts.append((math.cos(ang) * r, math.sin(ang) * r))
        Rz = Matrix.Rotation(a0, 3, "Z")
        Ry = Matrix.Rotation(0.5, 3, "Y")

        def tf(x, y, z):
            return Rz @ (Ry @ Vector((x, y, z)))

        front = [bm.verts.new(tf(x, y, 0.0025)) for x, y in pts]
        back = [bm.verts.new(tf(x, y, -0.0025)) for x, y in pts]
        bm.faces.new(front)
        bm.faces.new(list(reversed(back)))
        n = len(pts)
        for j in range(n):
            j2 = (j + 1) % n
            bm.faces.new((front[j], front[j2], back[j2], back[j]))
    return bm


def add_fan(prefix, center, axis="-x", rgb_mat=None, spin_name=None, blades=9):
    """Fan assembly. Local frame: face towards local +Z. axis='-x' turns it to face -X."""
    c = Vector(center)
    if axis == "-x":
        R_axis = Euler((0, math.radians(-90), 0), "XYZ").to_matrix()
        out_dir = Vector((-1, 0, 0))
    else:
        R_axis = Matrix.Identity(3)
        out_dir = Vector((0, 0, 1))

    def local_bm_box(nm, size, loc, mat, bevel=0.0, seg=2, rot=(0, 0, 0)):
        w, h, d = size
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, offset_type="OFFSET", segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        Rl = euler_mat(rot)
        for v in bm.verts:
            v.co = c + R_axis @ (Rl @ v.co + Vector(loc))
        return finish_bm(nm, bm, mat)

    def local_bm_cyl(nm, radius, depth, loc, mat, verts=24, bevel=0.0, seg=2, smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=radius, radius2=radius, depth=depth)
        if bevel > 0:
            edges = [e for e in bm.edges if abs(abs(e.verts[0].co.z) - depth / 2) < 1e-6 and abs(e.verts[1].co.z - e.verts[0].co.z) < 1e-6]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        for v in bm.verts:
            v.co = c + R_axis @ (v.co + Vector(loc))
        return finish_bm(nm, bm, mat, smooth=smooth)

    def local_bm_torus(nm, R, r, loc, mat, segs=56, sides=10):
        bm = bmesh.new()
        rings = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            ring = []
            for j in range(sides):
                b = 2 * math.pi * j / sides
                ring.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
            rings.append(ring)
        for i in range(segs):
            for j in range(sides):
                bm.faces.new((rings[i][j], rings[(i + 1) % segs][j], rings[(i + 1) % segs][(j + 1) % sides], rings[i][(j + 1) % sides]))
        for v in bm.verts:
            v.co = c + R_axis @ (v.co + Vector(loc))
        return finish_bm(nm, bm, mat)

    # Square frame with corner pads and screws.
    local_bm_box(f"{prefix}_frame", (0.228, 0.228, 0.026), (0, 0, 0), M_dark2, bevel=0.02, seg=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            local_bm_cyl(f"{prefix}_pad_{sx}_{sy}", 0.013, 0.006, (sx * 0.092, sy * 0.092, 0.0145), M_rubber, verts=18, bevel=0.0015, seg=1)
    # Circular shroud and ARGB rings.
    local_bm_torus(f"{prefix}_shroud", 0.1, 0.008, (0, 0, 0.014), M_dark)
    local_bm_torus(f"{prefix}_rgb_ring", 0.087, 0.008, (0, 0, 0.0165), rgb_mat, segs=60, sides=10)
    local_bm_torus(f"{prefix}_inner_ring", 0.071, 0.005, (0, 0, 0.0175), M_dark2, segs=48, sides=8)
    local_bm_cyl(f"{prefix}_hub_cap", 0.02, 0.006, (0, 0, 0.024), rgb_mat, verts=24, bevel=0.002, seg=1)

    # Spinning blades as a separate, rotation-free node.
    if spin_name:
        bm = build_blades_bm(blade_count=blades)
        for v in bm.verts:
            v.co = R_axis @ v.co
        node_loc = c + out_dir * 0.007
        finish_bm(spin_name, bm, M_steel_dark, location=node_loc)


# Rear exhaust fan.
add_fan("rear_fan", (-0.27, 1.095, -0.286), axis="z", rgb_mat=M_ring_rear, spin_name="fan_rear_blades", blades=9)
# Two front intake fans mounted on the radiator (facing into the case).
add_fan("front_fan_top", (0.318, 0.98, -0.10), axis="-x", rgb_mat=M_front_ring, spin_name="fan_front_blades_0", blades=9)
add_fan("front_fan_bottom", (0.318, 0.56, -0.10), axis="-x", rgb_mat=M_front_ring, spin_name="fan_front_blades_1", blades=9)


# --------------------------------------------------------------------------
#  RAM
# --------------------------------------------------------------------------

for i, x in enumerate((0.095, 0.135)):
    add_box(f"ram_body_{i}", (0.032, 0.285, 0.088), (x, 0.86, -0.255), M_silver if i == 0 else M_pearl, bevel=0.009, seg=3)
    add_box(f"ram_trim_{i}", (0.034, 0.022, 0.09), (x, 0.996, -0.255), M_steel_dark, bevel=0.006, seg=2)
    add_box(f"ram_bar_{i}", (0.03, 0.022, 0.072), (x, 1.014, -0.255), M_ram0 if i == 0 else M_ram1, bevel=0.006, seg=2)


# --------------------------------------------------------------------------
#  Graphics card (MSI, no support bracket underneath)
# --------------------------------------------------------------------------

gpuX, gpuY, gpuZ = -0.11, 0.54, -0.125
add_box("gpu_body", (0.48, 0.11, 0.29), (gpuX, gpuY, gpuZ), M_gpu, bevel=0.026, seg=5)
add_box("gpu_backplate", (0.46, 0.014, 0.27), (gpuX, gpuY + 0.061, gpuZ), M_steel_dark, bevel=0.008, seg=3)

# Angular shroud facets on the glass-facing side.
add_box("gpu_facet_a", (0.16, 0.032, 0.02), (gpuX - 0.13, gpuY + 0.035, gpuZ + 0.136), M_gpu, bevel=0.008, seg=2, rot=(0, 0, -8))
add_box("gpu_facet_b", (0.14, 0.026, 0.02), (gpuX + 0.13, gpuY - 0.032, gpuZ + 0.136), M_gpu, bevel=0.008, seg=2, rot=(0, 0, -8))
add_box("gpu_trim_low", (0.38, 0.012, 0.01), (gpuX, gpuY - 0.038, gpuZ + 0.145), M_silver, bevel=0.004, seg=2)
add_box("gpu_trim_top", (0.2, 0.01, 0.01), (gpuX - 0.1, gpuY + 0.034, gpuZ + 0.145), M_silver, bevel=0.003, seg=2)

# Red shield + white dragon mark + silver "msi" wordmark.
shield = [(0.0, 0.032), (0.03, 0.032), (0.03, 0.002), (0.0, -0.032), (-0.03, 0.002)]
add_prism("gpu_shield", shield, gpuZ + 0.1505, 0.004, M_red, center=(gpuX - 0.2, gpuY), bevel=0.003, seg=1)
dragon = [(0.0, 0.014), (0.012, 0.008), (0.0, -0.014), (-0.012, 0.008)]
add_prism("gpu_dragon", dragon, gpuZ + 0.1535, 0.003, M_white_glow, center=(gpuX - 0.2, gpuY))
add_text("gpu_msi_text", "msi", 0.066, (gpuX - 0.1, gpuY + 0.002, gpuZ + 0.149), M_logo_silver, extrude=0.003, bold_italic=True)

# Dark slots where the JS adds the animated rainbow strip.
add_box("gpu_strip_slot_front", (0.44, 0.02, 0.006), (gpuX, gpuY + 0.062, gpuZ + 0.1455), M_strip_slot, bevel=0.003, seg=1)
add_box("gpu_strip_slot_top", (0.44, 0.006, 0.028), (gpuX, gpuY + 0.0685, gpuZ + 0.13), M_strip_slot, bevel=0.003, seg=1)

# Underside fans (hung on the bottom of the card, mostly visible from low angles).
for fx in (-0.24, 0.02):
    add_torus(f"gpu_under_fan_{fx}", 0.075, 0.007, (fx, gpuY - 0.057, gpuZ), M_dark2, segs=40, sides=8, rot=(90, 0, 0))
    add_cyl(f"gpu_under_hub_{fx}", 0.025, 0.01, (fx, gpuY - 0.058, gpuZ), M_dark, axis="y", verts=20)

# 8-pin power sockets on the top edge.
for k, zz in enumerate((-0.135, -0.168)):
    add_box(f"gpu_power_socket_{k}", (0.03, 0.02, 0.024), (0.07, 0.602, zz), M_rubber, bevel=0.004, seg=1)

# PCI bracket on the rear-left end + spare slot covers on the rear wall.
add_box("gpu_bracket", (0.012, 0.14, 0.3), (gpuX - 0.245, gpuY + 0.01, gpuZ - 0.005), M_silver, bevel=0.003, seg=2)
add_box("gpu_bracket_tab", (0.03, 0.02, 0.05), (gpuX - 0.235, gpuY + 0.06, gpuZ + 0.12), M_silver, bevel=0.004, seg=1)
for k in range(4):
    add_box(f"pci_slot_cover_{k}", (0.01, 0.024, 0.26), (-0.392, 0.43 - k * 0.034, -0.14), M_steel, bevel=0.003, seg=1)


# --------------------------------------------------------------------------
#  Hello Kitty (part of the PC model, standing on the GPU backplate)
# --------------------------------------------------------------------------

KITTY_POS = (-0.145, 0.608, -0.075)
KITTY_SCALE = 0.72


def add_hello_kitty(center, scale):
    emp = bpy.data.objects.new("helloKitty", None)
    emp.empty_display_size = 0.06
    emp.empty_display_type = "PLAIN_AXES"
    col.objects.link(emp)
    emp.location = T(center)
    emp.scale = (scale, scale, scale)

    def part(obj):
        obj.parent = emp
        return obj

    # Body + feet + arms.
    part(add_box("kitty_body", (0.16, 0.14, 0.1), (0, 0.075, 0), M_kw, bevel=0.048, seg=6))
    for sx in (-1, 1):
        part(add_sphere(f"kitty_foot_{sx}", 0.036, (sx * 0.047, 0.028, 0.022), M_kw, scale=(1, 0.78, 1.25), segs=24, rings=16))
        part(add_sphere(f"kitty_arm_{sx}", 0.032, (sx * 0.098, 0.09, 0.012), M_kw, scale=(0.85, 1.25, 0.9), rot=(0, 0, -sx * 26), segs=20, rings=14))

    # Head.
    part(add_sphere("kitty_head", 0.097, (0, 0.192, 0.0), M_kw, scale=(1.08, 0.93, 0.9), segs=40, rings=28))
    for sx in (-1, 1):
        part(add_cyl(f"kitty_ear_{sx}", 0.039, 0.078, (sx * 0.066, 0.271, -0.004), M_kw, axis="y", verts=24, radius2=0.004, bevel=0.0, seg=1, rot=(0, 0, -sx * 20)))
    # Bow: two loops + knot.
    bow_c = Vector((0.07, 0.267, 0.064))
    Rbow = Euler((0, 0, math.radians(0.28 * 180 / math.pi)), "XYZ").to_matrix()
    for sx in (-1, 1):
        off = Rbow @ Vector((sx * 0.04, 0.0, 0.0))
        part(add_sphere(f"kitty_bow_{sx}", 0.042, tuple(bow_c + off), M_kr, scale=(1.22, 0.66, 0.34), rot=(0, 0, 16 + sx * 24), segs=24, rings=16))
    part(add_sphere("kitty_bow_knot", 0.022, tuple(bow_c + Vector((0, 0, 0.008))), M_kr, scale=(0.95, 0.95, 0.8), segs=20, rings=14))

    # Eyes, nose, whiskers.
    for sx in (-1, 1):
        part(add_sphere(f"kitty_eye_{sx}", 0.0165, (sx * 0.039, 0.196, 0.081), M_kb, scale=(0.86, 1.15, 0.55), segs=20, rings=14))
        for k in range(2):
            wy = 0.178 + k * 0.024
            angle = sx * (9 if k == 0 else -7)
            part(add_box(f"kitty_whisker_{sx}_{k}", (0.05, 0.0045, 0.0045), (sx * 0.127, wy, 0.055), M_kwh, bevel=0.002, seg=1, rot=(0, 0, angle)))
    part(add_sphere("kitty_nose", 0.0145, (0, 0.172, 0.0855), M_ky, scale=(1.2, 0.85, 0.72), segs=20, rings=14))
    return emp


kitty_empty = add_hello_kitty(KITTY_POS, KITTY_SCALE)


# --------------------------------------------------------------------------
#  Neat cable runs
# --------------------------------------------------------------------------

add_tube("cable_gpu_0", [(0.08, 0.605, -0.14), (0.19, 0.6, -0.13), (0.255, 0.52, -0.12), (0.26, 0.42, -0.14), (0.235, 0.33, -0.17), (0.22, 0.305, -0.20)], 0.008, M_cable)
add_tube("cable_gpu_1", [(0.08, 0.605, -0.17), (0.2, 0.59, -0.165), (0.27, 0.5, -0.155), (0.275, 0.4, -0.17), (0.25, 0.325, -0.19), (0.235, 0.305, -0.21)], 0.008, M_cable)
add_box("cable_comb_gpu", (0.05, 0.024, 0.036), (0.25, 0.5, -0.135), M_rubber, bevel=0.006, seg=2)

for i in range(4):
    x = 0.275 + i * 0.011
    add_tube(
        f"cable_24pin_{i}",
        [(x - 0.02, 0.995, -0.272), (x, 0.96, -0.25), (x + 0.012, 0.76, -0.24), (x + 0.008, 0.5, -0.236), (x - 0.01, 0.34, -0.228), (x - 0.012, 0.315, -0.215)],
        0.0048,
        M_cable,
    )
add_box("cable_comb_24_a", (0.058, 0.022, 0.026), (0.293, 0.8, -0.241), M_rubber, bevel=0.005, seg=2)
add_box("cable_comb_24_b", (0.058, 0.022, 0.026), (0.296, 0.52, -0.236), M_rubber, bevel=0.005, seg=2)

# Front panel / fan cables tucked along the bottom of the case.
add_tube("cable_front_panel", [(-0.02, 0.31, 0.18), (0.08, 0.302, 0.05), (0.1, 0.3, -0.08), (0.05, 0.32, -0.22)], 0.004, M_cable)
add_tube("cable_fan_0", [(0.31, 0.67, -0.11), (0.3, 0.66, -0.18), (0.26, 0.5, -0.23), (0.24, 0.34, -0.24)], 0.0035, M_cable)
add_tube("cable_fan_1", [(0.31, 1.09, -0.11), (0.28, 1.16, -0.16), (0.2, 1.2, -0.2), (0.06, 1.18, -0.24)], 0.0035, M_cable)


# --------------------------------------------------------------------------
#  Export GLB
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


# --------------------------------------------------------------------------
#  Blender scene extras (camera + lights) for the editable .blend file.
#  Added after the GLB export so they do not end up in the web asset.
# --------------------------------------------------------------------------

cam_data = bpy.data.cameras.new("PreviewCamera")
cam = bpy.data.objects.new("PreviewCamera", cam_data)
col.objects.link(cam)
cam.location = T((0.5, 0.95, 2.0))
look_dir = T((0.02, 0.72, 0.0)) - cam.location
cam.rotation_euler = look_dir.to_track_quat("-Z", "Y").to_euler()
cam_data.lens = 48
cam_data.clip_start = 0.01
cam_data.clip_end = 50
bpy.context.scene.camera = cam


def add_area_light(name, loc, target, energy, color, size):
    ldata = bpy.data.lights.new(name, "AREA")
    ldata.energy = energy
    ldata.color = color
    ldata.size = size
    obj = bpy.data.objects.new(name, ldata)
    col.objects.link(obj)
    obj.location = T(loc)
    d = T(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return obj


add_area_light("Key_Softbox", (0.9, 1.9, 2.3), (0.0, 0.75, 0.0), 140, (1.0, 0.96, 0.92), 1.6)
add_area_light("Fill_Cool", (-1.3, 1.2, 1.9), (-0.1, 0.75, 0.0), 60, (0.72, 0.82, 1.0), 1.8)
add_area_light("Rim_Pink", (1.0, 0.4, -1.6), (0.0, 0.75, -0.1), 50, (1.0, 0.5, 0.8), 1.2)

world = bpy.data.worlds.new("TowerWorld")
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.02, 0.02, 0.03, 1.0)
    bg.inputs[1].default_value = 0.5
bpy.context.scene.world = world

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.region_3d.view_perspective = "CAMERA"
                    space.shading.type = "MATERIAL"
                    space.overlay.show_floor = False
                    space.overlay.show_axis_x = False
                    space.overlay.show_axis_y = False

bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("SAVED_BLEND", BLEND, os.path.getsize(BLEND))
