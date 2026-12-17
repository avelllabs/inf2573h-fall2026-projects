from engine import *
ITEMS = {}  # key -> (label, keywords, category, fn)
def item(key, label, keywords, category):
    def deco(fn): ITEMS[key] = (label, keywords, category, fn); return fn
    return deco
def leafy(s, x, y, w=6, h=3, deg=-20):
    s.part(rot(ell(x, y, w/2, h/2), x, y, deg), 'green')
def stem(s, x0, y0, x1, y1): s.fill(line(x0, y0, x1, y1, 1.6), "#6B4A23")

# ---------------- produce ----------------
@item('orange', 'Orange', ['orange', 'clementine', 'mandarin', 'tangerine'], 'produce')
def _(s):
    s.part(circ(16, 18, 10), 'orange'); s.dots([(13, 13), (14, 12), (12, 14)], HL)
    s.dots([(16, 9), (16, 10)], "#6B4A23"); leafy(s, 20, 8, 7, 3.5, -25)
@item('lemon', 'Lemon', ['lemon'], 'produce')
def _(s):
    s.part(ell(16, 17, 12, 8.5) | ell(4.5, 17, 2.5, 1.6) | ell(27.5, 17, 2.5, 1.6), 'yellow'); s.dots([(11, 12), (12, 12), (10, 13)], "#FFFFFF")
@item('lime', 'Lime', ['lime'], 'produce')
def _(s):
    s.part(ell(16, 18, 11, 9), 'lime'); s.dots([(12, 13), (11, 14)], "#FFFFFF"); leafy(s, 20, 8, 7, 3.5, -25)
@item('pear', 'Pear', ['pear'], 'produce')
def _(s):
    s.part(circ(16, 21, 8.5) | circ(16, 13, 5) | poly((11, 14), (21, 14), (24, 20), (8, 20)), 'lime')
    stem(s, 16, 8, 17, 4); leafy(s, 20, 5, 6, 3, -30); s.dots([(12, 13), (12, 14)], "#FFFFFF")
@item('peach', 'Peach', ['peach', 'nectarine', 'apricot'], 'produce')
def _(s):
    s.part(circ(16, 18, 10), 'peach'); s.fill(line(16, 10, 13, 22, 1.2), "#D9756B")
    s.dots([(11, 13), (12, 12)], HL); leafy(s, 19, 8, 7, 3.5, -20)
@item('cherry', 'Cherries', ['cherry', 'cherries'], 'produce')
def _(s):
    s.fill(line(11, 20, 18, 5, 1.4) | line(22, 21, 18, 5, 1.4), "#4B9B4E")
    s.part(circ(10, 22, 5.5), 'apple'); s.part(circ(22, 23, 5.5), 'apple')
    s.dots([(8, 20), (20, 21)], HL); leafy(s, 21, 6, 6, 3, -15)
@item('strawberry', 'Strawberry', ['strawberr*'], 'produce')
def _(s):
    s.part(poly((5, 11), (27, 11), (25, 19), (16, 29), (7, 19)) | circ(9.5, 13, 4.6) | circ(22.5, 13, 4.6), 'red')
    s.part(poly((8, 9), (12, 6), (16, 9), (20, 6), (24, 9), (16, 12)), 'green')
    s.dots([(10, 15), (15, 15), (20, 15), (12, 19), (18, 19), (15, 23), (11, 23) if False else (16, 23)], HL)
@item('watermelon', 'Watermelon', ['watermelon', 'melon', 'cantaloupe'], 'produce')
def _(s):
    rind = poly((3, 12), (29, 12), (16, 29))
    s.part(rind, 'green'); s.part(poly((6, 12), (26, 12), (16, 25)), 'red', outline=False)
    s.dots([(12, 15), (16, 17), (20, 15), (14, 20), (18, 20)], INK)
@item('pineapple', 'Pineapple', ['pineapple'], 'produce')
def _(s):
    s.part(poly((16, 2), (19, 8), (24, 5), (21, 11), (11, 11), (8, 5), (13, 8)), 'green')
    body = ell(16, 20, 8, 10); s.part(body, 'gold')
    for (x, y) in mask(body):
        if (x + y) % 4 == 0 and (x - y) % 4 == 0: s.px[(x, y)] = "#B4781E"
@item('mango', 'Mango', ['mango'], 'produce')
def _(s):
    s.part(rot(ell(16, 18, 11, 8.5), 16, 18, -30), 'orange'); s.fill(rot(ell(12, 21, 4, 3), 12, 21, -30) & ell(16, 18, 11, 8.5), "#E8732E")
    leafy(s, 23, 7, 7, 3, -40); s.dots([(11, 13), (12, 12)], HL)
@item('kiwi', 'Kiwi', ['kiwi'], 'produce')
def _(s):
    s.part(ell(13, 18, 9, 8), 'brown'); s.part(circ(20, 16, 8), 'lime')
    s.fill(circ(20, 16, 2), "#F9F2D8"); s.dots([(16, 14), (17, 18), (23, 13), (24, 18), (20, 21), (20, 11)], INK)
@item('raspberry', 'Raspberries', ['raspberr*', 'blackberr*'], 'produce')
def _(s):
    m = circ(16, 17, 9)
    s.part(m, 'rose')
    for (x, y) in mask(m):
        if x % 3 == 0 and y % 3 == 0: s.px[(x, y)] = "#8B2F4A"
    s.part(poly((11, 8), (16, 10), (21, 8), (16, 6)), 'green'); s.dots([(12, 12)], HL)
@item('broccoli', 'Broccoli', ['broccoli', 'broccolini'], 'produce')
def _(s):
    s.part(poly((13, 17), (19, 17), (21, 29), (11, 29)), 'lime')
    s.part(circ(10, 13, 6) | circ(16, 9, 6.5) | circ(22, 13, 6) | circ(16, 15, 6), 'green')
    s.dots([(9, 11), (15, 6), (21, 10)], "#A6E07E")
@item('cauliflower', 'Cauliflower', ['cauliflower'], 'produce')
def _(s):
    s.part(poly((5, 18), (10, 27), (22, 27), (27, 18), (16, 22)), 'green')
    s.part(circ(10, 14, 6) | circ(16, 10, 6.5) | circ(22, 14, 6) | circ(16, 17, 6), 'cream')
    s.dots([(12, 12), (17, 9), (20, 14), (14, 17)], "#DDD4B9")
@item('lettuce', 'Lettuce', ['lettuce', 'romaine', 'salad', 'greens', 'arugula', 'kale'], 'produce')
def _(s):
    s.part(circ(16, 18, 11), 'leaf'); s.part(circ(16, 18, 7), 'lime')
    s.fill(line(16, 11, 16, 26, 1.2) | line(16, 20, 11, 15, 1) | line(16, 20, 21, 15, 1), "#69B85A")
@item('cucumber', 'Cucumber', ['cucumber', 'zucchini', 'courgette'], 'produce')
def _(s):
    s.part(rot(rect(4, 13, 28, 21, 4), 16, 17, -35), 'green')
    s.dots([(10, 20), (14, 16), (18, 13), (22, 10), (13, 22), (17, 19), (21, 15)], "#A6E07E")

@item('bell_pepper', 'Bell pepper', ['bell pepper', 'red pepper', 'green pepper', 'yellow pepper', 'pepper', 'capsicum'], 'produce')
def _(s):
    s.part(rect(7, 12, 25, 24, 5) | circ(10.5, 24, 4) | circ(16, 25, 4) | circ(21.5, 24, 4), 'red')
    s.fill(line(13, 14, 13, 26, 1) | line(19, 14, 19, 26, 1), "#8B2530"); s.part(rect(14, 7, 18, 13, 1), 'green'); s.dots([(9, 15), (10, 14)], HL)
@item('chili', 'Chili pepper', ['chili', 'chilli', 'jalapeno', 'jalapeño', 'hot pepper', 'serrano'], 'produce')
def _(s):
    s.part(poly((8, 9), (14, 8), (20, 12), (25, 20), (27, 27), (21, 24), (14, 18)), 'red')
    s.part(rect(5, 6, 10, 11, 2), 'green'); s.fill(line(4, 5, 7, 8, 1.4), "#4B9B4E"); s.dots([(13, 11), (16, 13)], HL)
@item('onion', 'Onion', ['onion', 'shallot'], 'produce')
def _(s):
    s.part(circ(16, 19, 9.5) | poly((13, 12), (19, 12), (16, 5)), 'tan')
    s.fill(line(16, 11, 13, 26, 1) | line(16, 11, 19, 26, 1), "#C98A4A"); s.fill(line(15, 26, 15, 29, 1) | line(17, 26, 18, 29, 1), "#A75C2B")
@item('red_onion', 'Red onion', ['red onion', 'purple onion'], 'produce')
def _(s):
    s.part(circ(16, 19, 9.5) | poly((13, 12), (19, 12), (16, 5)), 'purple')
    s.fill(line(16, 11, 13, 26, 1) | line(16, 11, 19, 26, 1), "#4E2C66"); s.dots([(11, 15), (12, 14)], "#E0C8EE")
@item('garlic', 'Garlic', ['garlic'], 'produce')
def _(s):
    s.part(circ(11, 20, 6) | circ(21, 20, 6) | circ(16, 19, 7) | poly((13, 14), (19, 14), (16, 6)), 'cream')
    s.fill(line(16, 13, 16, 26, 1) | line(12, 15, 11, 25, 1) | line(20, 15, 21, 25, 1), "#DDD4B9")
@item('potato', 'Potato', ['potato', 'potatoes', 'yukon', 'russet'], 'produce')
def _(s):
    s.part(rot(ell(16, 18, 12, 8), 16, 18, -12), 'tan'); s.dots([(11, 15), (18, 13), (21, 19), (14, 21)], "#A75C2B"); s.dots([(10, 13), (11, 13)], HL)
@item('sweet_potato', 'Sweet potato', ['sweet potato', 'yam'], 'produce')
def _(s):
    s.part(rot(ell(16, 18, 13, 6.5), 16, 18, -25), 'salmon'); s.dots([(10, 20), (16, 16), (21, 14)], "#C9603F")
@item('corn', 'Corn', ['corn'], 'produce')
def _(s):
    cob = ell(16, 15, 5.5, 11); s.part(cob, 'yellow')
    for (x, y) in mask(cob):
        if y % 2 == 0 and x % 2 == 0: s.px[(x, y)] = "#E6A72C"
    s.part(poly((10, 15), (13, 28), (18, 29), (12, 20)), 'leaf'); s.part(poly((22, 15), (19, 28), (14, 29), (20, 20)), 'leaf')
@item('mushroom', 'Mushroom', ['mushroom', 'cremini', 'portobello', 'shiitake'], 'produce')
def _(s):
    s.part(rect(12, 16, 20, 27, 2), 'cream'); s.part(ell(16, 15, 12, 7) - rect(0, 17, 32, 32), 'tan')
    s.dots([(10, 11), (14, 9), (20, 10)], "#F4CF87")
@item('eggplant', 'Eggplant', ['eggplant', 'aubergine'], 'produce')
def _(s):
    s.part(rot(ell(17, 19, 7.5, 11), 17, 19, -35), 'purple'); s.part(poly((7, 6), (14, 6), (13, 11), (9, 12)), 'green')
    s.fill(line(5, 4, 9, 7, 1.4), "#4B9B4E"); s.dots([(15, 13), (14, 14)], "#E0C8EE")
@item('celery', 'Celery', ['celery'], 'produce')
def _(s):
    for x in (11, 16, 21):
        s.part(rect(x - 2, 12, x + 2, 29, 1), 'lime')
    s.part(circ(10, 9, 4) | circ(16, 7, 4.5) | circ(22, 9, 4), 'leaf')
@item('green_beans', 'Green beans', ['green bean', 'string bean', 'snap pea', 'snow pea'], 'produce')
def _(s):
    for i, dx in enumerate((-6, 0, 6)):
        s.part(rot(rect(14 + dx, 5, 18 + dx, 27, 2), 16 + dx, 16, -15 + i * 12), 'green')
@item('peas', 'Peas', ['peas', 'green pea'], 'produce')
def _(s):
    s.part(rot(ell(16, 17, 13, 6), 16, 17, -20), 'green')
    for cx in (10, 15, 20): s.part(circ(cx, 17 - (cx - 15) * 0.36, 2.6), 'lime')
@item('pumpkin', 'Pumpkin', ['pumpkin', 'squash', 'butternut', 'acorn squash'], 'produce')
def _(s):
    s.part(ell(10, 19, 6, 9) | ell(22, 19, 6, 9) | ell(16, 19, 6, 9.5), 'orange')
    s.fill(line(13, 12, 13, 27, 1) | line(19, 12, 19, 27, 1), "#B4581E"); s.part(rect(15, 6, 18, 11, 1), 'brown')
@item('ginger', 'Ginger', ['ginger'], 'produce')
def _(s):
    s.part(rot(ell(15, 19, 10, 5), 15, 19, -10) | rot(ell(21, 13, 3, 5), 21, 13, 25) | rot(ell(10, 13, 3, 4.5), 10, 13, -25), 'tan')
@item('herbs', 'Fresh herbs', ['herb', 'cilantro', 'coriander', 'parsley', 'basil', 'mint', 'dill', 'rosemary', 'thyme'], 'produce')
def _(s):
    s.fill(line(16, 28, 12, 13, 1.3) | line(16, 28, 16, 10, 1.3) | line(16, 28, 21, 13, 1.3), "#3A7E3E")
    for (x, y) in ((11, 11), (16, 7), (22, 10), (13, 17), (20, 17)): s.part(circ(x, y, 3.3), 'leaf')
    s.part(rect(13, 23, 19, 26, 1), 'red')
@item('asparagus', 'Asparagus', ['asparagus'], 'produce')
def _(s):
    for i, x in enumerate((11, 16, 21)):
        s.part(rect(x - 1.8, 9 + i % 2, x + 1.8, 28, 1.5) | poly((x - 2, 10 + i % 2), (x, 5 + i % 2), (x + 2, 10 + i % 2)), 'green')
    s.part(rect(8, 20, 24, 23), 'purple')
@item('radish', 'Radish', ['radish'], 'produce')
def _(s):
    s.part(circ(16, 20, 8) | poly((14, 26), (18, 26), (16, 31)), 'rose'); s.dots([(12, 16), (13, 15)], "#FFFFFF")
    leafy(s, 12, 8, 7, 3.5, 60); leafy(s, 20, 8, 7, 3.5, -60)
@item('beet', 'Beet', ['beet', 'beetroot'], 'produce')
def _(s):
    s.part(circ(16, 20, 8.5) | poly((14, 27), (18, 27), (16, 31)), 'purple'); leafy(s, 12, 8, 7, 3.5, 60); leafy(s, 20, 8, 7, 3.5, -60)
@item('cabbage', 'Cabbage', ['cabbage', 'bok choy', 'brussels'], 'produce')
def _(s):
    s.part(circ(16, 17, 11), 'lime'); s.fill(line(16, 7, 16, 27, 1) | line(16, 18, 9, 11, 1) | line(16, 18, 23, 11, 1) | line(16, 23, 10, 18, 1) | line(16, 23, 22, 18, 1), "#4B9B4E")
@item('plum', 'Plum', ['plum', 'prune'], 'produce')
def _(s):
    s.part(circ(16, 18, 9.5), 'purple'); s.fill(line(16, 10, 15, 25, 1), "#4E2C66"); s.dots([(11, 13), (12, 12)], "#E0C8EE"); stem(s, 16, 9, 17, 5)
@item('grapefruit', 'Grapefruit', ['grapefruit'], 'produce')
def _(s):
    s.part(circ(16, 17, 11), 'orange'); s.part(circ(16, 17, 8.5), 'red', outline=False)
    for a in range(0, 360, 60):
        import math as _m
        s.fill(line(16, 17, 16 + 8 * _m.cos(_m.radians(a)), 17 + 8 * _m.sin(_m.radians(a)), 1), "#FFD1A0")
@item('coconut', 'Coconut', ['coconut'], 'produce')
def _(s):
    s.part(circ(16, 18, 10), 'brown'); s.part(circ(16, 18, 6.5), 'cream', outline=True); s.dots([(11, 12), (12, 11)], "#A75C2B")
@item('pomegranate', 'Pomegranate', ['pomegranate'], 'produce')
def _(s):
    s.part(circ(16, 19, 10) | poly((13, 10), (16, 5), (19, 10)), 'apple'); s.dots([(11, 14), (12, 13)], HL)
@item('blueberries', 'Blueberries', ['blueberr*'], 'produce')
def _(s):
    for (x, y) in ((11, 13), (20, 12), (15, 19), (23, 20), (9, 21)): s.part(circ(x, y, 4.6), 'navy')
    for (x, y) in ((11, 13), (20, 12), (15, 19), (23, 20), (9, 21)): s.dots([(x, y)], "#2B2B3A")

# ---------------- dairy & eggs ----------------
@item('cream_cheese', 'Cream cheese', ['cream cheese', 'philadelphia'], 'dairy')
def _(s):
    s.part(rect(5, 13, 27, 25, 1), 'white'); s.part(rect(5, 9, 27, 14, 1), 'blue'); s.fill(rect(9, 17, 23, 21), "#6EB1C9")
@item('sour_cream', 'Sour cream', ['sour cream', 'creme fraiche', 'crème fraîche'], 'dairy')
def _(s):
    s.part(poly((7, 12), (25, 12), (23, 27), (9, 27)), 'white'); s.part(rect(6, 9, 26, 13, 1), 'mint'); s.fill(rect(11, 17, 21, 21), "#69C7A3")
@item('ice_cream', 'Ice cream', ['ice cream', 'gelato', 'sorbet', 'frozen yogurt'], 'dairy')
def _(s):
    s.part(poly((9, 12), (23, 12), (21, 28), (11, 28)), 'pink' if False else 'peach')
    s.part(ell(16, 10, 8, 4), 'rose'); s.fill(rect(11, 17, 21, 21), "#FFF4C7")
@item('cheese_string', 'String cheese', ['string cheese', 'cheese string', 'mozzarella stick'], 'cheese')
def _(s):
    s.part(rot(rect(13, 4, 19, 28, 2.5), 16, 16, 30), 'cream'); s.part(rot(rect(13, 20, 19, 28, 2), 16, 16, 30), 'red')
@item('mozzarella', 'Mozzarella', ['mozzarella', 'bocconcini', 'burrata', 'feta', 'ricotta', 'paneer'], 'cheese')
def _(s):
    s.part(circ(16, 18, 10), 'white'); s.dots([(11, 13), (12, 12), (12, 13)], "#FFFFFF"); s.fill(circ(19, 21, 2), "#DDE3E8")
@item('cheese_wedge', 'Cheese wedge', ['cheddar', 'brie', 'gouda', 'parmesan', 'swiss', 'havarti', 'mozzarella block', 'cheese block'], 'cheese')
def _(s):
    s.part(poly((4, 14), (26, 8), (28, 14), (28, 25), (4, 25)), 'yellow'); s.fill(poly((4, 14), (26, 8), (28, 14)), "#FFF4C7")
    for (x, y, r) in ((10, 19, 1.8), (19, 21, 2.2), (24, 17, 1.4)): s.fill(circ(x, y, r), "#E6A72C")
@item('whipping_cream', 'Whipping cream', ['whipping cream', 'heavy cream', 'whipped cream', 'coffee cream', 'creamer'], 'dairy')
def _(s):
    s.part(poly((9, 10), (23, 10), (23, 28), (9, 28)), 'white'); s.part(poly((9, 10), (16, 4), (23, 10)), 'cream'); s.fill(rect(9, 15, 23, 21), "#F7D154")
@item('egg_carton', 'Eggs', ['egg carton', 'dozen eggs', 'carton of eggs'], 'egg')
def _(s):
    s.part(rect(3, 17, 29, 27, 2), 'tan')
    for x in (8, 16, 24): s.part(ell(x, 15, 3.6, 4.6), 'cream')
@item('fried_egg', 'Fried egg', ['fried egg', 'sunny side'], 'egg')
def _(s):
    s.part(circ(12, 16, 8) | circ(20, 18, 7.5) | circ(16, 22, 6), 'white'); s.part(circ(16, 17, 4.5), 'gold'); s.dots([(14, 15)], "#FFFFFF")

# ---------------- meat, fish & protein ----------------
@item('steak', 'Steak', ['steak', 'ribeye', 'sirloin', 'striploin', 'tenderloin', 'roast'], 'meat')
def _(s):
    s.part(rot(ell(16, 17, 12, 8.5), 16, 17, -10), 'pink'); s.fill(line(8, 14, 22, 12, 1) | line(10, 20, 24, 18, 1), "#F5E6D8")
    s.part(circ(23, 15, 2.6), 'cream')
@item('pork_chop', 'Pork chop', ['pork chop', 'pork', 'chop'], 'meat')
def _(s):
    s.part(circ(13, 17, 9) | rot(rect(16, 14, 28, 20, 3), 22, 17, -20), 'peach'); s.part(ell(12, 17, 5, 4), 'pink', outline=False)
@item('sausage', 'Sausages', ['sausage', 'hot dog', 'wiener', 'bratwurst', 'chorizo', 'kielbasa'], 'meat')
def _(s):
    s.part(rot(rect(4, 10, 28, 16, 3), 16, 13, -12), 'red'); s.part(rot(rect(4, 18, 28, 24, 3), 16, 21, -12), 'red')
    s.dots([(9, 12), (9, 20)], "#F08A74")
@item('ham', 'Ham', ['ham', 'prosciutto', 'deli', 'salami', 'pepperoni', 'turkey slice', 'cold cut', 'bologna'], 'meat')
def _(s):
    s.part(circ(16, 17, 11), 'rose'); s.part(circ(16, 17, 8), 'pink' if False else 'peach', outline=False)
    s.fill(circ(16, 17, 8) - circ(16, 17, 6.5), "#F08A74"); s.fill(line(9, 14, 23, 20, 1), "#FFD1A0")
@item('turkey', 'Turkey', ['turkey'], 'meat')
def _(s):
    s.part(ell(14, 18, 10, 8), 'crust'); s.part(rot(rect(20, 8, 24, 16, 1.5), 22, 12, 40), 'cream'); s.part(circ(25, 8, 2.6) | circ(27, 10, 2.6), 'cream')
@item('lamb', 'Lamb', ['lamb', 'mutton', 'veal'], 'meat')
def _(s):
    s.part(rot(ell(13, 18, 8, 6.5), 13, 18, -20), 'pink'); s.part(rot(rect(17, 9, 28, 13, 2), 22, 11, -40), 'cream'); s.part(circ(26, 7, 2.4), 'cream')
@item('salmon', 'Salmon', ['salmon', 'trout', 'arctic char'], 'meat')
def _(s):
    s.part(rot(rect(4, 11, 28, 22, 3), 16, 16, -8), 'salmon'); s.fill(line(9, 12, 6, 21, 1) | line(14, 12, 11, 21, 1) | line(19, 11, 16, 20, 1) | line(24, 10, 21, 19, 1), "#FFC1A0")
@item('fish', 'Fish', ['fish', 'cod', 'tilapia', 'haddock', 'halibut', 'sole', 'tuna', 'sardine', 'mackerel', 'snapper', 'basa'], 'meat')
def _(s):
    s.part(ell(14, 17, 10, 6.5) | poly((22, 17), (29, 10), (29, 24)), 'blue'); s.dots([(9, 15)], INK); s.fill(line(15, 13, 15, 21, 1), "#3E7FA0")
@item('shrimp', 'Shrimp', ['shrimp', 'prawn', 'lobster', 'crab', 'scallop', 'mussel', 'seafood'], 'meat')
def _(s):
    import math as _m
    body = Shape(lambda x, y: 6.5 <= ((x - 16) ** 2 + (y - 17) ** 2) ** .5 <= 11.5 and not (x > 16 and y < 17))
    s.part(body, 'salmon')
    for a in (100, 150, 200, 250, 300): s.fill(line(16 + 6.5 * _m.cos(_m.radians(a)), 17 - 6.5 * _m.sin(_m.radians(a)), 16 + 11.5 * _m.cos(_m.radians(a)), 17 - 11.5 * _m.sin(_m.radians(a)), 1), "#C9603F")
    s.part(poly((23, 17), (29, 13), (28, 20)), 'red')
@item('tofu', 'Tofu', ['tofu', 'tempeh', 'seitan'], 'other')
def _(s):
    s.part(poly((5, 13), (11, 8), (27, 8), (27, 20), (21, 25), (5, 25)), 'cream'); s.fill(poly((5, 13), (11, 8), (27, 8), (21, 13)), "#FFFFFF"); s.fill(poly((21, 13), (27, 8), (27, 20), (21, 25)), "#DDD4B9")
@item('chicken_drumstick', 'Chicken drumstick', ['drumstick', 'chicken leg', 'chicken wing', 'wings', 'thigh'], 'meat')
def _(s):
    s.part(rot(ell(13, 14, 8, 6.5), 13, 14, 35), 'crust'); s.part(rot(rect(17, 17, 21, 26, 1.5), 19, 21, -40), 'cream'); s.part(circ(25, 25, 2.5) | circ(23, 27, 2.5), 'cream')
@item('meatballs', 'Meatballs', ['meatball', 'burger patty', 'patty', 'patties', 'hamburger'], 'meat')
def _(s):
    for (x, y) in ((11, 20), (21, 20), (16, 12)): s.part(circ(x, y, 6), 'brown')
    s.dots([(9, 18), (19, 18), (14, 10)], "#A75C2B")

# ---------------- bakery & grains ----------------
@item('baguette', 'Baguette', ['baguette', 'french bread', 'ciabatta', 'loaf'], 'bread')
def _(s):
    s.part(rot(rect(2, 12, 30, 21, 4.5), 16, 16, -30), 'crust')
    for t in (-8, 0, 8): s.fill(rot(line(16 + t - 2, 14, 16 + t + 2, 18, 1.2), 16, 16, -30), "#F4CF87")
@item('croissant', 'Croissant', ['croissant'], 'bread')
def _(s):
    s.part(ell(16, 18, 7, 6.5) | rot(ell(8, 20, 5, 3.5), 8, 20, 35) | rot(ell(24, 20, 5, 3.5), 24, 20, -35), 'crust')
    s.fill(line(12, 14, 12, 23, 1) | line(20, 14, 20, 23, 1), "#A75C2B")
@item('muffin', 'Muffin', ['muffin', 'cupcake', 'scone'], 'bread')
def _(s):
    s.part(poly((8, 17), (24, 17), (22, 28), (10, 28)), 'white'); s.fill(line(12, 18, 13, 27, 1) | line(16, 18, 16, 27, 1) | line(20, 18, 19, 27, 1), "#B9C2C9")
    s.part(ell(16, 14, 10, 6.5), 'crust'); s.dots([(12, 12), (17, 11), (20, 14), (14, 15)], "#4A2A1A")
@item('tortilla', 'Tortillas', ['tortilla', 'wrap', 'pita', 'naan', 'flatbread', 'roti', 'chapati'], 'bread')
def _(s):
    s.part(ell(16, 19, 12, 6), 'tan'); s.part(ell(16, 15, 12, 6), 'cream'); s.dots([(10, 14), (17, 12), (21, 16), (13, 17)], "#E7A95C")
@item('rice', 'Rice', ['rice', 'quinoa', 'couscous', 'risotto'], 'other')
def _(s):
    s.part(ell(16, 15, 10, 7) & rect(0, 0, 32, 15.5), 'white'); s.part(poly((5, 15), (27, 15), (22, 27), (10, 27)), 'blue')
    s.fill(line(9, 21, 23, 21, 1), "#D8F2F6"); s.dots([(12, 11), (15, 10), (18, 11), (20, 13), (13, 13)], "#B9C2C9")
@item('pasta', 'Pasta', ['pasta', 'spaghetti', 'penne', 'noodle', 'macaroni', 'fettuccine', 'linguine', 'ramen', 'lasagna'], 'other')
def _(s):
    s.part(poly((8, 6), (24, 6), (22, 28), (10, 28)), 'glass')
    for x in (12, 14, 16, 18, 20): s.fill(line(x, 9, x, 26, 1), "#F7D154")
    s.part(rect(9, 14, 23, 20), 'red')
@item('cereal', 'Cereal', ['cereal', 'granola', 'cheerios', 'cornflakes', 'muesli'], 'other')
def _(s):
    s.part(rect(8, 5, 24, 28, 1), 'orange'); s.part(ell(16, 18, 5, 4), 'cream'); s.fill(rect(10, 8, 22, 11), "#F7D154")
@item('oats', 'Oats', ['oat', 'oatmeal', 'porridge'], 'other')
def _(s):
    s.part(rect(9, 9, 23, 28, 2), 'red'); s.part(ell(16, 9, 7, 2.6), 'tan'); s.part(circ(16, 19, 4.5), 'cream')
@item('bun', 'Buns', ['bun', 'roll', 'brioche', 'dinner roll', 'english muffin'], 'bread')
def _(s):
    s.part(ell(16, 19, 11, 7.5) - rect(0, 22, 32, 32) | rect(5, 21, 27, 25, 1.5), 'crust'); s.dots([(11, 15), (15, 14), (20, 15), (17, 17)], "#F9F2D8")

# ---------------- condiments, sauces & spreads ----------------
def squeeze(s, ramp, cap, label=None):
    s.part(rect(10, 9, 22, 28, 3), ramp); s.part(rect(13, 4, 19, 9, 1), cap)
    if label: s.fill(rect(12, 15, 20, 21), label)
def jar(s, ramp, lid, label=None):
    s.part(rect(8, 11, 24, 28, 3), ramp); s.part(rect(9, 6, 23, 11, 1), lid)
    if label: s.fill(rect(10, 16, 22, 22), label)
@item('ketchup', 'Ketchup', ['ketchup'], 'condiment')
def _(s): squeeze(s, 'red', 'white', "#FFF4C7")
@item('mustard', 'Mustard', ['mustard', 'dijon'], 'condiment')
def _(s): squeeze(s, 'yellow', 'red', "#FFFFFF")
@item('mayo', 'Mayonnaise', ['mayo', 'mayonnaise', 'aioli', 'ranch', 'dressing', 'caesar'], 'condiment')
def _(s): jar(s, 'cream', 'blue', "#6EB1C9")
@item('jam', 'Jam', ['jam', 'jelly', 'preserves', 'marmalade'], 'condiment')
def _(s):
    jar(s, 'rose', 'gingham' if False else 'red', "#FFF4C7"); s.fill(rect(9, 6, 23, 8), "#FFFFFF")
@item('peanut_butter', 'Peanut butter', ['peanut butter', 'almond butter', 'nutella', 'nut butter', 'tahini'], 'condiment')
def _(s): jar(s, 'tan', 'red', "#FFFFFF")
@item('honey', 'Honey', ['honey'], 'condiment')
def _(s):
    s.part(rect(9, 13, 23, 28, 4), 'amber'); s.part(rect(12, 8, 20, 13, 1), 'brown'); s.fill(rect(11, 17, 21, 22), "#FFF4C7")
@item('maple_syrup', 'Maple syrup', ['maple', 'syrup'], 'condiment')
def _(s):
    s.part(rect(8, 13, 24, 28, 3) | rect(13, 7, 19, 13), 'amber'); s.part(rect(13, 4, 19, 7, 1), 'red')
    s.part(poly((16, 15), (18, 18), (21, 17), (19, 21), (21, 24), (16, 23), (11, 24), (13, 21), (11, 17), (14, 18)), 'red', outline=False)
@item('hot_sauce', 'Hot sauce', ['hot sauce', 'sriracha', 'tabasco', 'chili sauce', 'frank'], 'condiment')
def _(s):
    s.part(rect(11, 12, 21, 28, 2) | rect(14, 6, 18, 12), 'red'); s.part(rect(13, 3, 19, 7, 1), 'green'); s.fill(rect(13, 17, 19, 22), "#FFFFFF")
@item('soy_sauce', 'Soy sauce', ['soy sauce', 'soya', 'teriyaki', 'fish sauce', 'oyster sauce', 'worcestershire'], 'condiment')
def _(s):
    s.part(rect(10, 13, 22, 28, 3) | rect(14, 7, 18, 13), 'cola'); s.part(rect(13, 4, 19, 7, 1), 'red'); s.fill(rect(12, 17, 20, 22), "#FFF4C7")
@item('salsa', 'Salsa', ['salsa', 'pico de gallo', 'tomato sauce', 'marinara', 'pasta sauce', 'pesto'], 'condiment')
def _(s):
    jar(s, 'red', 'gold'); s.dots([(11, 16), (15, 19), (19, 15), (13, 23), (20, 22)], "#4B9B4E")
@item('hummus', 'Hummus', ['hummus', 'dip', 'tzatziki', 'guacamole', 'baba'], 'condiment')
def _(s):
    s.part(poly((5, 15), (27, 15), (25, 26), (7, 26)), 'white'); s.part(ell(16, 15, 11, 3.5), 'tan')
    s.dots([(12, 14), (17, 15), (20, 14)], "#C9603F"); s.fill(circ(16, 15, 1.2), "#7A8A32")
@item('olive_oil', 'Olive oil', ['olive oil', 'oil', 'vinegar', 'balsamic'], 'condiment')
def _(s):
    s.part(rect(11, 13, 21, 29, 2) | poly((11, 13), (14, 7), (18, 7), (21, 13)), 'olive'); s.part(rect(14, 3, 18, 7, 1), 'dark'); s.fill(rect(13, 18, 19, 23), "#FFF4C7")
@item('olives', 'Olives', ['olive', 'pickle', 'gherkin', 'capers'], 'condiment')
def _(s):
    s.part(rect(8, 11, 24, 28, 3), 'glass'); s.part(rect(9, 6, 23, 11, 1), 'green')
    for (x, y) in ((12, 16), (18, 17), (14, 22), (20, 23)): s.part(ell(x, y, 2.8, 2.2), 'olive')

# ---------------- drinks ----------------
@item('orange_juice', 'Orange juice', ['orange juice', 'juice', 'oj', 'lemonade'], 'beverage')
def _(s):
    s.part(rect(9, 10, 23, 29, 1), 'white'); s.part(poly((9, 10), (16, 4), (23, 10)), 'cream'); s.part(circ(16, 19, 4.5), 'orange')
@item('juice_box', 'Juice box', ['juice box', 'drink box', 'capri'], 'beverage')
def _(s):
    s.part(rect(9, 10, 23, 28, 1), 'lime'); s.fill(line(19, 10, 22, 3, 1.4), "#E84C50"); s.part(circ(16, 19, 3.5), 'red')
@item('soda', 'Pop can', ['soda', 'pop', 'cola', 'coke', 'pepsi', 'sprite', 'ginger ale', 'can'], 'beverage')
def _(s):
    s.part(rect(10, 6, 22, 28, 2), 'red'); s.part(rect(11, 4, 21, 7, 1), 'gray'); s.fill(line(11, 17, 21, 14, 1.4), "#FFFFFF")
@item('sparkling_water', 'Sparkling water', ['sparkling', 'soda water', 'seltzer', 'perrier', 'la croix', 'club soda'], 'beverage')
def _(s):
    s.part(rect(10, 6, 22, 28, 2), 'teal'); s.part(rect(11, 4, 21, 7, 1), 'gray'); s.dots([(13, 12), (15, 15), (13, 19), (17, 21), (14, 24)], "#FFFFFF")
@item('water_bottle', 'Water', ['water', 'bottled water'], 'beverage')
def _(s):
    s.part(rect(11, 10, 21, 29, 3) | rect(13, 6, 19, 10), 'glass'); s.part(rect(13, 3, 19, 6, 1), 'blue'); s.fill(rect(11, 16, 21, 21), "#6EB1C9")
@item('wine', 'Wine', ['wine', 'merlot', 'cabernet', 'chardonnay', 'pinot', 'riesling', 'rosé', 'prosecco', 'champagne'], 'beverage')
def _(s):
    s.part(rect(11, 13, 21, 29, 3) | rect(14, 4, 18, 13), 'rose' if False else 'green'); s.fill(rect(11, 18, 21, 24), "#F9F2D8"); s.part(rect(14, 2, 18, 5), 'red')
@item('beer', 'Beer', ['beer', 'lager', 'ale', 'ipa', 'stout', 'cider'], 'beverage')
def _(s):
    s.part(rect(10, 12, 22, 29, 3) | rect(14, 5, 18, 12), 'brown'); s.part(rect(14, 3, 18, 5), 'gold'); s.fill(rect(10, 17, 22, 23), "#F7D154")
@item('coffee', 'Coffee', ['coffee', 'cold brew', 'espresso', 'latte', 'iced coffee'], 'beverage')
def _(s):
    s.part(poly((8, 10), (24, 10), (22, 28), (10, 28)), 'white'); s.part(rect(7, 7, 25, 11, 1), 'dark'); s.part(rect(9, 15, 23, 22), 'crust')
@item('kombucha', 'Kombucha', ['kombucha', 'iced tea', 'tea'], 'beverage')
def _(s):
    s.part(rect(10, 10, 22, 29, 3), 'amber'); s.part(rect(11, 5, 21, 10, 1), 'dark'); s.fill(rect(12, 16, 20, 22), "#FFF4C7")
@item('plant_milk', 'Plant milk', ['oat milk', 'almond milk', 'soy milk', 'plant milk', 'coconut milk'], 'dairy')
def _(s):
    s.part(rect(9, 10, 23, 29, 1), 'cream'); s.part(poly((9, 10), (16, 4), (23, 10)), 'tan'); s.part(ell(16, 20, 3.5, 4.5), 'tan')
@item('smoothie', 'Smoothie', ['smoothie', 'shake', 'milkshake', 'protein shake'], 'beverage')
def _(s):
    s.part(poly((9, 9), (23, 9), (21, 28), (11, 28)), 'rose'); s.fill(line(18, 9, 22, 2, 1.6), "#69C7A3"); s.part(ell(16, 9, 7, 2.5), 'pink')

# ---------------- prepared meals & leftovers ----------------
@item('pizza', 'Pizza', ['pizza'], 'leftovers')
def _(s):
    s.part(poly((5, 7), (27, 7), (16, 29)), 'yellow'); s.part(rect(4, 5, 28, 9, 2), 'crust')
    for (x, y) in ((11, 12), (19, 12), (16, 18), (15, 24) if False else (16, 23)): s.part(circ(x, y, 2), 'red', outline=False)
@item('takeout', 'Takeout', ['takeout', 'take-out', 'take out', 'chinese food', 'fried rice', 'chow mein', 'pad thai', 'lo mein'], 'leftovers')
def _(s):
    s.part(poly((6, 11), (26, 11), (23, 28), (9, 28)), 'white'); s.part(poly((6, 11), (11, 6), (21, 6), (26, 11)), 'cream')
    s.fill(line(11, 6, 16, 2, 1) | line(21, 6, 16, 2, 1), "#A1A1A6"); s.fill(circ(16, 19, 3), "#E84C50")
@item('soup', 'Soup', ['soup', 'stew', 'chili con', 'broth', 'stock', 'pho', 'curry'], 'leftovers')
def _(s):
    s.part(ell(16, 16, 12, 4) | poly((4, 16), (28, 16), (24, 27), (8, 27)), 'blue'); s.part(ell(16, 16, 10, 3), 'orange', outline=False)
    s.dots([(12, 16), (18, 15), (21, 17)], "#4B9B4E")
@item('sandwich', 'Sandwich', ['sandwich', 'sub', 'panini', 'club'], 'leftovers')
def _(s):
    s.part(poly((4, 25), (28, 25), (16, 8)), 'tan'); s.fill(poly((6, 22), (26, 22), (24, 20), (8, 20)), "#69B85A"); s.fill(poly((8, 19), (24, 19), (22, 17), (10, 17)), "#E84C50")
@item('burrito', 'Burrito', ['burrito', 'taco', 'quesadilla', 'enchilada', 'fajita', 'shawarma', 'gyro'], 'leftovers')
def _(s):
    s.part(rot(rect(4, 11, 28, 22, 5.5), 16, 16, -25), 'tan'); s.part(rot(ell(26, 16, 2.6, 5.5), 16, 16, -25), 'lime', outline=False)
    s.fill(rot(rect(17, 12, 21, 21), 16, 16, -25), "#C98A4A")
@item('sushi', 'Sushi', ['sushi', 'maki', 'sashimi', 'poke', 'onigiri'], 'leftovers')
def _(s):
    for x in (10, 22):
        s.part(circ(x, 18, 6.5), 'dark'); s.part(circ(x, 18, 4.5), 'white', outline=False); s.fill(circ(x, 18, 2), "#F08A60")
@item('dumplings', 'Dumplings', ['dumpling', 'gyoza', 'potsticker', 'perogi', 'pierogi', 'perogies', 'wonton', 'samosa', 'empanada'], 'leftovers')
def _(s):
    for (x, y) in ((10, 20), (22, 20), (16, 13)):
        s.part(ell(x, y, 6.5, 4.5) - rect(0, 0, 32, y - 2) | ell(x, y - 1, 6.5, 2.5), 'cream'); s.fill(line(x - 4, y - 2, x + 4, y - 2, 1), "#DDD4B9")
@item('meal_prep', 'Meal prep', ['meal prep', 'tupperware', 'container', 'casserole', 'pasta bake', 'shepherd'], 'leftovers')
def _(s):
    s.part(rect(4, 12, 28, 27, 2), 'glass'); s.part(rect(3, 9, 29, 13, 1.5), 'blue')
    s.part(rect(6, 15, 14, 25, 1), 'white', outline=False); s.part(rect(16, 15, 26, 20, 1), 'leaf', outline=False); s.part(rect(16, 21, 26, 25, 1), 'crust', outline=False)
@item('salad_bowl', 'Salad', ['caesar salad', 'salad kit', 'salad bowl', 'coleslaw', 'potato salad'], 'leftovers')
def _(s):
    s.part(ell(16, 14, 11, 5), 'leaf'); s.part(ell(16, 15, 12, 4) & rect(0, 15, 32, 32) | poly((4, 15), (28, 15), (23, 27), (9, 27)), 'white')
    s.dots([(12, 12), (18, 11), (21, 13)], "#E84C50"); s.dots([(15, 13)], "#F7D154")
@item('pie', 'Pie', ['pie', 'quiche', 'tart', 'butter tart'], 'leftovers')
def _(s):
    s.part(poly((4, 20), (28, 20), (25, 27), (7, 27)), 'crust'); s.part(ell(16, 18, 12, 5), 'tan')
    s.fill(line(9, 16, 23, 20, 1) | line(9, 20, 23, 16, 1), "#A75C2B")
@item('cake', 'Cake', ['cake', 'cheesecake', 'brownie', 'tiramisu'], 'leftovers')
def _(s):
    s.part(poly((5, 14), (26, 8), (27, 14), (27, 26), (5, 26)), 'peach'); s.fill(rect(5, 19, 27, 21), "#FFFFFF"); s.fill(poly((5, 14), (26, 8), (27, 14)), "#FFFFFF")
    s.part(circ(22, 7, 2.5), 'apple')

# ---------------- frozen, snacks & pantry ----------------
@item('frozen_veg', 'Frozen vegetables', ['frozen', 'frozen peas', 'frozen corn', 'mixed vegetables', 'frozen fruit'], 'other')
def _(s):
    s.part(rect(7, 6, 25, 28, 2), 'blue'); s.part(circ(16, 18, 5), 'lime')
    s.fill(line(16, 7, 16, 13, 1) | line(13, 9, 19, 11, 1) | line(13, 11, 19, 9, 1), "#FFFFFF")
@item('chocolate', 'Chocolate', ['chocolate', 'cocoa'], 'other')
def _(s):
    s.part(rect(7, 5, 25, 28, 1), 'cola'); s.fill(line(16, 6, 16, 27, 1) | line(8, 13, 24, 13, 1) | line(8, 20, 24, 20, 1), "#2A160C")
    s.part(poly((7, 19), (25, 15), (25, 28), (7, 28)), 'red')
@item('chips', 'Chips', ['chips', 'crisps', 'doritos', 'popcorn', 'pretzel', 'crackers'], 'other')
def _(s):
    s.part(poly((7, 6), (25, 6), (24, 28), (8, 28)), 'yellow'); s.fill(rect(7, 6, 25, 8), "#E6A72C"); s.part(ell(16, 18, 5, 4), 'orange')
@item('cookies', 'Cookies', ['cookie', 'biscuit', 'oreo'], 'other')
def _(s):
    for (x, y) in ((11, 20), (21, 20), (16, 12)): s.part(circ(x, y, 6), 'tan')
    s.dots([(9, 18), (12, 22), (20, 18), (23, 22), (15, 10), (17, 14)], "#4A2A1A")
@item('nuts', 'Nuts', ['nuts', 'almond', 'cashew', 'walnut', 'pecan', 'peanut', 'pistachio', 'trail mix', 'seeds'], 'other')
def _(s):
    for (x, y, a) in ((11, 13, 30), (21, 14, -20), (12, 22, -30), (22, 23, 20)): s.part(rot(ell(x, y, 5, 3.5), x, y, a), 'crust')
@item('canned', 'Canned food', ['canned', 'can of', 'beans', 'chickpea', 'lentil', 'tuna can', 'tomato paste'], 'other')
def _(s):
    s.part(rect(8, 8, 24, 28, 1), 'gray'); s.part(rect(8, 13, 24, 23), 'red'); s.fill(rect(8, 8, 24, 9), "#D9D6CF")
@item('flour', 'Flour', ['flour', 'sugar', 'baking', 'cornstarch'], 'other')
def _(s):
    s.part(rect(7, 9, 25, 28, 2) | poly((7, 9), (11, 5), (21, 5), (25, 9)), 'cream'); s.part(circ(16, 18, 4), 'gold')
@item('spice', 'Spices', ['spice', 'salt', 'black pepper', 'paprika', 'cinnamon', 'cumin', 'seasoning', 'oregano'], 'condiment')
def _(s):
    s.part(rect(10, 11, 22, 28, 2), 'glass'); s.part(rect(10, 6, 22, 11, 1), 'red'); s.part(rect(11, 17, 21, 27, 1), 'orange', outline=False)
