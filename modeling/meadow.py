"""Faceted cliff terraces, garden plants and hand-painted wooden props."""
import math
import random
from geometry import Model, layers, polygon, profile, ring, FRONT


def terrace(name, rounded=False):
    model = Model(name)
    rng = random.Random(77 if rounded else 321)
    shape = []
    # Unit radius around a flat crown. Break up the outline in three distinct strata.
    n = 24 if rounded else 40
    for i in range(n):
        a = math.tau * i/n
        p = .85 if rounded else .51
        x = math.copysign(abs(math.cos(a))**p, math.cos(a))
        z = math.copysign(abs(math.sin(a))**p, math.sin(a))
        scale = rng.uniform(.957, 1.032)
        shape.append((x*scale, z*scale, rng.random(), rng.random()))

    def contour(r, y, rough=0, wiggle=0, offset=0):
        return [(x*(r+wiggle*(m-.5))+offset, y-rough*k, z*(r+wiggle*(.5-k))) for x, z, k, m in shape]

    layers(model, '73505c', [contour(.16, -2.47, .37, .08, .1), contour(.47, -2.05, .45, .28),
                             contour(.74, -1.66, .17, .23), contour(.754, -1.19, 0, .12)])
    layers(model, '98624c', [contour(.69, -1.61, .28, .17), contour(.86, -1.28, .23, .12),
                             contour(.89, -.83, .11, .11), contour(.83, -.69, .05, .08)])
    layers(model, 'bd7950', [contour(.85, -1.12, .24, .10), contour(.947, -.805, .15, .078),
                             contour(.94, -.342, .18, .05)])
    layers(model, 'e19d5c', [contour(.917, -.689, .184, .046), contour(.967, -.544, .139, .045),
                             contour(.968, -.28, .071, .037)])
    layers(model, '488a45', [contour(.938, -.416, .182), contour(.993, -.295, .142),
                             contour(.984, -.142, .061)])
    layers(model, '80c845', [contour(.976, -.327, .11), contour(1.003, -.24, .09),
                             contour(1.001, -.081, .049), contour(.956, -.05)])
    layers(model, 'a5dc4f', [contour(1, -.155, .04), contour(1.008, -.089, .033),
                             contour(.973, -.014, .018), contour(.923, 0)])
    return model


def leaf(model, color, x, y, z, angle, length=.22, width=.12, lift=.23):
    u, v = math.cos(angle), math.sin(angle)

    def pos(d, h, side=0):
        return x+u*d*length-v*width*side, y+h*lift, z+v*d*length+u*width*side
    polygon(model, color, [pos(0, 0), pos(.42, .65, -.5), pos(.43, .8), pos(.41, .65, .5),
                           pos(1, 1), pos(.45, .51)],
            [[0, 1, 2], [0, 2, 3], [2, 1, 4], [3, 2, 4], [1, 0, 5], [3, 5, 0], [4, 1, 5], [4, 5, 3]])


def tree():
    m = Model('tree')
    m.cyl('94532e', 0, .652, 0, .155, 1.3, .097, n=9)
    for a in range(4):
        u, v = math.cos(a*1.57), math.sin(a*1.57)
        m.rod('9c5431', (0, .21, 0), (u*.257, -.009, v*.257), .125, .045)
    for side in (-1, 1):
        m.rod('93512e', (0, .57+side*.088, 0), (.372*side, 1.064+side*.1, .03), .092, .062)
    for x, y, z, w, h, color in [
        (.03, 1.237, .08, 1.34, .92, '2f9e50'), (-.461, 1.314, -.03, .898, .918, '53b63f'),
        (.484, 1.438, -.056, .874, .964, '66c139'), (-.187, 1.76, -.107, 1.135, 1.137, '89d339'),
        (.331, 1.969, -.02, .902, .98, 'a2dc38'), (.043, 1.607, .356, .916, .807, '70c935'),
        (-.494, 1.349, .28, .598, .56, '60bc35'), (.497, 1.274, .267, .606, .61, '41ad45')]:
        m.ball(color, x, y, z, w, h, w*.94, power=.85, n=9)
    for x, y, z in [(-.41, 1.495, .527), (.25, 1.344, .66), (.652, 1.595, .31),
                     (0, 1.967, .548), (.849, 1.29, -.118), (-.7, 1.11, -.266)]:
        m.ball('ff7851', x, y, z, .187, .198, .185, n=9)
        leaf(m, '398533', x, y+.084, z, .12, .099, .065, .043)
    return m


def pine():
    m = Model('pine')
    m.cyl('975232', 0, .43, 0, .134, .89, .096, n=8)
    for y, r, h, color, under in [(.522, .79, 1.16, '208b59', '26754f'),
                                  (.981, .657, 1.03, '39a948', '228548'),
                                  (1.422, .55, .929, '68bf43', '419f3c'),
                                  (1.834, .376, .805, '9bd442', '72b63c')]:
        def contour(scale, dy, wave):
            shape = []
            for k in range(16):
                a = k*math.tau/16 + y
                w = 1 - (k%2)*.152
                shape.append((math.cos(a)*w*r*scale, y + dy + wave*(k%2), math.sin(a)*w*r*scale))
            return shape
        layers(m, under, [contour(.46, -.045, .07), contour(.978, 0, .106), contour(.935, .134, .09)])
        layers(m, color, [contour(.99, .033, .1), contour(1, .118, .088),
                          contour(.538, .56*h, .052), contour(.063, h, .004)])
    return m


def flora():
    yield terrace('island')
    yield terrace('islet', True)
    yield tree()
    yield pine()
    bush = Model('bush')
    for x, y, z, d, hue in [(-.17, .195, -.029, .535, '389d4f'), (.136, .239, -.044, .624, '70c83d'),
                            (.39, .151, .069, .369, '76ca34'), (-.038, .154, .164, .428, '55b944')]:
        bush.ball(hue, x, y, z, d, d*.9, d*.84, power=.807, n=8)
    for k in range(6):
        leaf(bush, 'b4eb46', .11, .481, -.062, k*math.tau/6, .173, .104, .095+k%3*.028)
    yield bush

    tuft = Model('tuft')
    for i, col in enumerate(['6ab527', '519c32', '8fcb22', 'bded46', '82c727', '48ad48']):
        leaf(tuft, col, 0, -.015, 0, i*2.4, .116+.044*(i%3), .113, .164+.067*(i%3))
    yield tuft

    for name, paint, center in [('daisy', 'fffcef', 'ffb819'), ('poppy', 'ff6750', 'ffe770'),
                                 ('violet', 'b696ff', 'fff9b4')]:
        f = Model(name)
        f.rod('538e36', (0, 0, 0), (0, .229, 0), .019, n=5)
        leaf(f, '53af2e', 0, .025, 0, .08, .141, .103, .095)
        leaf(f, '8ed337', 0, 0, 0, 3.45, .125, .109, .139)
        for k in range(5):
            a = math.tau*k/5
            f.ball(paint, .086*math.sin(a), .225+.061*math.cos(a), -.061*math.cos(a),
                   .13, .103, .118, n=7)
        f.ball(center, 0, .273, .045, .113, .106, .098, n=8)
        yield f

    m = Model('mushroom')
    m.cyl('ffe7be', 0, .119, 0, .077, .322, .053, n=9)
    m.ball('ffca85', 0, .2, 0, .385, .098, .385)
    m.ball('f45532', 0, .272, 0, .391, .233, .391, power=.85)
    for k in range(5):
        a = 1.2566*k
        m.ball('fff8d5', .146*math.sin(a), .34, .146*math.cos(a), .072, .049, .078, n=7)
    m.ball('fff8d5', -.025, .388, 0, .091, .032, .09, n=8)
    yield m

    vine = Model('vine')
    vine.rod('458b37', (0, 0, 0), (.013, -.84, .067), .021, n=5)
    for k in range(8):
        d = .3 - k*.021
        side = 1 if k%2 else -1
        vine.ball(['56a533', '64c234', '95d636'][k%3], side*d*.24, -.11*k, .07, d, d*.72,
                  d*.46, rot=(.12, 0, -.8*side), n=7)
    yield vine

    for name, hue in [('stone', 'a7acaa'), ('boulder', 'ab6750'), ('pebble', 'd2c093')]:
        m = Model(name)
        rng = random.Random(name)
        def circle(r, y, off):
            points = []
            for k in range(7):
                a = math.tau*k/7
                rad = rng.uniform(.83, 1.17) * r
                points.append((math.cos(a)*rad + off, y+rng.uniform(-.06, .06), .86*math.sin(a)*rad))
            return points
        layers(m, hue, [circle(.258, -.51, .01), circle(.535, -.13, -.025),
                        circle(.448, .264, -.043), circle(.285, .423, .037)])
        yield m

    fence = Model('fence')
    for x in (-.53, .53):
        fence.box('9d5428', x, .257, 0, .134, .588, .14, .02)
        fence.box('efab55', x, .537, 0, .153, .057, .156, .016)
        for y in (.168, .382):
            fence.disc('73432e', x, y, .118, .023, .027, n=8)
    for y in (.168, .382):
        fence.box('d98c42', 0, y, .064, 1.26, .131, .084, .017, rot=(0, 0, .029))
    yield fence
    m = Model('sign')
    m.box('955631', 0, .372, 0, .108, .792, .11, .018)
    profile(m, 'b1642e', [(-.376, .395), (.237, .395), (.446, .58), (.237, .76), (-.376, .76)],
            .066, .129, .023)
    profile(m, 'e69f49', [(-.347, .431), (.219, .431), (.384, .58), (.219, .728), (-.347, .728)],
            .144, .035, .013)
    profile(m, 'fff4c5', [(-.178, .531), (.058, .531), (.058, .46), (.236, .582), (.058, .7),
                           (.058, .632), (-.178, .632)], .173, .022, .007)
    for y in (.496, .661):
        m.disc('854023', -.277, y, .17, .021, .016, 7)
    yield m
