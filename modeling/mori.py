"""Mori, a little ceramic survey robot. Rigid parts have their pivots in local space."""
from geometry import Model, ring, star, FRONT

SHELL, BLUE, INK, RUBBER = 'fffbed', 'cedcec', '243959', '192848'
CITRUS, HONEY, SIGNAL = 'ff8328', 'ffb833', '58fff1'
TURQ, FOREST = '17c6b0', '0a8d97'


def parts():
    head = Model('head')
    head.ball(SHELL, 0, 0, 0, .91, .677, .74, power=.61, n=32)
    head.ball(BLUE, 0, -.015, .203, .846, .576, .402, power=.61, n=32)
    head.ball(INK, 0, -.01, .233, .825, .561, .395, power=.62, n=32)
    head.ball('101f3a', 0, -.015, .248, .79, .51, .39, power=.6, n=32)
    head.cyl(FOREST, 0, .337, -.025, .114, .062, .098, n=16)
    head.cyl(TURQ, 0, .36, -.025, .099, .052, .08, n=16)
    for side in (-1, 1):
        s = side
        head.rod(RUBBER, (.417*s, -.035, 0), (.489*s, -.035, 0), .168, n=18)
        head.rod(CITRUS, (.476*s, -.035, 0), (.545*s, -.035, 0), .158, .142, n=18)
        head.rod(HONEY, (.544*s, -.035, 0), (.56*s, -.035, 0), .126, .12, n=18)
        head.rod('ffecac', (.56*s, -.035, 0), (.572*s, -.035, 0), .065, .061, n=14)
        head.ball('ff9173', .272*s, -.079, .406, .077, .025, .026, n=10)
        head.box(BLUE, .212*s, -.04, -.365, .054, .12, .029, .014)
    head.disc(FOREST, 0, 0, -.365, .098, .04)
    head.disc(TURQ, 0, 0, -.39, .066, .015)
    head.cable(SIGNAL, [(-.056, -.054, .448), (-.034, -.08, .449),
                        (0, -.089, .45), (.034, -.08, .449), (.056, -.054, .448)], .012)
    yield head

    eyes = Model('eyes')
    for s in (-1, 1):
        eyes.ball(SIGNAL, s*.154, 0, 0, .084, .171, .034, power=.81, n=12)
        eyes.ball('fbffff', s*.154-.007, .045, .015, .047, .053, .018)
    yield eyes

    leaves = Model('sprout')
    leaves.cable('499737', [(0, 0, 0), (.008, .127, 0), (-.018, .192, 0)], .027)
    leaves.ball('89d735', -.127, .199, -.003, .372, .126, .204, rot=(.28, .06, -.47), n=14)
    leaves.ball('b5ec36', .124, .253, .007, .359, .143, .215, rot=(.38, -.11, .75), n=14)
    leaves.cable('76b833', [(-.22, .253, .087), (0, .139, .032), (.214, .32, .099)], .012)
    yield leaves

    body = Model('body')
    body.ball(BLUE, 0, .363, 0, .5, .297, .383, power=.72, n=16)
    body.ball(SHELL, 0, .518, 0, .596, .487, .469, power=.76, n=18)
    body.cyl(INK, 0, .774, 0, .148, .19)
    body.cyl(FOREST, 0, .703, 0, .29, .094, .26, n=18)
    ring(body, TURQ, 0, .732, 0, .264, .049)
    body.box(FOREST, -.22, .617, -.22, .134, .32, .076, .032, rot=(.32, .52, -.42))
    body.box(TURQ, -.267, .633, -.247, .14, .311, .067, .03, rot=(.5, .5, -.6))
    body.disc(INK, 0, .512, .227, .126, .05)
    body.disc(FOREST, 0, .512, .254, .091, .025)
    star(body, 'fff9a1', 0, .518, .273, .073, .019, .004)
    body.box(INK, 0, .516, -.247, .413, .417, .241, .073, steps=3)
    body.box(CITRUS, 0, .531, -.311, .393, .374, .173, .065, steps=3)
    for y in (.486, .559, .632):
        body.box(HONEY, 0, y, -.4, .228, .034, .017, .006)
    yield body

    arm = Model('arm')
    arm.ball(INK, 0, 0, 0, .164, .164, .157)
    arm.ball(SHELL, 0, -.128, 0, .192, .282, .21, power=.82, n=14)
    arm.cyl(CITRUS, 0, -.235, 0, .088, .06, .099)
    arm.ball(RUBBER, 0, -.301, .013, .161, .153, .183)
    yield arm

    foot = Model('boot')
    foot.cyl(INK, 0, .224, 0, .089, .24)
    foot.ball(CITRUS, 0, .131, .037, .228, .217, .314, power=.7, n=14)
    foot.ball(HONEY, 0, .119, .097, .224, .151, .232, power=.67, n=14)
    foot.box(RUBBER, 0, .044, .043, .232, .084, .321, .04, steps=2)
    yield foot


def nari():
    """Nari is a relay courier with a pair of articulated, rabbit-ear receivers."""
    pink, sakura, deep, white = 'ef5180', 'ff9ebe', '9e3a72', 'fff6ec'
    m = Model('nariHead')
    m.ball(white, 0, -.015, 0, .976, .709, .771, power=.79, n=26)
    m.ball('f7cede', 0, -.03, .195, .932, .626, .405, power=.79, n=32)
    m.ball('563865', 0, -.02, .23, .896, .594, .424, power=.79, n=32)
    m.ball('281e45', 0, -.026, .246, .867, .562, .434, power=.761, n=32)
    for s in [-1, 1]:
        m.rod(deep, (s*.402, -.057, -.018), (s*.494, -.057, -.018), .169, .164, n=18)
        m.rod(pink, (s*.473, -.057, -.018), (s*.535, -.057, -.018), .161, .141, n=18)
        m.rod(sakura, (s*.526, -.057, -.018), (s*.549, -.057, -.018), .126, .121, n=18)
        m.rod(white, (s*.548, -.057, -.018), (s*.567, -.057, -.018), .086, .079, n=18)
        m.ball('ff7a91', s*.268, -.101, .412, .113, .045, .03, rot=(0, s*.27, 0), n=12)
        m.cable('ffc0cc', [(0, -.042, .466), (.024*s, -.077, .466),
                           (.061*s, -.083, .464), (.089*s, -.051, .464)], .011)
    m.ball('ffb3c1', 0, -.033, .468, .058, .041, .028)
    m.disc(deep, 0, 0, -.367, .119, .05)
    m.disc(sakura, 0, 0, -.393, .094, .025)
    yield m
    ear = Model('ear')
    ear.ball(pink, 0, .028, 0, .178, .166, .186)
    ear.ball(white, 0, .251, 0, .209, .568, .168, power=.849, n=16)
    ear.ball(sakura, 0, .248, .058, .124, .439, .099, power=.888, n=14)
    ear.ball('ffb7c8', .014, .282, .091, .072, .317, .048)
    yield ear
    m = Model('nariEyes')
    for s in [-1, 1]:
        m.ball('ff96c7', s*.162, 0, 0, .092, .172, .046, power=.839, n=12)
        m.ball('fff6fa', s*.162-.011, .042, .023, .047, .049, .019)
        m.rod('ffadd9', (s*.169, .034, .004), (s*.226, .087, -.006), .014)
    yield m

    m = Model('nariBody')
    m.ball('d98ca1', 0, .398, -.013, .539, .348, .445, power=.833, n=16)
    m.ball('fff7e4', 0, .507, .028, .604, .489, .481, power=.812, n=16)
    m.cyl(INK, 0, .783, 0, .149, .191)
    m.cyl(pink, 0, .697, -.007, .298, .088, .267, n=20)
    ring(m, sakura, 0, .72, 0, .262, .061, n=20)
    for s in [-1, 1]:
        m.ball(pink, s*.098, .628, .259, .193, .183, .083, rot=(0, 0, .253*s), power=.782)
    m.ball('ffb531', 0, .634, .298, .141, .147, .119)
    m.box(deep, 0, .533, -.226, .427, .413, .191, .067, steps=2)
    m.box(pink, 0, .558, -.299, .381, .379, .164, .067, steps=2)
    m.box(sakura, 0, .633, -.33, .372, .157, .144, .036, steps=2)
    m.ball('ffb437', 0, .583, -.402, .087, .081, .037)
    m.ball(white, 0, .332, -.356, .205, .206, .209)
    yield m
    m = Model('nariArm')
    m.ball(deep, 0, 0, 0, .168, .177, .176)
    m.ball(white, 0, -.129, .014, .202, .283, .209, power=.862)
    m.cyl(pink, 0, -.234, 0, .094, .065, .098)
    m.ball(sakura, 0, -.306, .022, .171, .164, .206)
    yield m
    m = Model('nariBoot')
    m.cyl(INK, 0, .233, 0, .094, .231)
    m.ball(pink, 0, .129, .052, .241, .222, .332, power=.769, n=14)
    m.ball(sakura, 0, .115, .122, .229, .161, .23, power=.703, n=14)
    m.box(deep, 0, .043, .053, .239, .083, .33, .039, steps=2)
    yield m
    m = Model('blossom')
    from math import sin, cos, tau
    for i in range(5):
        a = i*tau/5
        m.ball('ff686b', .096*sin(a), .096*cos(a), .01, .126, .158, .069, rot=(0, 0, -a))
    m.ball('ffce27', 0, 0, .053, .119, .121, .08)
    yield m


def hats():
    m = Model('sailor')
    m.cyl('173e66', 0, .051, 0, .215, .111, .228, n=20)
    m.cyl('fff7dc', 0, .144, 0, .228, .1, .291, n=20)
    m.ball('fffbee', 0, .217, -.04, .62, .179, .592, power=.818, n=16)
    m.ball('244674', 0, .031, .212, .453, .05, .235, n=12)
    star(m, 'ffb423', 0, .125, .272, .096, .053, .007)
    yield m
    m = Model('forest')
    m.cyl('844531', 0, .017, 0, .256, .073, .257, n=16)
    m.ball('ec532a', 0, .13, -.019, .73, .287, .623, rot=(0, 0, .125), power=.805, n=18)
    m.rod('713d2a', (0, .205, 0), (.037, .408, 0), .04, .032)
    m.ball('9ddb2c', .143, .358, 0, .303, .112, .188, rot=(0, 0, .455))
    m.ball('ffd760', -.156, .191, .262, .067, .07, .066)
    yield m
    m = Model('crown')
    m.cyl('f39a22', 0, .081, 0, .246, .16, .292, n=16)
    ring(m,'ffce28',0,.03,0,.254,.032)
    import math
    for i in range(8):
        a = i*math.pi/4
        x, z = .248*math.sin(a), .248*math.cos(a)
        m.cyl('ffcd34', x, .224, z, .117, .245, .014, n=6)
        m.ball('ffe770', x, .351, z, .051, .05, .053)
    m.disc('f35161', 0, .127, .274, .069, .038, n=9)
    yield m
