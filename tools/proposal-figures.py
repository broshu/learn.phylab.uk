"""Screenshots of learn.phylab.uk for the research proposal (Figures 2-4), taken from the live site.
Each figure is the student's part with the teacher's view beside it, after a scripted student has answered.
Run:  python3 tools/proposal-figures.py OUTDIR   (needs playwright and Chrome)
Re-run after the site changes; the answers are drawn the same way each time."""
import asyncio, os, sys
from playwright.async_api import async_playwright

SITE = os.environ.get("SITE", "https://learn.phylab.uk")
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
HIDE = ".steps,.topbar,.intro-ov{display:none!important} .reset-demo{visibility:hidden}"

async def drag(pg, x0, y0, x1, y1, steps=8):
    await pg.mouse.move(x0, y0); await pg.mouse.down()
    await pg.mouse.move(x1, y1, steps=steps); await pg.mouse.up()

async def polyline(pg, pts):
    await pg.mouse.move(*pts[0]); await pg.mouse.down()
    for p in pts[1:]: await pg.mouse.move(*p, steps=2)
    await pg.mouse.up()

async def clip(pg, selectors, path, pad=10):
    sy = await pg.evaluate("window.scrollY"); sx = await pg.evaluate("window.scrollX")
    boxes = [await pg.locator(s).first.bounding_box() for s in selectors]
    boxes = [{**b, "x": b["x"] + sx, "y": b["y"] + sy} for b in boxes]
    x0 = min(b["x"] for b in boxes) - pad; y0 = min(b["y"] for b in boxes) - pad
    x1 = max(b["x"] + b["width"] for b in boxes) + pad; y1 = max(b["y"] + b["height"] for b in boxes) + pad
    await pg.screenshot(path=path, full_page=True, clip={"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0})
    print("saved", path)

async def find_droplets(pg, canvas):
    """The two droplets are the orange-ringed handles on the thundercloud board: find them by colour."""
    img = await canvas.screenshot()
    from PIL import Image; import io
    im = Image.open(io.BytesIO(img)).convert("RGB"); w, h = im.size; px = im.load()
    pts = [(x, y) for y in range(0, h, 2) for x in range(0, w, 2) if (lambda c: abs(c[0]-217) < 25 and abs(c[1]-130) < 30 and c[2] < 60)(px[x, y])]
    clusters = []
    for p in pts:
        for c in clusters:
            if abs(c[0][0]-p[0]) < 40 and abs(c[0][1]-p[1]) < 40: c.append(p); break
        else: clusters.append([p])
    clusters = sorted(clusters, key=len, reverse=True)[:2]
    bb = await canvas.bounding_box(); sx = bb["width"] / w; sy = bb["height"] / h
    return [(bb["x"] + sum(p[0] for p in c)/len(c)*sx, bb["y"] + sum(p[1] for p in c)/len(c)*sy) for c in clusters]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
                                    proxy={"server": os.environ["HTTPS_PROXY"]} if os.environ.get("HTTPS_PROXY") else None)
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: print("PAGEERR", e))

        # ---- Figure 2: before class, the thundercloud check-in item ----
        await pg.goto(SITE + "/before/", wait_until="networkidle"); await pg.add_style_tag(content=HIDE); await pg.wait_for_timeout(2500)
        cv = pg.locator("#q-force canvas"); await cv.scroll_into_view_if_needed()
        drops = await find_droplets(pg, cv)
        # the + droplet: force up (along the field); the - droplet: force down. A typical answer: both directions right, sizes equal.
        for (x, y) in drops:
            await pg.wait_for_timeout(200)
        cb = await cv.bounding_box()
        # decide which droplet is + by reading the label colour is hard; use the page's own text order: + is drawn first (red ring)
        ups = sorted(drops, key=lambda d: d[0])
        for i, (x, y) in enumerate(drops):
            red = await pg.evaluate("""([x,y]) => { const c=document.querySelector('#q-force canvas'); const r=c.getBoundingClientRect(); const k=c.width/r.width; const d=c.getContext('2d').getImageData((x-r.left)*k,(y-r.top)*k,1,1).data; return d[0]>d[2]; }""", [x, y])
            dy = -1 if red else 1
            await drag(pg, x, y, x + 10, y + dy * 70)
        await pg.wait_for_timeout(800)
        await clip(pg, ["#q-force", '[data-tq="force"]'], f"{OUT}/fig2-before-checkin.png")

        # ---- Figure 3: in class, drawing field lines ----
        await pg.goto(SITE + "/during/", wait_until="networkidle"); await pg.add_style_tag(content=HIDE); await pg.wait_for_timeout(2500)
        cv = pg.locator("#drawStudent canvas").first; bb = await cv.bounding_box()
        P = (bb["x"] + bb["width"] * 0.322, bb["y"] + bb["height"] * 0.5); N = (bb["x"] + bb["width"] * 0.682, bb["y"] + bb["height"] * 0.5)
        def arc(h, n=24):
            out = []
            for i in range(n + 1):
                t = i / n; x = P[0] + (N[0] - P[0]) * t; y = P[1] - h * 4 * t * (1 - t)
                out.append((x, y))
            return out
        for h in [0, 60, -60, 130, -130, 200]:
            await polyline(pg, arc(h)); await pg.wait_for_timeout(150)
        # two lines leaving + to the left and two entering - from the right
        for dy in [-40, 40]:
            await polyline(pg, [(P[0] - 18, P[1] + dy * 0.3), (P[0] - 120, P[1] + dy * 1.6), (P[0] - 230, P[1] + dy * 3)])
            await polyline(pg, [(N[0] + 230, N[1] + dy * 3), (N[0] + 120, N[1] + dy * 1.6), (N[0] + 18, N[1] + dy * 0.3)])
        # one line that crosses another: a common mistake
        await polyline(pg, [(P[0] + 12, P[1] - 18), (P[0] + 90, P[1] - 130), (P[0] + 170, P[1] - 30), (N[0] - 14, N[1] - 10)])
        await pg.get_by_text("Check my drawing").click(); await pg.wait_for_timeout(1500)
        await pg.add_style_tag(content="#dFeedback ul{display:none}")  # the per-line list repeats what the labels on the board show
        await clip(pg, ["#drawStudent .fieldbox", "#dFeedback", "#drawTeacher"], f"{OUT}/fig3-during-draw.png")

        # ---- Figure 4: after class, learning to hunt ----
        await pg.goto(SITE + "/after/", wait_until="networkidle"); await pg.add_style_tag(content=HIDE); await pg.wait_for_timeout(2000)
        await pg.click("#s-catchup [data-next=teach]"); await pg.wait_for_timeout(1500)
        cv = pg.locator("#tA"); await cv.scroll_into_view_if_needed(); bb = await cv.bounding_box()
        at = lambda fx, fy: (bb["x"] + bb["width"] * fx, bb["y"] + bb["height"] * fy)
        A, B, C = at(0.666, 0.5), at(0.499, 0.215), at(0.167, 0.5)
        await drag(pg, *A, A[0] + 110, A[1])          # A: right, away from the head
        await drag(pg, *B, B[0] + 5, B[1] - 70)       # B: drawn pointing away from the shrimp (the common mistake)
        await drag(pg, *C, C[0] + 35, C[1])           # C: toward the shrimp, shorter
        await pg.click("#tCheck"); await pg.wait_for_timeout(1000)
        box = pg.locator("#tAsk input, #tAsk textarea").first
        await box.fill("Why is my arrow at B wrong? I thought the field points away from the shrimp.")
        await pg.locator("#tAsk button[type=submit]").click()
        try: await pg.wait_for_function("document.querySelector('#tAsk').innerText.length > 200", timeout=40000)
        except Exception: print("mother did not answer in time")
        await pg.wait_for_timeout(1000)
        await pg.add_style_tag(content="#s-teach .intro, #tFb ul{display:none}")  # the caption gives the setting; the banner says what to fix
        await clip(pg, ["#teachStudent .card.q >> nth=0", "#teachTeacher"], f"{OUT}/fig4-after-hunt.png")
        await b.close()

asyncio.run(main())
