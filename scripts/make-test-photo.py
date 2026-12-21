# Renders a sharp concert-style test photo (no real people) for the e2e run: python3 scripts/make-test-photo.py ./shots  (needs numpy + opencv-python-headless)
import numpy as np, cv2
rng = np.random.default_rng(21)
W, H = 1200, 1500
h, w = H//2, W//2
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
img = np.zeros((h, w, 3), np.float32)
img += (np.clip(1 - yy/h, 0, 1)**2)[..., None] * np.array([22, 10, 26], np.float32)
def noise(scale, blur):
    n = rng.random((h//scale+2, w//scale+2)).astype(np.float32)
    n = cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC); n = cv2.GaussianBlur(n, (0, 0), blur)
    return (n - n.min())/(n.max()-n.min())
haze = 0.35 + 0.9*noise(10, 10) * (0.6 + 0.4*noise(30, 25))
# strong backlight at stage centre (silhouette source)
cx, cy = w*0.5, h*0.66
back = np.exp(-(((xx-cx)/(w*0.32))**2 + ((yy-cy)/(h*0.10))**2))
img += back[..., None] * np.array([150, 205, 255], np.float32) * 1.3
img += np.exp(-(((xx-cx)/(w*0.12))**2 + ((yy-cy)/(h*0.05))**2))[..., None] * np.array([230, 245, 255], np.float32) * 1.4
# beams: two trusses, crossing
cols = [(90,190,255),(60,150,255),(150,225,255),(70,110,245),(120,200,255)]
for ty, n, spread in [(h*0.08, 7, 32), (h*0.30, 6, 45)]:
    for i in range(n):
        x0 = w*(0.1 + 0.8*i/(n-1)) + rng.normal(0, 8)
        ang = np.deg2rad(rng.uniform(-spread, spread))
        wd = np.deg2rad(rng.uniform(1.6, 3.2))
        col = np.array(cols[rng.integers(len(cols))], np.float32)
        dx, dy = xx - x0, yy - ty
        a = np.arctan2(dx, np.maximum(dy, 1e-3)) - ang
        r = np.sqrt(dx*dx+dy*dy)
        beam = np.exp(-(a/wd)**4) * (dy > 0) * np.exp(-r/(h*0.75))
        img += beam[..., None] * col * 1.1 * haze[..., None]
        img += np.exp(-((xx-x0)**2 + (yy-ty)**2)/(2*6**2))[..., None] * np.array([255,255,255], np.float32) * 2.5
        img += np.exp(-((xx-x0)**2 + (yy-ty)**2)/(2*22**2))[..., None] * col * 0.9
# truss lines
for ty in (int(h*0.08), int(h*0.30)):
    cv2.line(img, (0, ty-6), (w, ty-6), (14, 12, 14), 3, cv2.LINE_AA)
img = cv2.resize(img, (W, H), interpolation=cv2.INTER_CUBIC)
# crowd: hundreds of overlapping heads/shoulders, depth graded
crowd_layers = []
for depth, (y0, y1, sc, n, blur, tone) in enumerate([
    (0.74, 0.79, 0.45, 160, 1.4, 0.55), (0.77, 0.84, 0.65, 110, 1.0, 0.30),
    (0.82, 0.92, 0.95, 70, 0.7, 0.10), (0.90, 1.05, 1.5, 34, 0.5, 0.0)]):
    m = np.zeros((H, W), np.uint8)
    for k in range(n):
        x = int(rng.uniform(-40, W+40)); base = int(H*rng.uniform(y0, y1)); s = sc*rng.uniform(0.85, 1.2)
        hr = 15*s
        cv2.ellipse(m, (x, int(base-70*s)), (int(hr), int(hr*1.2)), rng.uniform(-10, 10), 0, 360, 255, -1, cv2.LINE_AA)
        cv2.ellipse(m, (x, int(base+30*s)), (int(42*s), int(80*s)), 0, 0, 360, 255, -1, cv2.LINE_AA)
        cv2.rectangle(m, (int(x-14*s), int(base-60*s)), (int(x+14*s), int(base-20*s)), 255, -1)
        if rng.random() < 0.28:
            side = rng.choice([-1, 1]); sx, sy = x + side*int(30*s), int(base-25*s)
            ex, ey = sx + side*int(rng.uniform(4, 22)*s), sy - int(rng.uniform(55, 80)*s)
            hx, hy = ex + int(rng.uniform(-14, 14)*s), ey - int(rng.uniform(50, 70)*s)
            cv2.line(m, (sx, sy), (ex, ey), 255, max(2, int(11*s)), cv2.LINE_AA)
            cv2.line(m, (ex, ey), (hx, hy), 255, max(2, int(9*s)), cv2.LINE_AA)
            cv2.ellipse(m, (hx, hy), (max(2, int(7*s)), max(3, int(10*s))), 0, 0, 360, 255, -1, cv2.LINE_AA)
            if rng.random() < 0.3:  # phone held up
                cv2.rectangle(m, (hx-int(8*s), hy-int(24*s)), (hx+int(8*s), hy-int(4*s)), 255, -1)
    m = cv2.GaussianBlur(m, (0, 0), blur).astype(np.float32)/255
    col = np.array([20, 24, 34], np.float32) * tone + np.array([6, 5, 6], np.float32)
    img = img*(1 - m[..., None]) + m[..., None]*(img*tone*0.35 + col)
# rim light: brighten just above silhouettes near backlight via bloom
bloom = cv2.GaussianBlur(np.clip(img - 200, 0, None), (0, 0), 25)
img += bloom * 0.8
img = 255*(1 - np.exp(-img/160))
vy, vx = np.mgrid[0:H, 0:W].astype(np.float32)
img *= (1 - 0.5*(((vx-W/2)/(W/1.25))**2 + ((vy-H*0.5)/(H/1.15))**2))[..., None]
img += rng.normal(0, 4.5, img.shape).astype(np.float32)
import sys, os; out_dir = sys.argv[1] if len(sys.argv) > 1 else "shots"; os.makedirs(out_dir, exist_ok=True)
cv2.imwrite(os.path.join(out_dir, "poster.jpg"), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
print("ok")
