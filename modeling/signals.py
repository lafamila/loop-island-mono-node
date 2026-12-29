"""Tile kit, goal mechanisms and airborne landmarks."""
import math
from geometry import Model, ring, star, layers, profile, FRONT, polygon


def navigation():
    m = Model('tile')
    # Chamfered ceramic tiles, 1.2 m to a cell.
    m.box('947456', 0, .052, 0, 1.147, .191, 1.147, .077, steps=2)
    m.box('deb476', 0, .132, 0, 1.144, .188, 1.144, .068, steps=2)
    m.box('fff0c5', 0, .213, 0, 1.121, .196, 1.121, .087, steps=3)
    for i, k in [(-.399, .391), (.394, -.373)]:
        m.cyl('ebd6a3', i, .311, k, .029, .002, n=7)
    yield m
    m = Model('arrow')
    # A pair of chevrons aligned with the bot's actual heading.
    for side in (-1, 1):
        m.box('fff9a1', .083*side, 0, 0, .222, .039, .092, .018, rot=(0, .566*side, 0))
    yield m
    for name, trim, top in [('goal', '159c95', '56e7b7'), ('switch', 'c44c29', 'ff8648')]:
        m = Model(name)
        m.box('3e5565', 0, .067, 0, 1.142, .19, 1.142, .072, steps=2)
        m.box(trim, 0, .161, 0, 1.145, .213, 1.145, .091, steps=3)
        m.box(top, 0, .244, 0, 1.086, .133, 1.086, .061, steps=2)
        m.cyl(trim, 0, .311, 0, .433, .018, n=28)
        ring(m, 'fffbe2', 0, .322, 0, .385, .026)
        for i in range(4):
            a = i * math.pi/2 + .7854
            m.cyl('f9ffdd', .576*math.sin(a), .31, .576*math.cos(a), .051, .015, n=8)
        if name == 'goal':
            m.cyl(top, 0, .323, 0, .299, .008, n=24)
            for i in range(4):
                a = i*math.pi/2
                m.box('fffbe2', .12*math.sin(a), .334, .12*math.cos(a), .204, .018, .051,
                      rot=(0, a, 0))
        else:
            m.box('fffbe2', 0, .333, 0, .409, .015, .094, .005)
            m.box('fffbe2', 0, .334, 0, .094, .016, .409, .005)
        yield m

    m = Model('bridge')
    for z in (-.419, .419):
        m.box('824b38', 0, .089, z, 1.214, .216, .129, .029)
    for i in range(4):
        x = (i-1.5)*.29
        m.box('ec9b49' if i%2 else 'ffc056', x, .24, 0, .269, .141, 1.05, .031)
        for z in (-.404, .404):
            m.cyl('884a2f', x, .313, z, .036, .017, n=8)
    yield m

    m = Model('star')
    star(m, 'eb8116', 0, 0, 0, .408, .141, .032, .58)
    star(m, 'ffb614', 0, .012, .041, .394, .153, .032, .59)
    star(m, 'ffda36', 0, .011, .077, .348, .129, .024, .599)
    star(m, 'ffeb67', 0, .018, .118, .295, .061, .018, .59)
    m.ball('fff9a1', -.127, .099, .156, .088, .042, .02, rot=(0, 0, .28), n=8)
    m.ball('fff9a1', -.055, .138, .158, .039, .039, .021, n=8)
    yield m

    m = Model('spark')
    profile(m, 'fff9a1', [(0, .5), (.094, .103), (.418, 0), (.094, -.103), (0, -.5),
                           (-.094, -.103), (-.418, 0), (-.094, .103)], 0, .04)
    yield m
    m = Model('beam')
    ring(m, '58fff1', 0, 0, 0, .396, .018, n=36)
    yield m

    m = Model('gem')
    layers(m, '58fff1', [[(r*math.cos(i*math.pi/3), y, r*math.sin(i*math.pi/3)) for i in range(6)]
                         for y, r in [(-.48, .01), (-.04, .25), (.299, .198), (.477, .01)]])
    yield m


def lighthouse():
    m = Model('lighthouse')
    ink, red, milk, gold = '273c58', 'f95337', 'fffbde', 'ffaf29'
    for color, bottom, top, radius, tip in [
        ('576779', 0, .128, .52, .51), (ink, .126, .188, .496, .476),
        (milk, .18, .718, .458, .397), (red, .713, 1.054, .398, .358),
        (milk, 1.05, 1.38, .36, .321), (red, 1.375, 1.549, .322, .302),
        (ink, 1.536, 1.678, .377, .497), ('455167', 1.676, 1.751, .499, .499),
        (gold, 1.75, 1.778, .5, .5), (ink, 1.77, 1.859, .314, .303),
        ('ffdd78', 1.853, 2.249, .265, .265), (ink, 2.239, 2.314, .365, .365),
        ('d93926', 2.309, 2.388, .404, .415), (red, 2.385, 2.659, .416, .076),
        (gold, 2.65, 2.702, .088, .078)]:
        m.cyl(color, 0, (bottom+top)*.5, 0, radius, top-bottom, tip, n=16)
    m.ball(gold, 0, 2.707, 0, .154, .153, .154)
    m.box(ink, 0, .39, .415, .26, .426, .13, .045, steps=2)
    m.disc(ink, 0, .589, .416, .131, .107)
    m.box('267f99', 0, .366, .468, .197, .374, .047, .017)
    m.disc('267f99', 0, .55, .469, .099, .047)
    m.disc(gold, .061, .353, .497, .027, .034)
    for x in (-.41, .41):
        m.box(ink, x, .47, 0, .104, .215, .152, .049)
        m.box('ffda36', x*1.035, .47, 0, .102, .157, .107, .039)
    for k in range(8):
        a = k*math.pi/4
        x, z = math.sin(a), math.cos(a)
        m.cyl(ink, x*.265, 2.059, z*.265, .023, .424, n=6)
        m.cyl(ink, x*.462, 1.888, z*.462, .018, .239, n=6)
    ring(m, ink, 0, 2.008, 0, .466, .022, n=24)
    for k in range(4):
        a = k*math.pi/2
        x, z = math.sin(a), math.cos(a)
        m.rod(ink, (x*.306, 1.216, z*.306), (x*.366, 1.216, z*.366), .094, n=12)
        m.rod('66cef8', (x*.352, 1.216, z*.352), (x*.378, 1.216, z*.378), .057, n=10)
    return m


def landmarks():
    yield lighthouse()
    m = Model('flag')
    m.cyl('654630', 0, .64, 0, .034, 1.259, n=8)
    m.ball('ffce31', 0, 1.298, 0, .127, .129, .127)
    profile(m, 'fa5540', [(0, .771), (.625, .993), (0, 1.23)], 0, .052, .012)
    star(m, 'fff5b3', .158, 1, .036, .115, .025, .007)
    yield m
    m = Model('beacon')
    m.cyl('fff9a1', 0, 0, 0, .286, .389, n=16)
    yield m

    m = Model('balloon')
    for j in range(12):
        a = math.tau*j/12
        m.ball(['ff7046', 'fff0c9'][j%2], .523*math.sin(a), 0, .523*math.cos(a),
               .428, 1.579, .587, (0, a, 0), n=10)
    m.ball('ff684c', 0, 0, 0, 1.51, 1.831, 1.51, n=16)
    m.cyl('f7be5d', 0, -.852, 0, .205, .39, .594)
    m.cyl('914132', 0, -1.049, 0, .212, .08)
    m.cyl('f9bc5b', 0, .875, 0, .233, .078)
    m.box('ae6642', 0, -1.545, 0, .39, .299, .39, .059)
    m.box('f5b448', 0, -1.411, 0, .415, .058, .415, .023)
    for k in range(4):
        x, z = math.sin(k*math.pi/2+.786), math.cos(k*math.pi/2+.786)
        m.rod('744c3e', (x*.223, -1.426, z*.223), (x*.332, -.881, z*.332), .015, n=5)
    yield m
    m = Model('gull')
    for s in (-1, 1):
        profile(m, 'fffdf0', [(0, -.024), (s*.25, .113), (s*.46, .093), (s*.344, .17),
                               (s*.228, .187), (s*.101, .144), (0, .053)], 0, .059)
    yield m
    m = Model('confetti')
    m.box('ffffff', 0, 0, 0, 1, .54, .111)
    yield m
