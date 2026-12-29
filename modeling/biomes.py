"""Small, distinct landmarks for the reef, autumn woods and night sky."""
from math import cos, sin, pi, tau

from geometry import Model, layers, polygon, profile, star
from meadow import leaf

INK, MILK = '272642', 'fff8df'
BRASS, GOLD, LIGHT = 'ce7637', 'ffba43', 'fff9a1'


def round_row(x, y, z, radius, count=8, depth=1):
    return [(x + cos(i*tau/count)*radius, y, z + sin(i*tau/count)*radius*depth)
            for i in range(count)]


def palm():
    m = Model('palm')
    # The stacked knots lean into the wind, then straighten underneath the crown.
    def base(k):
        return -.093 + .29*sin(k*.213), k*.211, -.064*sin(k*.35)

    for k in range(9):
        r = .138 - k*.006
        m.rod('b36631' if k % 2 else 'c67d39', base(k), base(k+1), r+.012, r-.011)
        if k:
            x, y, z = base(k)
            m.cyl('e9a95e', x, y, z, r+.021, .049, r+.006, n=8)
    for k in range(6):
        leaf(m, ('56b22f', 'b8db38')[k % 2], -.08, -.01, 0, k*1.057, .32, .144, .19)
    x, y, z = base(9)
    for k in range(9):
        a = k*tau/9 + .22
        length = 1.08 - .246*(k % 2) + .072*sin(13*k)
        rise = .34 + .24*(k % 2)
        droop = .73 - .268*(k % 2)
        # A folded central keel and alternating slits give each frond its silhouette.
        rows = []
        for t in (0, .23, .42, .45, .5, .64, .67, .71, .86, 1):
            d = length*t
            h = y + rise*sin(pi*.81*t) - droop*t*t
            width = .261*max(.029, sin(pi*t))**.67
            cx, cz = x+cos(a)*d, z+sin(a)*d
            w0 = width*(.32 if t in (.45, .67) else 1)
            w1 = width*(.25 if t in (.42, .64) else 1)
            rows.append([(cx, h+.27*width, cz),
                         (cx-sin(a)*w0, h-.136*w0, cz+cos(a)*w0),
                         (cx, h-.14*width, cz),
                         (cx+sin(a)*w1, h-.19*w1, cz-cos(a)*w1)])
        layers(m, ('18985d', '92d838', '57c431', '40ba49')[k % 4], rows)
    for a in (.04, 1.44, 2.68, 3.78, 5):
        m.ball('e08422' if a < 2 else 'fca326', x+.157*cos(a), y-.143+.049*sin(a*3),
               z+.157*sin(a), .241, .299, .252, rot=(.12, 0, .24), n=8)
    return m


def coral():
    m = Model('coral')
    m.ball('909db4', -.092, .061, -.018, .607, .173, .423, n=8)
    m.ball('c5bcae', .194, .041, .052, .41, .164, .222, n=8)
    for i in range(8):
        leaf(m, ('27b898', '1b9799', 'a8dc3d')[i % 3], -.056, .054, .01,
             i*2.38, .219+i*.022, .117, .137+.081*(i % 3))
    # A branching fan with rounded ends and pale tips.
    for hue, x, scale, z in [('ff6754', -.123, 1, .021), ('ffb51b', .186, .68, -.063)]:
        for arm in [
            [(0, .04), (-.012, .284), (.027, .452), (-.024, .587)],
            [(0, .242), (-.131, .318), (-.162, .423), (-.146, .515)],
            [(.016, .399), (.135, .449), (.159, .57)],
            [(-.137, .347), (-.222, .384), (-.256, .456)],
            [(-.009, .222), (.134, .269), (.186, .348)],
        ]:
            pts = [(x+u*scale, .042+v*scale, z+u*.148) for u, v in arm]
            m.cable(hue, pts, .047*scale, sides=6)
            m.ball('ff9e7c' if scale == 1 else 'ffdf55', *pts[-1], *([scale*.097]*3), n=6)
    for x, y, z in ((.082, .203, .159), (.19, .25, .117), (.26, .161, .093)):
        m.cyl('9363cb', x, y/2, z, .046, y, .062, n=8)
        m.cyl('e09ef7', x, y, z, .067, .03, n=8)
        m.cyl('572d8c', x, y+.016, z, .041, .005, n=8)
    return m


def shell():
    m = Model('shell')
    # A ribbed scallop facing up and towards the player.
    for k in range(-4, 5):
        a = k*.249
        d = .359 - .003*k*k
        tip = (-.075+sin(a)*d, .052+cos(a)*d*.858, .046-cos(a)*d*.512)
        color = 'ff9565' if k % 2 else 'ffc288'
        m.rod(color, (-.075+.009*k, .031, .069), tip, .028, .068, n=6)
        m.ball('ffdfb4' if k % 2 else 'fff4d7', *tip, .135, .119, .139, n=6)
    m.ball('ffc698', -.074, .059, .056, .25, .113, .13, n=8)
    m.ball('fffde3', -.158, .102, .136, .124, .125, .126, n=9)
    # Rounded sea star on the sand beside the shell.
    for k in range(5):
        a = k*tau/5 + .177
        pt = (.187+.166*sin(a), .043, .103+.166*cos(a))
        m.rod('f5634f', (.187, .06, .103), pt, .078, .022, n=7)
        m.ball('ffbf76', .187+.094*sin(a), .093, .103+.094*cos(a), .034, .031, .034, n=5)
    m.ball('ff9977', .187, .079, .103, .108, .092, .108, n=7)
    return m


def crab():
    m = Model('crab')
    red, orange = 'ef4938', 'ff6d3b'
    m.ball(orange, 0, .161, 0, .468, .259, .32, power=.813, n=12)
    m.ball('ffd490', 0, .117, .048, .395, .16, .259, power=.814, n=9)
    for s in (-1, 1):
        for i in range(3):
            z = -.155+.112*i
            m.cable(red, [(.12*s, .115, z*.46), ((.287+i*.017)*s, .112, z),
                          ((.327+i*.027)*s, .016, z*1.37)], .029)
        m.rod(orange, (.087*s, .221, .062), (.088*s, .326, .075), .048, .035)
        m.ball(MILK, .091*s, .334, .078, .152, .156, .154, n=9)
        m.ball(INK, .087*s, .353, .128, .092, .109, .079, n=8)
        m.ball('ffffff', .085*s-.012, .381, .16, .031, .028, .023, n=6)
        m.ball('ff997e', .122*s, .188, .138, .074, .037, .027, n=7)
        y = .299-.045*s
        m.rod(red, (.171*s, .119, .045), (.348*s, y-.054, .11), .042, .054)
        m.ball(red, .366*s, y, .109, .217, .184, .171, n=8)
        m.ball(orange, .301*s, y+.059, .109, .096, .154, .153, rot=(0, 0, .54*s), n=8)
        m.ball('ff7b43', .429*s, y+.067, .103, .126, .184, .153, rot=(0, 0, -.44*s), n=8)
    m.cable(INK, [(-.043, .197, .161), (0, .18, .166), (.043, .197, .161)], .01, sides=5)
    return m


def maple():
    m = Model('maple')
    bark = '834137'
    layers(m, bark, [round_row(x, y, 0, r, 9) for x, y, r in
                     [(0, -.064, .262), (.014, .252, .185), (-.095, .739, .162),
                      (.065, 1.17, .127), (.106, 1.823, .08)]])
    for k in range(5):
        a = k*tau/5
        m.rod('9c5131', (0, .305, 0), (.351*cos(a), -.014, .351*sin(a)), .129, .056)
    for k in (-1, 1):
        m.cable(bark, [(-.069, .719, 0), (k*.31, .966+k*.12, .062),
                       (k*.582, 1.091+k*.144, .028), (k*.702, 1.496+k*.137, -.083)], .085, 7)
    # Wide low layers leave a window under the canopy for the little rope swing.
    for x, y, z, w, h, shade in [
        (-.69, 1.263, -.024, .803, .666, 'bf3c39'), (-.41, 1.668, -.19, 1.185, .793, 'f27027'),
        (.284, 1.446, -.038, 1.343, .815, 'cf3831'), (.806, 1.641, 0, .754, .671, 'ee5725'),
        (-.309, 1.407, .355, .766, .553, 'ff6c32'), (.394, 1.734, .324, .994, .602, 'ff8c2d'),
        (-.129, 1.898, .05, 1.3, .708, 'ff9325'), (.378, 2.032, -.104, .995, .676, 'ff671d'),
        (-.059, 2.24, -.092, .844, .577, 'ffb628'), (-.651, 1.805, .111, .754, .466, 'ffb029')]:
        m.ball(shade, x, y, z, w, h, w*.815, rot=(0, y, .087*x), power=.831, n=9)
    for x in (.371, .567):
        m.rod('f4c477', (x, .457, .185), (x, 1.326, .107), .016, n=5)
    m.box('b15f32', .469, .45, .185, .312, .064, .21, .021)
    blade = [(-.012, -.081), (-.146, -.028), (-.083, .004), (-.105, .085), (-.046, .067),
             (0, .159), (.045, .072), (.109, .086), (.087, .006), (.146, -.03),
             (.013, -.081), (0, -.128)]
    for x, y, z, color in ((-.629, 1.704, .398, 'ffe156'), (.37, 1.806, .734, 'ffe174'),
                           (.036, 2.131, .523, 'e14329'), (.765, 1.491, .359, 'fcba23')):
        profile(m, color, [(x+dx, y+dy) for dx, dy in blade], z-.054, .147)
    return m


def pumpkin():
    m = Model('pumpkin')
    for k in range(9):
        a = k*tau/9
        m.ball(('f98517', 'ff9f16', 'ffae24')[k % 3], .134*sin(a), .18, .134*cos(a),
               .165, .356, .238, rot=(0, a, 0), power=.822, n=9)
    m.cable('7e7333', [(0, .238, 0), (0, .395, 0), (-.06, .462, .016)], .04, 7)
    m.cable('6ba331', [(.041, .403, 0), (.137, .446, .012), (.219, .427, .019),
                       (.233, .364, .025), (.187, .347, .022), (.159, .378, .039)], .013, 5)
    leaf(m, '6ca923', -.023, .371, 0, -.35, -.239, .166, .034)
    return m


def acorn():
    m = Model('acorn')
    layers(m, 'b86927', [round_row(0, y, 0, r, 12) for y, r in
                         [(0, .038), (.049, .119), (.159, .182), (.303, .187), (.358, .158)]],
           smooth=True)
    m.cyl('71381f', 0, .312, 0, .222, .084, .226, n=12)
    m.ball('965329', 0, .362, 0, .446, .223, .446, n=10)
    for k in range(12):
        a = k*tau/12
        m.ball('b97536', .183*sin(a), .358, .183*cos(a), .094, .103, .076, rot=(0, a, .5), n=6)
    m.rod('6d3c24', (0, .443, 0), (.058, .566, .016), .042, .031)
    leaf(m, '96b333', .019, .49, 0, .379, -.198, .114, .074)
    m.ball('ffbd73', -.087, .203, .16, .049, .077, .025, rot=(0, -.434, -.421), n=7)
    return m


def fox():
    m = Model('fox')
    fur, cheek, dark = 'f57825', 'fff0ce', '7b3528'
    # Bushy, white-tipped brush. It rises to the left of the little scout.
    layers(m, 'e85223', [round_row(x, y, z, r, depth=.847) for x, y, z, r in
                        [(-.119, .038, -.051, .078), (-.315, .094, -.075, .143),
                         (-.408, .239, -.097, .145), (-.443, .343, -.087, .119)]], smooth=True)
    layers(m, cheek, [round_row(x, y, -.086, r) for x, y, r in
                     [(-.441, .336, .123), (-.47, .424, .079), (-.453, .545, .012)]], smooth=True)
    m.ball('ed6324', 0, .223, -.007, .426, .443, .394, n=10)
    m.ball(cheek, 0, .216, .062, .272, .311, .293, n=9)
    for s in (-1, 1):
        m.ball(fur, s*.151, .127, -.027, .224, .241, .275, n=8)
        m.ball(dark, s*.107, .107, .146, .104, .216, .114, n=8)
        m.ball(cheek, s*.113, .047, .174, .139, .101, .181, n=8)
    m.cyl('007d85', 0, .368, 0, .239, .105, .237, n=12)
    m.box('18c3bb', .19, .269, .151, .09, .229, .064, .019, rot=(0, .136, .412))
    m.ball('19d8bd', .167, .349, .171, .133, .111, .123, n=8)
    m.disc(GOLD, 0, .36, .236, .049, .038, n=8)
    m.ball(fur, 0, .617, 0, .699, .502, .519, rot=(-.207, 0, 0), power=.813, n=14)
    for s in (-1, 1):
        # Black-tipped silhouette with warm inner fur.
        layers(m, 'e95b18', [round_row(x*s, y, z, r, 6, .7) for x, y, z, r in
                            [(.21, .69, -.063, .168), (.226, .829, -.082, .125),
                             (.269, .959, -.099, .067)]])
        layers(m, dark, [round_row(x*s, y, -.099, r, 6, .7) for x, y, r in
                        [(.268, .957, .07), (.285, 1.026, .034), (.289, 1.041, .015)]])
        points = [(s*.133, .765, .059), (s*.31, .766, .046), (s*.271, .958, -.045),
                  (s*.234, .8, -.132)]
        polygon(m, 'ffb59b', points, [(0, 1, 2), (0, 1, 3), (0, 2, 3), (1, 2, 3)])
        m.ball(cheek, s*.117, .551, .192, .336, .164, .182, rot=(-.269, 0, s*.212), n=10)
        m.ball(INK, s*.133, .677, .234, .065, .088, .057, n=8)
        m.ball('ffffff', s*.133-.009, .695, .259, .023, .025, .02, n=6)
        m.ball('ffad8a', s*.215, .599, .248, .072, .037, .032, n=7)
    m.ball(INK, 0, .612, .28, .079, .056, .047, power=.79, n=8)
    m.cable(dark, [(-.043, .579, .283), (-.022, .563, .285), (0, .576, .284),
                   (.022, .563, .285), (.043, .579, .283)], .008, sides=5)
    return m


def moon_tree():
    m = Model('moonTree')
    wood = '53458f'
    layers(m, wood, [round_row(x, y, 0, r) for x, y, r in
                     [(.067, -.022, .249), (-.041, .319, .171), (-.159, .668, .135),
                      (-.122, 1.047, .121), (.182, 1.388, .093), (.172, 1.801, .075)]])
    for k in range(5):
        a = k*tau/5
        m.rod('7762ba', (-.036, .297, .019), (.391*cos(a), -.01, .391*sin(a)), .124, .038)
    for side in (-1, 1):
        pts = [(-.118, .812+side*.129, .02), (.312*side, .913+side*.129, .07),
               (.611*side, .992+side*.129, .028), (.744*side, 1.309+side*.129, -.017),
               (.719*side, 1.487+side*.129, -.041)]
        m.cable(wood, pts, .078, sides=8)
        x, y, z = pts[2]
        m.rod(BRASS, (x, y, z), (x, y-.296, z), .016, n=5)
        m.cyl(GOLD, x, y-.287, z, .094, .073, .057, n=7)
        m.ball('ccfff5', x, y-.407, z, .185, .258, .186, power=.799, n=8)
        m.cyl(GOLD, x, y-.526, z, .054, .038, n=7)
    # A trail of violet beads inset into the trunk.
    for k in range(7):
        t = k/6
        m.ball('b59afe', -.012-.087*sin(pi*t), .361+.584*t, .141, .069, .067, .037, n=5)
    for x, y, z, d, color in [
        (-.573, 1.299, -.06, .872, '5b51b4'), (-.697, 1.506, .017, .753, '927af3'),
        (-.327, 1.631, -.11, .879, '7862d9'), (.025, 1.484, .074, .763, '5348bd'),
        (.531, 1.595, -.025, .937, '6656c3'), (.766, 1.792, .021, .687, 'a78aff'),
        (.046, 1.839, .005, .889, '9a82fa'), (.329, 1.983, -.076, .731, 'c4a8ff')]:
        m.ball(color, x, y, z, d, d*.754, d*.921, power=.761, n=9)
    for x, y, z, r in [(-.61, 1.558, .347, .107), (.058, 1.857, .433, .096),
                        (.615, 1.537, .409, .083), (-.224, 1.351, .371, .064)]:
        star(m, 'fff5b3', x, y, z-.021, r, .079, 0)
    m.rod(GOLD, (.322, 2.018, -.06), (.321, 2.281, -.056), .025, n=6)
    star(m, GOLD, .321, 2.335, -.049, .249, .098, .014)
    star(m, LIGHT, .321, 2.339, .004, .185, .038, 0)
    return m


def crystals():
    m = Model('crystals')
    layers(m, '625598', [round_row(-.01, h, 0, r, 9, .769) for h, r in
                         [(-.02, .307), (.068, .392), (.149, .296)]])
    for x, z, height, radius, lean, shade, glint in [
        (-.029, -.081, .79, .149, -.074, '699dff', '58fff1'),
        (.132, .016, .497, .126, .152, '9867f7', 'e4b4ff'),
        (-.168, -.002, .45, .102, -.159, '9de9fc', 'ccfff5'),
        (-.025, .153, .352, .086, .032, 'fd94d8', 'ffdaed')]:
        def rim(t, scale):
            return round_row(x+t*lean, .051+height*t, z-.025*t, radius*scale, 6)
        layers(m, shade, [rim(0, .664), rim(.237, 1), rim(.714, .874)])
        layers(m, glint, [rim(.706, .876), rim(1, .032)])
    for i in range(7):
        leaf(m, ('60c1ce', '679bd1', '9d75f9')[i % 3], 0, .082, 0, i*.91,
             .398+.022*(i % 3), .112, .067+.072*(i % 2))
    star(m, 'fff5b3', -.185, .222, .243, .101, .043, 0)
    return m


def observatory():
    m = Model('observatory')
    trim, deep = '55416f', '28305c'
    # Lantern windows in a stepped enameled drum with brass belt courses.
    for shade, y0, y1, r0, r1 in [
        (deep, 0, .129, .668, .665), (BRASS, .129, .182, .681, .678),
        (GOLD, .181, .216, .662, .631), ('9b82d8', .21, .917, .594, .553),
        (trim, .917, 1.031, .567, .669), (BRASS, 1.03, 1.121, .677, .677),
        ('ffcf67', 1.121, 1.153, .671, .661), (deep, 1.152, 1.223, .629, .607),
    ]:
        m.cyl(shade, 0, (y0+y1)/2, 0, r0, y1-y0, r1, n=18)
    for k in range(1, 8):
        x, z = sin(k*pi/4), cos(k*pi/4)
        for d, radius, shade in [(.58, .127, trim), (.596, .105, 'ffc465'), (.607, .078, LIGHT)]:
            m.rod(shade, (x*(d-.081), .609, z*(d-.081)), (x*d, .609, z*d), radius, n=10)
        m.rod('dd955a', (x*.642, .206, z*.642), (x*.602, .349, z*.602), .039, n=6)
    for color, w, z in [(deep, .381, .573), ('ffb54a', .325, .599), ('515189', .263, .621)]:
        m.box(color, 0, .429, z, w, .435, .083, .031)
        m.disc(color, 0, .642, z, w/2, .086, n=12)
    star(m, LIGHT, 0, .653, .678, .087, .043, 0)
    m.disc(GOLD, .067, .42, .669, .025, .024, n=7)
    m.box('dba566', 0, .133, .657, .464, .159, .176, .039)
    # Each raised rib follows a meridian over a closed, faceted dome.
    def curve(a, t):
        return (.613*sin(a)*cos(t), 1.213+.568*sin(t), .613*cos(a)*cos(t))
    layers(m, '7369d6', [[curve(k*tau/20, t) for k in range(20)]
                          for t in (0, .258, .516, .774, 1.032, 1.29, 1.509)], smooth=True)
    for k in range(8):
        a = k*tau/8
        m.cable('f7a43c', [curve(a, j*.252) for j in range(7)], .024, 5)
    m.cyl(BRASS, 0, 1.803, 0, .136, .113, .091, n=10)
    m.cyl(GOLD, 0, 1.887, 0, .031, .139, n=6)
    star(m, 'ffe770', 0, 2.011, 0, .176, .103, .012)
    star(m, LIGHT, 0, 2.019, .06, .117, .038, 0)
    # A broad skyward telescope and a projecting silver-blue objective lens.
    def axis(d):
        return .702*d, 1.274+.468*d, .536*d
    for color, begin, end, r0, r1 in [
        (deep, .462, .674, .234, .229), (BRASS, .648, .709, .237, .236),
        ('cfa35c', .705, .948, .168, .178), (deep, .936, .997, .199, .198),
        (GOLD, .992, 1.193, .191, .224), (BRASS, 1.186, 1.235, .236, .237),
        (deep, 1.229, 1.265, .201, .201), ('70c7ff', 1.258, 1.293, .167, .162),
    ]:
        m.rod(color, axis(begin), axis(end), r0, r1, n=12)
    x, y, z = axis(1.298)
    m.ball('ccfff5', x-.058, y+.051, z+.048, .088, .059, .073, n=7)
    return m


def parts():
    for build in (palm, coral, shell, crab, maple, pumpkin, acorn, fox, moon_tree, crystals, observatory):
        yield build()
