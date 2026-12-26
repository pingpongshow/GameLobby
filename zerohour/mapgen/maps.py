#!/usr/bin/env python3
"""The Game Night maps. Run: python3 maps.py [name ...]   (needs numpy). Output: ../maps/<Name>/"""
import os, sys
from terrain import Map

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'maps')
LOW, HIGH = 40, 104


def twin_ridges():
    m = Map('Twin Ridges', 'desert', (2800, 2800), 'rot2', [(620, 620)], seed=11)
    m.mesa((560, 560), 560, HIGH)
    m.ridge([(420, 1560), (900, 1640), (1180, 1500)], 130)
    m.ridge([(1500, 120), (1540, 520)], 110)
    m.ramp((830, 830), (1130, 1130), 230, HIGH, LOW)      # front
    m.ramp((960, 480), (1330, 470), 190, HIGH, LOW)       # side door
    m.track((620, 620), (1130, 1130), (1400, 1400), width=70)
    m.track((960, 480), (1330, 470), (1700, 800), (2200, 1000))
    m.base((620, 620), (330, 760), [(300, 330), (380, 270)])
    m.put('SupplyDock', (1880, 420), 0.8, 95)
    m.put('TechOilDerrick', (300, 1330)); m.put('TechOilDerrick', (1330, 1000))
    m.put('TechRepairPad', (1400, 1400))
    m.put('TechArtilleryPlatform', (1010, 1870))
    return m


def four_corners():
    m = Map('Four Corners', 'grass', (3600, 3600), 'rot4', [(640, 640)], seed=23)
    m.mesa((560, 560), (560, 560), 78, edge=26)
    m.ramp((880, 880), (1200, 1200), 260, 78, LOW)        # towards the middle
    m.ramp((900, 420), (1310, 420), 200, 78, LOW)         # towards the next corner
    m.ridge([(1480, 860), (1800, 960), (2060, 860)], 120)
    m.lake((1800, 260), 170)
    m.track((640, 640), (1200, 1200), (1800, 1800), width=70)
    m.track((900, 420), (1310, 420), (1800, 640), (2300, 420), (2700, 420))
    m.base((640, 640), (330, 700), [(620, 290), (700, 250)])
    m.put('SupplyDock', (1330, 1700), 0.0, 95)
    for p in ((1620, 1620), (1800, 1540)): m.put('TechOilDerrick', p)
    m.put('TechArtilleryPlatform', (1800, 1180))
    m.put('TechRepairPad', (1800, 1800))
    return m


def last_stand():
    """Players 1-4 (bottom) hold a plateau with three ways up; players 5-8 (top) are meant for the computer."""
    m = Map('Last Stand', 'desert', (5000, 4300), 'mirror', [(700, 640), (1880, 640), (720, 3640), (1900, 3640)], seed=37)
    m.mesa((2500, 520), (2700, 900), 116, edge=44)
    m.ramp((2500, 1250), (2500, 1720), 300, 116, LOW)
    m.ramp((900, 1260), (900, 1730), 230, 116, LOW)
    m.ridge([(1420, 1960), (1900, 2060)], 140)
    m.ridge([(300, 2500), (900, 2560)], 130)
    m.ridge([(1380, 2900), (1420, 3350)], 120)
    m.ridge([(2500, 3050), (2500, 3700)], 130)
    m.track((700, 640), (900, 1260), (900, 1730), (1250, 2350), (1250, 2700), (720, 3640), width=65)
    m.track((1880, 640), (2500, 1250), (2500, 1720), (2500, 2600), (1900, 3640), width=65)
    m.base((700, 640), (400, 820), [(400, 400), (480, 340)])
    m.base((1880, 640), (2130, 900), [(1880, 280), (1970, 260)])
    m.base((720, 3640), (400, 3480))
    m.base((1900, 3640), (2180, 3460))
    m.put('SupplyDock', (1280, 1000), 0.0, 95)            # shared, on the plateau
    m.put('SupplyDock', (420, 2150), 0.0, 95)
    m.put('TechArtilleryPlatform', (2160, 1290)); m.put('TechArtilleryPlatform', (1200, 1290))
    m.put('TechOilDerrick', (1900, 2350)); m.put('TechOilDerrick', (450, 2850))
    m.put('TechHospital', (2500, 640))
    m.put('TechRepairPad', (2500, 2250))
    return m


def frozen_pass():
    """A mountain wall splits the map; one wide pass in the middle, one narrow pass at each end."""
    m = Map('Frozen Pass', 'snow', (3000, 2600), 'rot2', [(620, 1300)], seed=41)
    m.ridge([(1420, 380), (1360, 720), (1500, 1010)], 190)
    m.mesa((560, 420), (230, 190), 84, edge=26)
    m.ramp((700, 520), (900, 760), 170, 84, LOW)
    m.track((620, 1300), (1100, 1300), (1500, 1300), width=70)
    m.track((620, 1300), (1000, 1900), (1350, 2350), (1500, 2430))
    m.lake((1010, 2170), 110)
    m.base((620, 1300), (330, 1180), [(330, 1480), (410, 1530)])
    m.put('SupplyDock', (520, 400), 0.7, 95)              # up on the ledge
    m.put('TechOilDerrick', (1180, 1000)); m.put('TechOilDerrick', (560, 2200))
    m.put('TechArtilleryPlatform', (1290, 1420))
    m.put('TechHospital', (1500, 1300))
    return m


def oil_rush():
    """Two against two: allies share a side, and eight derricks sit in the dry valley between them."""
    m = Map('Oil Rush', 'desert', (4000, 3200), 'quad', [(640, 700)], seed=53)
    m.mesa((300, 1600), (760, 1600), 92, edge=34)
    m.ramp((960, 1600), (1370, 1600), 280, 92, LOW)
    m.ramp((960, 560), (1350, 560), 200, 92, LOW)
    m.ridge([(1560, 960), (1640, 1240)], 130)
    m.track((640, 700), (900, 1500), (1370, 1600), (2000, 1600), width=70)
    m.track((640, 700), (960, 560), (1350, 560), (2000, 640))
    m.base((640, 700), (340, 560), [(330, 860), (300, 960)])
    m.put('SupplyDock', (420, 1600), 0.0, 95)
    m.put('SupplyDock', (2000, 300), 0.0, 95)
    m.put('TechOilDerrick', (1830, 1380)); m.put('TechOilDerrick', (1760, 760))
    m.put('TechOilRefinery', (2000, 1600))
    m.put('TechRepairPad', (2000, 1000))
    return m


def lakeside():
    """Four bases round a big lake, joined by a ring road; the island side of each base is open to artillery."""
    m = Map('Lakeside', 'grass', (3800, 3800), 'rot4', [(1900, 620)], seed=67)
    m.lake((1900, 1900), 560)
    m.ridge([(980, 260), (1060, 700)], 130)
    m.ridge([(980, 1240), (1240, 980)], 120)
    m.mesa((520, 520), 260, 90, edge=26)
    m.ramp((660, 660), (880, 880), 180, 90, LOW)
    m.track((1900, 620), (1300, 1200), (760, 1350), (620, 1900), width=70)
    m.base((1900, 620), (2210, 420), [(1600, 330), (1680, 280)])
    m.put('SupplyDock', (500, 500), 0.8, 95)              # hilltop between neighbours
    m.put('TechOilDerrick', (1560, 1090)); m.put('TechOilDerrick', (2320, 1050))
    m.put('TechReinforcementPad', (820, 1180))
    return m


def crossroads():
    """Six players, three a side, with a long central road and hills to fight over."""
    m = Map('Crossroads', 'grass', (4800, 3600), 'rot2', [(700, 640), (2400, 600), (4100, 640)], seed=71)
    for x in (700, 2400, 4100): m.mesa((x, 480), (520, 560), 80, edge=26)
    for x in (700, 2400, 4100): m.ramp((x, 860), (x, 1260), 260, 80, LOW)
    m.ridge([(1560, 1180), (1580, 1480)], 130)
    m.ridge([(3230, 1180), (3210, 1480)], 130)
    m.mesa((1550, 1800), 200, 84, edge=26)
    m.ramp((1550, 1800), (1130, 1800), 170, 84, LOW)
    m.lake((420, 1800), 160)
    for x in (700, 2400, 4100): m.track((x, 640), (x, 1260), (x, 1800), width=65)
    m.track((800, 1800), (2400, 1800), width=80)
    m.base((700, 640), (420, 820), [(380, 380)])
    m.base((2400, 600), (2700, 780), [(2100, 330)])
    m.base((4100, 640), (4380, 820), [(4420, 380)])
    m.put('SupplyDock', (1550, 760), 0.0, 95); m.put('SupplyDock', (3250, 760), 0.0, 95)
    m.put('TechArtilleryPlatform', (1550, 1800))
    m.put('TechOilDerrick', (2000, 1560)); m.put('TechOilDerrick', (2800, 1560)); m.put('TechOilDerrick', (1000, 1500))
    m.put('TechHospital', (2400, 1800))
    return m


def white_ring():
    """Eight bases in a ring round a mountain; good for free-for-all or 4 against 4."""
    m = Map('White Ring', 'snow', (5000, 5000), 'rot4', [(1560, 680), (3440, 680)], seed=83)
    m.ridge([(2360, 2080), (2500, 2040), (2640, 2080)], 170)
    m.ridge([(2500, 300), (2500, 900)], 130)
    m.ridge([(1300, 1700), (1700, 1300)], 130)
    m.mesa((560, 560), 260, 90, edge=26)
    m.ramp((690, 690), (910, 910), 180, 90, LOW)
    m.track((1560, 680), (2100, 1450), (2500, 1550), (2900, 1450), (3440, 680), width=70)
    m.track((1560, 680), (1100, 1100), (680, 1560))
    m.base((1560, 680), (1280, 460), [(1850, 340)])
    m.base((3440, 680), (3720, 460), [(3150, 340)])
    m.put('SupplyDock', (540, 540), 0.8, 95)
    m.put('SupplyDock', (2500, 1180), 0.0, 95)
    m.put('TechOilDerrick', (2200, 1750)); m.put('TechOilDerrick', (2800, 1750))
    m.put('TechArtilleryPlatform', (1850, 1850))
    m.put('TechRepairPad', (2500, 2500))
    return m


ALL = [twin_ridges, four_corners, last_stand, frozen_pass, oil_rush, lakeside, crossroads, white_ring]
if __name__ == '__main__':
    for f in ALL:
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]: f().finish(OUT)
