#!/usr/bin/env python3
"""Build the city + service landing pages for kcjunkhaulers.com.

MASTER SOURCES (never invent): prices come from docs/js/prices.js; copy comes from the
approved home page (what we take, how it works, FAQ, donate/recycle, trip fee).
Re-run after any price change:  python3 tools/build_seo_pages.py
"""
import json, re, html, pathlib, datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'docs'
SITE = 'https://kcjunkhaulers.com'
TODAY = datetime.date.today().isoformat()

raw = (ROOT / 'js/prices.js').read_text()
P = json.loads(re.search(r'=\s*(\{.*\})\s*;', raw, re.S).group(1))
L, A, O, F = P['loads'], P['addons'], P['onsite'], P['fees']
MO = P['mattressOnly']
m = lambda n: '${:,}'.format(n)

# ---------- cities (county/state facts only) ----------
CITIES = [
    ('overland-park', 'Overland Park', 'KS', 'Johnson County', ['Leawood', 'Lenexa', 'Olathe', 'Prairie Village']),
    ('olathe', 'Olathe', 'KS', 'Johnson County', ['Lenexa', 'Overland Park', 'Shawnee']),
    ('lenexa', 'Lenexa', 'KS', 'Johnson County', ['Shawnee', 'Olathe', 'Overland Park']),
    ('shawnee', 'Shawnee', 'KS', 'Johnson County', ['Lenexa', 'Mission', 'Overland Park']),
    ('leawood', 'Leawood', 'KS', 'Johnson County', ['Overland Park', 'Prairie Village', 'Kansas City, MO']),
    ('prairie-village', 'Prairie Village', 'KS', 'Johnson County', ['Mission Hills', 'Leawood', 'Overland Park']),
    ('lees-summit', "Lee's Summit", 'MO', 'Jackson County', ['Blue Springs', 'Raytown', 'Independence']),
    ('independence', 'Independence', 'MO', 'Jackson County', ['Blue Springs', 'Raytown', "Lee's Summit"]),
    ('blue-springs', 'Blue Springs', 'MO', 'Jackson County', ['Independence', "Lee's Summit"]),
    ('liberty', 'Liberty', 'MO', 'Clay County', ['Gladstone', 'Kansas City, MO']),
]

# ---------- services (prices from prices.js) ----------
SERVICES = [
    dict(slug='couch-removal', name='Couch and Furniture Removal', short='couch and furniture removal',
         lede='Old couch, recliner, dresser or a whole room of furniture? We carry it out, load it and haul it away.',
         price=[('One couch or recliner', m(L['s'])), ('A couch plus a few other pieces', m(L['q'])), ('About one room of furniture', m(L['h'])), ('Sleeper sofa on its own', m(MO['one'])), ('Sleeper sofa added to a load', '+' + m(A['mat']))],
         faq=[('How much does couch removal cost in Kansas City?', f"A single couch or recliner is {m(L['s'])}. A couch plus a few other pieces of furniture is usually {m(L['q'])}. A sleeper sofa on its own is {m(MO['one'])}, or {m(A['mat'])} extra with a load."),
              ('Do you donate furniture?', 'Yes. Anything still useful gets donated in Kansas City or resold. The rest goes to licensed local facilities.')]),
    dict(slug='appliance-removal', name='Appliance Removal: Fridges, Washers and Dryers', short='appliance removal',
         lede='Fridges, freezers, washers, dryers, stoves and AC units hauled away and recycled.',
         price=[('One appliance', m(L['s'])), ('Fridge, freezer or AC added to a load (Freon removal)', '+' + m(A['fr']) + ' each'), ('Several appliances or a full load', 'from ' + m(L['q']))],
         faq=[('Do you pick up old refrigerators?', f"Yes. One fridge, freezer or AC unit on its own is our {m(L['s'])} single-item price. Added to a bigger load, each one is {m(A['fr'])} extra because the Freon has to be removed."),
              ('What happens to old appliances?', 'Metal, appliances and electronics get recycled.')]),
    dict(slug='mattress-removal', name='Mattress Removal', short='mattress removal',
         lede='Mattresses, box springs and sleeper sofas picked up and disposed of the right way.',
         price=[('One mattress or box spring on its own', m(MO['one'])), ('Mattress and box spring set on its own', m(MO['set'])), ('Each extra mattress or box spring', '+' + m(A['mat']) + ' each'), ('Mattress added to a load', '+' + m(A['mat']) + ' each')],
         faq=[('How much is mattress removal in Kansas City?', f"One mattress on its own is {m(MO['one'])}. A mattress and box spring set is {m(MO['set'])}. Each extra mattress or box spring is {m(A['mat'])} more."),
              ('Can you take a mattress with other junk?', f"Yes. Pick your load size on the quote page and add the mattress for {m(A['mat'])} each. If it's a mattress plus one other item, like a fridge, our {m(L['s'])} single-item minimum applies.")]),
    dict(slug='hot-tub-removal', name='Hot Tub and Piano Removal', short='hot tub and piano removal',
         lede='Hot tubs and pianos are heavy, awkward jobs. We quote them after a free on-site look.',
         price=[('Hot tub removal', 'from ' + m(O['hotTub'])), ('Piano removal', 'from ' + m(O['piano'])), ('Sheds, playsets and other large items', 'we quote it')],
         faq=[('How much does hot tub removal cost in Kansas City?', f"Hot tub removal starts at {m(O['hotTub'])}. We confirm the price at a free on-site estimate before we start."),
              ('Do you remove pianos?', f"Yes. Piano removal starts at {m(O['piano'])}, confirmed on site before we start.")]),
    dict(slug='garage-cleanout', name='Garage, Basement and Attic Cleanouts', short='garage cleanouts',
         lede='Clear out the garage, basement or attic in one visit. You point, we load and sweep up.',
         price=[('A one-car garage (¾ trailer)', m(L['t'])), ('A two-car garage (full trailer)', m(L['f'])), ('Flights of stairs', '+' + m(A['st']) + ' per flight'), ('Bigger than one trailer', 'free on-site quote')],
         faq=[('How much does a garage cleanout cost?', f"A one-car garage is about a ¾ trailer load ({m(L['t'])}). A two-car garage is about a full trailer ({m(L['f'])}). Loading, hauling and disposal are included."),
              ('Do I need to be home?', 'Not if everything is outside or in an open garage. We email your invoice, so you can pay by card from anywhere.')]),
    dict(slug='estate-cleanout', name='Estate and Move-Out Cleanouts', short='estate cleanouts',
         lede="Whole-home, estate and move-out cleanouts handled with care, at your family's pace.",
         price=[('About one room', m(L['h'])), ('Full trailer (two-car garage or studio)', m(L['f'])), ('Bigger than one trailer', 'free on-site quote')],
         faq=[('Do you help with estate cleanouts in Kansas City?', 'Yes. We move at the family\'s pace and set aside anything that looks sentimental for the family to review before it leaves the home.'),
              ('How much does an estate cleanout cost?', 'It depends on how much there is. Price it yourself in about a minute; bigger than one trailer, we come out for a free on-site quote first.')]),
    dict(slug='yard-waste-removal', name='Yard Waste and Construction Debris Removal', short='yard waste and debris removal',
         lede='Branches, brush, old fencing, remodel scraps, drywall and lumber picked up and hauled off. You point, we load.',
         price=[('A few bags or a small pile', m(L['s'])), ('1 pickup bed · ¼ trailer', m(L['q'])), ('2 pickup beds · ½ trailer', m(L['h'])), ('Full trailer', m(L['f'])), ('Heavy material (dirt, concrete, brick, roofing)', 'we quote it')],
         faq=[('How much does yard waste removal cost in Kansas City?', f"It's priced by how much of the trailer it fills: {m(L['q'])} for about one pickup bed up to {m(L['f'])} for a full trailer. Loading, hauling and disposal are included."),
              ('Do you take construction debris?', 'Yes. Remodel scraps, drywall, lumber, cabinets and fencing are fine. Heavy material like dirt, concrete, brick and roofing is quoted separately because of the weight.')]),
    dict(slug='electronics-removal', name='TV, Electronics and Tire Disposal', short='TV and electronics disposal',
         lede='Old TVs, monitors, computers, printers and tires picked up and recycled the right way.',
         price=[('One TV, monitor, computer or tire on its own', m(L['s'])), ('Each one added to a load', '+' + m(A['tv']) + ' each')],
         faq=[('How much does TV disposal cost in Kansas City?', f"One TV, monitor, computer or tire on its own is our {m(L['s'])} single-item price. Added to a bigger load, each one is {m(A['tv'])}."),
              ('What happens to old electronics?', 'Electronics and metal get recycled. Nothing gets dumped on the side of the road.')]),
    dict(slug='office-furniture-removal', name='Office Furniture Removal', short='office furniture removal',
         lede='Desks, office chairs, filing cabinets, cubicle pieces and old electronics cleared out of your office or home office.',
         price=[('One desk or a few chairs', m(L['s'])), ('A small office (½ trailer)', m(L['h'])), ('Full trailer', m(L['f'])), ('Computers and monitors', '+' + m(A['tv']) + ' each'), ('Bigger than one trailer', 'free on-site quote')],
         faq=[('Do you remove office furniture in Kansas City?', 'Yes. Desks, chairs, filing cabinets and cubicle pieces. Usable pieces get donated or resold when we can.'),
              ('Can you work around business hours?', 'We work 7 days a week, 7 AM to 7 PM. Tell us your best time when you request your pickup.')]),
    dict(slug='rental-cleanout', name='Rental, Eviction and Foreclosure Cleanouts', short='rental property cleanouts',
         lede='Left-behind furniture, trash and belongings cleared out so the unit is ready to show again.',
         price=[('About one room', m(L['h'])), ('Full trailer (small apartment or garage)', m(L['f'])), ('Flights of stairs', '+' + m(A['st']) + ' per flight'), ('Bigger than one trailer', 'free on-site quote')],
         faq=[('Do you clean out rentals after a tenant moves out?', 'Yes. We haul out everything that was left behind and sweep up, so the unit is ready for the next step.'),
              ('How much does a rental cleanout cost in Kansas City?', f"It depends on how much is left. About one room is {m(L['h'])} and a full trailer is {m(L['f'])}. Bigger than one trailer, we come out for a free on-site quote first.")]),
    dict(slug='shed-demolition', name='Shed, Playset and Deck Demolition', short='shed demolition',
         lede='Old sheds, playsets, swing sets and small decks taken apart and hauled off, so you get your yard back.',
         price=[('Shed, playset or deck tear-down', 'free on-site quote'), ('Haul-away of the debris', 'included in the quote')],
         faq=[('How much does shed demolition cost in Kansas City?', 'Every shed is different, so we price it after a free on-site look. The quote includes tear-down, loading, hauling and disposal.'),
              ('Do you remove playsets and swing sets?', 'Yes. We take them apart, load the pieces and haul everything away.')]),
    dict(slug='hoarder-cleanout', name='Hoarder Cleanouts', short='hoarder cleanouts',
         lede='Heavy cleanouts handled with patience and zero judgment. We go at your pace and set aside anything you want to keep.',
         price=[('Full trailer', m(L['f'])), ('Bigger than one trailer', 'free on-site quote'), ('Flights of stairs', '+' + m(A['st']) + ' per flight')],
         faq=[('Do you do hoarder cleanouts in Kansas City?', 'Yes. We work room by room, quietly and respectfully, and set aside anything that looks important or sentimental for you to review.'),
              ('How much does a hoarder cleanout cost?', 'Most need more than one trailer, so we come out for a free, private on-site quote first and give you a price before we start.')]),
]

TAKE = ['Furniture and couch removal', 'Mattress disposal', 'Appliance removal', 'TV and electronics recycling', 'Hot tub and piano removal',
        'Garage cleanouts', 'Basement and attic cleanouts', 'Estate and move-out cleanouts', 'Yard waste and debris removal', 'Office furniture removal']
LOADROWS = [('Single item', L['s']), ('1 pickup bed · ¼ trailer', L['q']), ('2 pickup beds · ½ trailer', L['h']), ('3 pickup beds · ¾ trailer', L['t']), ('4 pickup beds · full trailer', L['f'])]
e = html.escape

# ---------- other names people search (his list 12/11; skipped: asset liquidation, environmental services,
# property restoration, property recovery, clean sweep, space reclamation = claims we don't do / brand / no searches)
AKA = {'couch-removal': ['furniture haul-away', 'load and haul'], 'appliance-removal': ['appliance haul-away', 'appliance disposal services'], 'mattress-removal': ['mattress disposal services', 'mattress haul-away'], 'hot-tub-removal': ['bulk removal', 'heavy item haul-away'], 'garage-cleanout': ['cleanouts', 'clear-outs', 'residential cleanouts', 'decluttering', 'space clearing'], 'estate-cleanout': ['estate clearing', 'residential clearing', 'property clearing'], 'yard-waste-removal': ['debris removal', 'debris management', 'refuse removal', 'material removal', 'waste hauling', 'site clearing'], 'electronics-removal': ['electronics disposal services', 'e-waste removal'], 'office-furniture-removal': ['office clear-outs', 'bulk removal', 'load and haul'], 'rental-cleanout': ['property clearing', 'total property clearing', 'property clearing and hauling', 'make-ready services', 'property refresh'], 'shed-demolition': ['site clearing', 'debris removal'], 'hoarder-cleanout': ['decluttering', 'residential cleanouts', 'total property clearing']}
def aka_line(slug):
    t = AKA.get(slug, [])
    if not t: return ''
    words = t[0] if len(t) == 1 else ', '.join(t[:-1]) + ' or ' + t[-1]
    return f'  <p>Some people call this {e(words)}. Same crew, same upfront price.</p>\n'
HUB_AKA = [('index.html', 'Hauling, waste hauling, load and haul, haul-away services'),
           ('yard-waste-removal.html', 'Debris removal, debris management, refuse removal, material removal'),
           ('index.html', 'Waste removal, disposal services, bulk removal'),
           ('garage-cleanout.html', 'Cleanouts, clear-outs, residential cleanouts, decluttering, space clearing'),
           ('estate-cleanout.html', 'Estate clearing and residential clearing'),
           ('rental-cleanout.html', 'Property clearing, total property clearing, property clearing and hauling, make-ready services, property refresh'),
           ('shed-demolition.html', 'Site clearing (sheds, playsets, decks, yard debris)')]


def page(path, title, desc, h1, body, schema, crumbs):
    crumb = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + '/' + u} for i, (n, u) in enumerate(crumbs)]}
    graph = {"@context": "https://schema.org", "@graph": schema + [crumb]}
    doc = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="theme-color" content="#1F3324">
<link rel="canonical" href="{SITE}/{path}">
<link rel="icon" type="image/png" href="favicon.png">
<meta property="og:type" content="website">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{SITE}/img/home-hero-junk-removal-kansas-city.jpg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&amp;family=Inter:wght@400;500;600;700&amp;display=swap">
<link rel="stylesheet" href="css/site.css?v=25">
<link rel="stylesheet" href="css/local.css?v=2">
<script type="application/ld+json">
{json.dumps(graph, ensure_ascii=False)}
</script>
</head>
<body>
<header class="site-header dark-header">
  <a href="index.html"><img src="img/logo-kc-junk-haulers-wide-cream.png" alt="KC Junk Haulers logo" width="161" height="80"></a>
  <span class="hero-chip">Veteran owned · Kansas City</span>
</header>
<main class="local">
  <p class="kicker"><a href="service-areas.html">Areas &amp; services</a></p>
  <h1>{e(h1)}</h1>
{body}
</main>
{FOOTER}
<script src="js/fx.js?v=1" defer></script>
</body>
</html>
'''
    (ROOT / path).write_text(doc)


FOOTER = '''<footer class="site-footer">
  <div class="inner footer-3">
    <div class="f-left">
      <span>Junk removal for the greater Kansas City metro</span>
      <span>7 days a week, 7 AM to 7 PM</span>
    </div>
    <a href="index.html" class="footer-logo"><img src="img/logo-kc-junk-haulers-wide-cream.png" alt="KC Junk Haulers" width="161" height="80" loading="lazy"></a>
    <div class="f-right">
      <a href="mailto:hello@kcjunkhaulers.com">hello@kcjunkhaulers.com</a>
      <span class="f-links"><a href="service-areas.html">Areas &amp; Services</a><a href="news.html">News</a><a href="crew.html">Join the Crew</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a><a href="https://www.instagram.com/kcjunkhaulers/" rel="noopener" target="_blank">Instagram</a></span>
    </div>
  </div>
</footer>'''

# City pages are HELD (12/8 his call: service pages first; city pages only once each city has real job stories).
BUILD_CITIES = False

BIZ = {"@id": SITE + "/#business"}


def cta(label='Get My Free Quote'):
    return f'  <div class="cta"><a class="btn" href="quote.html">{label}</a><a class="btn btn-forest" href="index.html">How it works</a></div>'


def price_table(rows):
    return '  <table class="price-table">' + ''.join(f'<tr><td>{e(a)}</td><td>{e(b)}</td></tr>' for a, b in rows) + '</table>'


def faq_html(faq):
    return '  <div class="box">' + '<br><br>'.join(f'<strong>{e(q)}</strong><br>{e(a)}' for q, a in faq) + '</div>'


def faq_schema(faq):
    return {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}


TRIP = f"Trip fee: free within 20 miles of downtown KC, {m(F['trip20to30'])} for 20 to 30 miles, {m(F['trip30to40'])} for 30 to 40 miles."
svc_links = ' '.join(f'<a href="{s["slug"]}.html">{e(s["name"])}</a>' for s in SERVICES)

# ---------- city pages ----------
for slug, city, st, county, near in (CITIES if BUILD_CITIES else []):
    full = f'{city}, {st}'
    faq = [(f'How much does junk removal cost in {city}?', f"Single items start at {m(L['s'])} and a full trailer load is {m(L['f'])}, including loading, hauling and disposal. {TRIP}"),
           (f'Do you serve all of {city}?', f'Yes. We serve {city} and the rest of {county}, plus ' + ', '.join(near) + ', seven days a week, 7 AM to 7 PM.'),
           ('What happens to my junk?', 'We donate, recycle, or resell what we can in Kansas City and dispose of the rest responsibly. Please take out anything you want to keep before we arrive.')]
    body = f'''  <p class="sub">Friendly local crew, upfront prices, and we donate what we can. Serving {e(city)} and all of {e(county)}, {st}.</p>
  <h2>Upfront junk removal prices in {e(city)}</h2>
  <p>Pick how much you have and see your price before anyone comes out. Loading, hauling and disposal are included.</p>
{price_table([(a, m(b)) for a, b in LOADROWS] + [('Mattress or box spring on its own', m(MO['one'])), ('Mattress and box spring set on its own', m(MO['set'])), ('Mattress, box spring or sleeper sofa added to a load', '+' + m(A['mat']) + ' each'), ('Fridge, freezer or AC (Freon removal)', '+' + m(A['fr']) + ' each'), ('TVs, electronics or tires', '+' + m(A['tv']) + ' each'), ('Flights of stairs', '+' + m(A['st']) + ' per flight')])}
  <p class="muted">{e(TRIP)}</p>
{cta('Price My Junk Removal')}
  <h2>What we haul in {e(city)}</h2>
  <ul class="take-list">{''.join('<li>' + t + '</li>' for t in TAKE)}</ul>
  <p class="muted">We don't take paint, chemicals, propane, or asbestos.</p>
  <h2>How it works</h2>
  <ol class="how"><li><strong>Leave your info.</strong> Just your name, email and ZIP.</li><li><strong>Price it yourself.</strong> Pick how much you have and hit send. A link to your quote arrives by email.</li><li><strong>Request your pickup and we haul it.</strong> We call to schedule, then load, haul and sweep up.</li></ol>
  <h2>Donate, recycle, resell</h2>
  <p>Anything still useful gets donated in Kansas City or resold. Metal, appliances and electronics get recycled. The rest goes to licensed local facilities.</p>
  <h2>{e(city)} junk removal questions</h2>
{faq_html(faq)}
  <h2>Popular services</h2>
  <p class="links">{svc_links}</p>
  <p class="muted">Also nearby: {', '.join(e(n) for n in near)}. <a href="service-areas.html">See every area we serve.</a></p>
{cta()}'''
    svc = {"@type": "Service", "serviceType": "Junk removal", "name": f"Junk removal in {full}", "provider": BIZ,
           "areaServed": {"@type": "City", "name": full}, "url": f"{SITE}/junk-removal-{slug}.html",
           "offers": {"@type": "AggregateOffer", "priceCurrency": "USD", "lowPrice": L['s'], "highPrice": L['f']}}
    page(f'junk-removal-{slug}.html', f'Junk Removal {city}, {st} | KC Junk Haulers',
         f"Junk removal in {city}, {st} with upfront prices. Single items from {m(L['s'])}, full trailer {m(L['f'])}. Veteran owned, 7 days a week.",
         f'Junk Removal in {city}, {st}', body, [svc, faq_schema(faq)],
         [('Home', ''), ('Areas & services', 'service-areas.html'), (f'Junk removal {city}', f'junk-removal-{slug}.html')])

# ---------- service pages ----------
city_links = (' '.join(f'<a href="junk-removal-{c[0]}.html">{e(c[1])}</a>' for c in CITIES) if BUILD_CITIES else ', '.join(e(c[1]) for c in CITIES) + ' and')
for s in SERVICES:
    body = f'''  <p class="sub">{e(s["lede"])} Serving the greater Kansas City metro on both sides of State Line.</p>
{aka_line(s["slug"])}  <h2>{e(s["name"])} prices</h2>
{price_table(s["price"])}
  <p class="muted">Loading, hauling and disposal included. {e(TRIP)}</p>
{cta('Price It Now')}
  <h2>Questions</h2>
{faq_html(s["faq"])}
  <h2>Where we work</h2>
  <p class="links">{city_links} <a href="index.html">Kansas City, MO</a></p>
  <h2>Other services</h2>
  <p class="links">{' '.join(f'<a href="{o["slug"]}.html">{e(o["name"])}</a>' for o in SERVICES if o is not s)}</p>
{cta()}'''
    svc = {"@type": "Service", "serviceType": s['name'], "provider": BIZ, "areaServed": {"@type": "City", "name": "Kansas City, MO"},
           "url": f"{SITE}/{s['slug']}.html"}
    if AKA.get(s['slug']): svc["alternateName"] = AKA[s['slug']]
    page(f'{s["slug"]}.html', f'{s["name"]} Kansas City | KC Junk Haulers',
         f'{s["lede"]} Affordable upfront prices, veteran owned, 7 days a week in the Kansas City metro.',
         f'{s["name"]} in Kansas City', body, [svc, faq_schema(s['faq'])],
         [('Home', ''), ('Areas & services', 'service-areas.html'), (s['name'], s['slug'] + '.html')])

# ---------- hub ----------
ks = [c for c in CITIES if c[2] == 'KS']; mo = [c for c in CITIES if c[2] == 'MO']
lst = lambda cs: ''.join((f'<li><a href="junk-removal-{c[0]}.html">{e(c[1])}</a></li>' if BUILD_CITIES else f'<li>{e(c[1])}</li>') for c in cs)
body = f'''  <p class="sub">Affordable junk removal for the greater Kansas City metro, seven days a week, 7 AM to 7 PM. Upfront prices, and we donate what we can.</p>
  <h2>Services</h2>
  <ul class="hub">{''.join(f'<li><a href="{s["slug"]}.html">{e(s["name"])}</a></li>' for s in SERVICES)}</ul>
  <h2>What people call what we do</h2>
  <p>Junk removal goes by a lot of names. Whatever you call it, it's the same crew and the same upfront price.</p>
  <ul class="hub one-col">{''.join(f'<li><a href="{u}">{e(t)}</a></li>' for u, t in HUB_AKA)}</ul>
  <h2>Kansas</h2>
  <ul class="hub">{lst(ks)}<li>Mission</li><li>Mission Hills</li></ul>
  <h2>Missouri</h2>
  <ul class="hub"><li><a href="index.html">Kansas City, MO</a></li>{lst(mo)}<li>Raytown</li><li>Grandview</li><li>Gladstone</li><li>Parkville</li><li>Riverside</li><li>North Kansas City</li></ul>
  <h2>Kansas City neighborhoods</h2>
  <ul class="hub"><li>Westport</li><li>Midtown</li><li>Brookside</li><li>Waldo</li><li>Plaza</li><li>Crossroads</li><li>River Market</li><li>Northland</li></ul>
  <p class="muted">{e(TRIP)}</p>
{cta()}'''
page('service-areas.html', 'Junk Removal Areas & Services in Kansas City | KC Junk Haulers',
     'Every Kansas City area and junk removal service we offer: furniture, appliances, mattresses, TVs, yard waste, hot tubs, office furniture, shed demolition, garage, estate, rental and hoarder cleanouts. Hauling, debris removal and property clearing.',
     'Areas & Services', body, [], [('Home', ''), ('Areas & services', 'service-areas.html')])

# ---------- sitemap ----------
# quote.html stays out of the sitemap (noindex)
urls = ['', 'service-areas.html'] + ([f'junk-removal-{c[0]}.html' for c in CITIES] if BUILD_CITIES else []) + [s['slug'] + '.html' for s in SERVICES] + \
       ['news.html', 'news-launch.html', 'news-family-cleanout.html', 'crew.html', 'privacy.html', 'terms.html']
(ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    ''.join(f'  <url>\n    <loc>{SITE}/{u}</loc>\n    <lastmod>{TODAY}</lastmod>\n  </url>\n' for u in urls) + '</urlset>\n')
print('built', len(CITIES) if BUILD_CITIES else 0, 'city +', len(SERVICES), 'service pages + hub + sitemap')
