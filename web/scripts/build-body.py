#!/usr/bin/env python3
"""Builds a surface of the 3D figure, web/public/models/body-{male,female}.bin, from MakeHuman's
base mesh. Both have the same vertices in the same order: the front relies on it.

Sources, released as CC0 by the MakeHuman project (see LICENSE.ASSETS.md in
github.com/makehumancommunity/makehuman):
  makehuman/data/3dobjs/base.obj
  makehuman/data/targets/macrodetails/{african,asian,caucasian}-{male,female}-young.target
  makehuman/data/targets/macrodetails/universal-{male,female}-young-maxmuscle-averageweight.target
  makehuman/data/rigs/default.mhskel and default_weights.mhw

Usage (the same with -female- for body-female.bin):
  python3 web/scripts/build-body.py base.obj default.mhskel default_weights.mhw \\
      web/public/models/body-male.bin african-male-young.target=0.333 asian-male-young.target=0.333 \\
      caucasian-male-young.target=0.334 universal-male-young-maxmuscle-averageweight.target=1

Keeps the skin only (the "body" group), applies the targets (MakeHuman's base mesh is
androgynous: the gender comes with the ethnic targets, mixed here in equal parts so the
figure is nobody in particular, then the muscle one), smooths the tip of the chest, lowers the arms
and brings the legs together with the default rig's skinning weights (MakeHuman's rest pose
has the arms up at about 50 degrees), moves the feet to y = 0, converts decimetres to metres
and writes:
  "BODY", version (u32), vertex count (u32), index count (u32), bbox min and max (6 x f32),
  positions quantised to u16 within the bbox (3 per vertex), triangle indices (u16).
Prints the joints the figure's muscle regions are placed from.
"""
import json
import math
import struct
import sys

import numpy as np

# Rotations in the frontal plane, in degrees: arms down towards the body, legs together.
ARM_DOWN = 30.0
LEG_IN = 5.0
# A dress form rather than a nude: the tip of the chest (a vertex of base.obj, on one side) is
# smoothed out this far around, in metres.
CHEST_POINT = 1793
CHEST_RADIUS = 0.024
CHEST_PASSES = 80
JOINTS = [
    "joint-neck",
    "joint-head",
    "joint-pelvis",
    "joint-spine-1",
    "joint-spine-3",
    "joint-r-clavicle",
    "joint-r-shoulder",
    "joint-r-elbow",
    "joint-r-hand",
    "joint-r-upper-leg",
    "joint-r-knee",
    "joint-r-ankle",
]


def read_obj(path):
    vertices, groups, current = [], {}, None
    with open(path) as source:
        for line in source:
            if line.startswith("v "):
                vertices.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("g "):
                current = line.split()[1]
            elif line.startswith("f "):
                face = [int(p.split("/")[0]) - 1 for p in line.split()[1:]]
                groups.setdefault(current, []).append(face)
    return np.array(vertices, dtype=np.float64), groups


def apply_target(vertices, path, weight):
    with open(path) as source:
        for line in source:
            if not line.strip() or line.startswith("#"):
                continue
            index, dx, dy, dz = line.split()
            vertices[int(index)] += weight * np.array([float(dx), float(dy), float(dz)])


def descendants(bones, root):
    found = {root}
    changed = True
    while changed:
        changed = False
        for name, bone in bones.items():
            if bone["parent"] in found and name not in found:
                found.add(name)
                changed = True
    return found


def joint_position(vertices, skeleton, joint):
    return vertices[skeleton["joints"][joint]].mean(0)


def pose(vertices, skeleton, weights, root, angle):
    """Turns the bone chain from `root` down by `angle` degrees about the z axis through its
    head, each vertex as much as the chain's weights on it (linear blend skinning)."""
    chain = descendants(skeleton["bones"], root)
    centre = joint_position(vertices, skeleton, skeleton["bones"][root]["head"])
    blend = np.zeros(len(vertices))
    for bone in chain:
        for index, weight in weights.get(bone, []):
            blend[index] += weight
    # Helper joints follow the bone they belong to, fully.
    for bone in chain:
        for end in ("head", "tail"):
            if bone != root or end == "tail":
                blend[skeleton["joints"][skeleton["bones"][bone][end]]] = 1.0
    theta = math.radians(angle)
    c, s = math.cos(theta), math.sin(theta)
    relative = vertices - centre
    turned = np.stack(
        [relative[:, 0] * c - relative[:, 1] * s, relative[:, 0] * s + relative[:, 1] * c, relative[:, 2]],
        axis=1,
    )
    vertices += blend[:, None] * (turned - relative)


def smooth_chest(positions, triangles, point):
    """Moves the vertices around the tip of the chest, both sides, to the mean of their
    neighbours, over and over: what sticks out goes."""
    neighbours = {}
    for triangle in triangles:
        for vertex in triangle:
            neighbours.setdefault(vertex, set()).update(v for v in triangle if v != vertex)
    centre = positions[point] * 1
    for side in (1, -1):
        distance = np.linalg.norm(positions - centre * [side, 1, 1], axis=1)
        near = np.where(distance < CHEST_RADIUS)[0]
        for _ in range(CHEST_PASSES):
            positions[near] = [positions[list(neighbours[v])].mean(0) for v in near]


def main(obj_path, skeleton_path, weights_path, out_path, *targets):
    vertices, groups = read_obj(obj_path)
    for target in targets:
        path, weight = target.rsplit("=", 1)
        apply_target(vertices, path, float(weight))
    with open(skeleton_path) as source:
        skeleton = json.load(source)
    with open(weights_path) as source:
        weights = json.load(source)["weights"]
    # The right side is x < 0: turning it counter-clockwise brings it towards the body.
    pose(vertices, skeleton, weights, "upperarm01.R", ARM_DOWN)
    pose(vertices, skeleton, weights, "upperarm01.L", -ARM_DOWN)
    pose(vertices, skeleton, weights, "upperleg01.R", LEG_IN)
    pose(vertices, skeleton, weights, "upperleg01.L", -LEG_IN)

    body = groups["body"]
    used = sorted({i for face in body for i in face})
    remap = {old: new for new, old in enumerate(used)}
    triangles = []
    for face in body:
        a, b, c, d = (remap[i] for i in face)
        triangles += [(a, b, c), (a, c, d)]

    floor = vertices[used][:, 1].min()
    to_metres = lambda p: (p - np.array([0, floor, 0])) / 10.0
    positions = to_metres(vertices[used])
    smooth_chest(positions, triangles, remap[CHEST_POINT])
    low, high = positions.min(0), positions.max(0)
    quantised = np.round((positions - low) / (high - low) * 65535).astype(np.uint16)
    indices = np.array(triangles, dtype=np.uint16)

    with open(out_path, "wb") as out:
        out.write(b"BODY")
        out.write(struct.pack("<III", 1, len(positions), indices.size))
        out.write(struct.pack("<6f", *low, *high))
        out.write(quantised.tobytes())
        out.write(indices.tobytes())

    print(f"{len(positions)} vertices, {len(triangles)} triangles, height {high[1]:.3f} m")
    for name in JOINTS:
        helper = sorted({i for face in groups[name] for i in face})
        x, y, z = to_metres(vertices[helper].mean(0))
        print(f"  {name}: [{x:.3f}, {y:.3f}, {z:.3f}]")


if __name__ == "__main__":
    main(*sys.argv[1:])
