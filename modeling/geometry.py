"""Build a Blender mesh from parts in game coordinates and export indexed triangles."""
import json
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

TO_BLENDER = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
TO_GAME = TO_BLENDER.transposed()
FRONT = (math.pi * .5, 0, 0)
ZERO = (0, 0, 0)


def rgb(color):
    return [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]


def surface(color):
    if color not in bpy.data.materials:
        mat = bpy.data.materials.new(color)
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055)**2.4 for v in rgb(color)]
        mat.diffuse_color = (*linear, 1)
        mat.use_nodes = True
        shader = mat.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = (*linear, 1)
        shader.inputs['Roughness'].default_value = .48
    return bpy.data.materials[color]


class Model:
    def __init__(self, name):
        self.name = name
        self.points = []
        self.faces = []
        self.materials = []
        self.slots = []
        self.smooth = []

    def add(self, bm, color, pos, rotation, smooth=False):
        if color not in self.slots:
            self.slots.append(color)
        bm.normal_update()
        bm.verts.index_update()
        offset = len(self.points)
        rot = Euler(rotation, 'XYZ').to_matrix()
        self.points.extend(tuple(TO_BLENDER @ (Vector(pos) + rot @ v.co)) for v in bm.verts)
        for f in bm.faces:
            self.faces.append(tuple(offset + v.index for v in f.verts))
            self.materials.append(self.slots.index(color))
            self.smooth.append(smooth is True or (smooth == 'sides' and abs(f.normal.y) < .999))
        bm.free()

    def box(self, color, x, y, z, w, h, d, bevel=0, rot=ZERO, steps=1):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=Vector((w, h, d)), verts=list(bm.verts))
        if bevel:
            bm.normal_update()
            bmesh.ops.bevel(bm, geom=list(bm.edges), affect='EDGES', segments=steps, profile=.5,
                            offset=min(bevel, min(w, h, d) * .48), clamp_overlap=True)
        self.add(bm, color, (x, y, z), rot)

    def cyl(self, color, x, y, z, r, h, top=None, n=12, rot=ZERO):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=n,
                              radius1=r, radius2=r if top is None else top, depth=h,
                              matrix=Matrix.Rotation(-math.pi * .5, 4, 'X'))
        self.add(bm, color, (x, y, z), rot, 'sides')

    def disc(self, color, x, y, z, r, h, n=16):
        self.cyl(color, x, y, z, r, h, n=n, rot=FRONT)

    def rod(self, color, a, b, r, end=None, n=8):
        v = Vector(b) - Vector(a)
        rot = Vector((0, 1, 0)).rotation_difference(v.normalized()).to_euler()
        self.cyl(color, *((Vector(a) + Vector(b)) / 2), r, v.length, top=end, n=n, rot=rot)

    def ball(self, color, x, y, z, w, h, d, rot=ZERO, power=1, n=10):
        """Ellipsoid given full dimensions. Lower powers create padded, boxy forms."""
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=max(6, n // 2), radius=1,
                                  matrix=Matrix.Rotation(-math.pi * .5, 4, 'X'))
        for v in bm.verts:
            v.co = Vector([math.copysign(abs(c) ** power, c) * size / 2
                           for c, size in zip(v.co, (w, h, d))])
        self.add(bm, color, (x, y, z), rot, True)

    def cable(self, color, points, radius, sides=6):
        """Sweep a continuous tube. Parallel transport keeps the cross-section untwisted."""
        bm = bmesh.new()
        path = list(map(Vector, points))
        previous = None
        for i, center in enumerate(path):
            tangent = (path[min(i+1, len(path)-1)] - path[max(i-1, 0)]).normalized()
            if previous is None:
                u = tangent.orthogonal().normalized()
            else:
                u = old_tangent.rotation_difference(tangent) @ u
            v = tangent.cross(u)
            ring = [bm.verts.new(center + radius*(math.cos(a)*u + math.sin(a)*v))
                    for a in (j * math.tau / sides for j in range(sides))]
            if previous is not None:
                for j in range(sides):
                    bm.faces.new([previous[j-1], previous[j], ring[j], ring[j-1]])
            else:
                bm.faces.new(ring[::-1])
            previous = ring
            old_tangent = tangent
        bm.faces.new(previous)
        self.add(bm, color, ZERO, ZERO, smooth=True)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        for color in self.slots:
            mesh.materials.append(surface(color))
        mesh.polygons.foreach_set('material_index', self.materials)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        mesh.update()
        if mesh.validate():
            raise RuntimeError(f'Invalid geometry: {self.name}')
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.asset_mark()
        return obj


def rounded(values, precision):
    return tuple(int(v) if v.is_integer() else v for v in (round(c, precision) for c in values))


def polygon(model, color, points, faces, smooth=False, bevel=0):
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    for face in faces:
        bm.faces.new([verts[i] for i in face])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), affect="EDGES", profile=.5, segments=2,
                        offset=bevel, clamp_overlap=True)
    model.add(bm, color, ZERO, ZERO, smooth)


def ring(model, color, x, y, z, radius, tube, n=24, rot=ZERO):
    bm = bmesh.new()
    loops = []
    for i in range(n):
        a = math.tau * i/n
        loop = []
        for k in range(6):
            b = math.tau * k/6
            d = radius + tube * math.cos(b)
            loop.append(bm.verts.new((d*math.cos(a), tube*math.sin(b), d*math.sin(a))))
        loops.append(loop)
    for i in range(n):
        for k in range(6):
            bm.faces.new((loops[i-1][k-1], loops[i-1][k], loops[i][k], loops[i][k-1]))
    model.add(bm, color, (x, y, z), rot, True)


def profile(model, color, outline, z, depth, bevel=0):
    points = [(x, y, h) for h in (z-depth/2, z+depth/2) for x, y in outline]
    n = len(outline)
    faces = [list(range(n)), list(range(n, 2*n))]
    faces += [(i, (i+1)%n, (i+1)%n + n, i+n) for i in range(n)]
    polygon(model, color, points, faces, bevel=bevel)


def star(model, color, x, y, z, r, depth=.1, bevel=.01, inner=.55):
    outline = []
    for i in range(10):
        radius = r if i % 2 == 0 else inner*r
        outline.append((x + radius*math.sin(i*math.pi/5), y + radius*math.cos(i*math.pi/5)))
    profile(model, color, outline, z, depth, bevel)


def layers(model, color, rows, smooth=False):
    """Skin horizontal contours with a closed, manifold cap at each end."""
    n = len(rows[0])
    last = (len(rows) - 1) * n
    faces = [list(range(n)), list(range(last, last+n))]
    for j in range(0, last, n):
        for i in range(n):
            a, b = i+j, (i+1)%n+j
            faces.append((a, b, b+n, a+n))
    polygon(model, color, [v for row in rows for v in row], faces, smooth)


def export(models, directory):
    """One GPU-ready mesh atlas, with a few short hemispherical rays for contact shading."""
    import struct
    from mathutils.bvhtree import BVHTree
    vertices, indices = bytearray(), bytearray()
    manifest = {}
    for obj in models:
        mesh = obj.data
        mesh.calc_loop_triangles()
        colors = [bytes.fromhex(m.name) for m in mesh.materials]
        cache = {}
        tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])
        start = len(indices)//4
        for triangle in mesh.loop_triangles:
            color = colors[triangle.material_index]
            for i, loop in zip(triangle.vertices, triangle.loops):
                n = mesh.corner_normals[loop].vector
                normal = rounded(TO_GAME @ n, 4)
                key = (i, normal, color)
                if key not in cache:
                    cache[key] = len(vertices)//20
                    p = mesh.vertices[i].co
                    shade = 0
                    if obj.name not in ('island', 'islet', 'boulder', 'star', 'cloud', 'spark'):
                        u = n.orthogonal().normalized()
                        v = n.cross(u)
                        for k in range(9):
                            a = math.tau*k*.618
                            h = .23 + .76*(k+.5)/9
                            ray = h*n + math.sqrt(1-h*h)*(math.cos(a)*u + math.sin(a)*v)
                            _, _, hit, distance = tree.ray_cast(p + n*.004, ray, .32)
                            if hit is not None:
                                shade += 1 - distance / .32
                    ao = round((1 - .38 * shade/9) * 127)
                    glow = {'58fff1': 230, 'fff9a1': 200, 'fffbe2': 48, 'ffda36': 70,
                            'fff5b3': 155, 'ccfff5': 186, 'ffe770': 135}.get(color.hex(), 0)
                    vertices.extend(struct.pack('<3f4b4B', *(TO_GAME @ p),
                                                *(round(c*127) for c in normal), ao, *color, glow))
                indices.extend(struct.pack('<I', cache[key]))
        manifest[obj.name] = [start, len(indices)//4 - start]
    header = json.dumps({'version':1, 'vertexBytes':len(vertices), 'parts':manifest},
                        separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    data = struct.pack('<I', len(header)) + header + vertices + indices
    (directory/'island.bin').write_bytes(data)
    print('Mesh atlas:', len(manifest), 'parts,', len(vertices)//20, 'vertices,',
          len(indices)//12, 'triangles,', len(data), 'bytes')
