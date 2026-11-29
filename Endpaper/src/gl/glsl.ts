// GLSL for the bath. `TRACE` carries the same backward maps as src/core/ops.ts (the reference),
// reading operations from a float texture laid out by packOp: three RGBA texels per operation.

export const OPS_TEX_WIDTH = 1024;

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const TRACE = /* glsl */ `
uniform highp sampler2D uOps;
uniform int uRounds;   // evaluations of the flow per stroke step: fewer while live, all for the exact pass

vec4 opTexel(int i) { return texelFetch(uOps, ivec2(i & 1023, i >> 10), 0); }

float combPull(float n, float s, float lam, float tines) {
  if (tines < 1.5) return exp(-abs(n) / lam);
  float q = exp(-s / lam);
  float j = clamp(floor(n / s), -1.0, tines - 1.0);
  float l = j >= 0.0 ? exp(-(n - j * s) / lam) * (1.0 - pow(q, j + 1.0)) / (1.0 - q) : 0.0;
  float r = j < tines - 1.0 ? exp(-((j + 1.0) * s - n) / lam) * (1.0 - pow(q, tines - 1.0 - j)) / (1.0 - q) : 0.0;
  return l + r;
}

vec2 strokeFlow(vec2 p, vec2 a, vec2 b, float lam, float strength, int tines, float spacing, float barAngle) {
  vec2 d = b - a;
  float len = length(d);
  if (len < 1e-9) return vec2(0.0);
  vec2 L = d / len;
  vec2 U = vec2(cos(barAngle), sin(barAngle));
  vec2 m = 0.5 * (a + b);
  float lam2 = lam * lam;
  float k0 = -0.5 * float(tines - 1);
  vec2 v = vec2(0.0);
  for (int k = 0; k < tines; ++k) {
    vec2 rho = p - (m + U * ((k0 + float(k)) * spacing));
    float q = lam2 / (lam2 + dot(rho, rho));
    float gp = -2.0 * q * q / lam2;
    float n = -L.y * rho.x + L.x * rho.y;
    v += L * q + vec2(rho.y, -rho.x) * (n * gp);
  }
  return v * (strength * len);
}

// An endless row of pins, summed in closed form: see rowFlow in src/core/ops.ts.
vec2 rowFlow(vec2 p, vec2 a, vec2 b, float lam, float strength, float s, float barAngle) {
  vec2 d = b - a;
  float len = length(d);
  if (len < 1e-9) return vec2(0.0);
  vec2 L = d / len;
  vec2 U = vec2(cos(barAngle), sin(barAngle));
  vec2 r = p - 0.5 * (a + b);
  float xi = dot(U, r);
  float eta = -U.y * r.x + U.x * r.y;
  float mu = -L.y * U.x + L.x * U.y;
  float nu = L.y * U.y + L.x * U.x;
  float k = 6.2831853 / s;
  float bb = sqrt(lam * lam + eta * eta);
  float beta = min(k * bb, 20.0);
  float e = exp(beta);
  float ch = 0.5 * (e + 1.0 / e);
  float sh = 0.5 * (e - 1.0 / e);
  float st = sin(k * xi), ct = cos(k * xi);
  float D = ch - ct;
  float D2 = D * D;
  float ps = 3.14159265 / s;
  float S0 = ps * sh / (bb * D);
  float S1xi = ps * k * (ct * ch - 1.0) / D2;
  float S1eta = -ps * k * (eta / bb) * st * sh / D2;
  float S0xi = -ps * k * sh * st / (bb * D2);
  float S0eta = ps * (eta / bb) * (k * (1.0 - ch * ct) / (bb * D2) - sh / (bb * bb * D));
  float c = strength * len * lam * lam;
  float psiXi = c * (mu * S1xi + nu * eta * S0xi);
  float psiEta = c * (mu * S1eta + nu * (S0 + eta * S0eta));
  vec2 g = psiXi * U + psiEta * vec2(-U.y, U.x);
  return vec2(g.y, -g.x);
}

vec2 noiseFlow(vec2 p, float amp, float scale, float seed) {
  vec2 v = vec2(0.0);
  for (int i = 0; i < 3; ++i) {
    float fi = float(i);
    float alpha = seed * 2.399963 + fi * 2.0943951;
    float f = (1.0 + 0.37 * fi) / scale;
    float phi = 6.2831853 * fract(seed * 0.6180339 * (fi + 1.0));
    float ca = cos(alpha), sa = sin(alpha);
    float c = cos(f * (p.x * ca + p.y * sa) + phi);
    v += vec2(c * sa, -c * ca);
  }
  return v * amp;
}

// Run every operation except drops backwards on p.
void unapplyFlow(int i, vec4 a, inout vec2 p) {
  int type = int(a.x + 0.5);
  vec4 b = opTexel(3 * i + 1);
  if (type == 1) {
    vec4 c = opTexel(3 * i + 2);
    vec2 L = vec2(cos(a.w), sin(a.w));
    vec2 r = p - a.yz;
    float n = -L.y * r.x + L.x * r.y;
    float f = b.x * combPull(n, b.z, b.y, b.w);
    if (c.x < 1.0e6) {
      float t = clamp((c.x - dot(L, r)) / c.y, 0.0, 1.0);
      f *= t * t * (3.0 - 2.0 * t);
    }
    p -= L * f;
  } else if (type == 2) {
    vec4 c = opTexel(3 * i + 2);
    vec2 pa = a.yz;
    vec2 pb = vec2(a.w, b.x);
    int tines = int(b.w + 0.5);
    vec2 v = strokeFlow(p, pa, pb, b.y, b.z, tines, c.x, c.y);
    for (int k = 1; k < uRounds; ++k) v = strokeFlow(p - 0.5 * v, pa, pb, b.y, b.z, tines, c.x, c.y);
    p -= v;
  } else if (type == 6) {
    vec4 c = opTexel(3 * i + 2);
    vec2 pa = a.yz;
    vec2 pb = vec2(a.w, b.x);
    vec2 v = rowFlow(p, pa, pb, b.y, b.z, b.w, c.x);
    for (int k = 1; k < uRounds; ++k) v = rowFlow(p - 0.5 * v, pa, pb, b.y, b.z, b.w, c.x);
    p -= v;
  } else if (type == 3) {
    vec2 v = p - a.yz;
    float th = a.w * exp(-abs(length(v) - b.y) / b.x);
    float cs = cos(th), sn = sin(th);
    p = a.yz + vec2(cs * v.x + sn * v.y, -sn * v.x + cs * v.y);
  } else if (type == 4) {
    vec2 v = noiseFlow(p, a.y, a.z, a.w);
    v = noiseFlow(p - 0.5 * v, a.y, a.z, a.w);
    p -= v;
  } else if (type == 5) {
    vec2 L = vec2(cos(a.y), sin(a.y));
    float n = -L.y * p.x + L.x * p.y;
    p -= L * (a.z * sin(6.2831853 * n / a.w + b.x));
  }
}

// Trace p back through operations [first, last). Returns true when it ends inside a drop;
// hit.x is then the ink index and hit.y the drop's tint. Otherwise p is where the point was
// before operation "first".
bool traceBack(inout vec2 p, int first, int last, out vec2 hit) {
  hit = vec2(255.0, 0.5);
  for (int i = last - 1; i >= first; --i) {
    vec4 a = opTexel(3 * i);
    if (a.x < 0.5) {
      vec2 v = p - a.yz;
      float d2 = dot(v, v);
      float r2 = a.w * a.w;
      if (d2 < r2) {
        hit = opTexel(3 * i + 1).xy;
        return true;
      }
      p = a.yz + v * sqrt(1.0 - r2 / d2);
    } else {
      unapplyFlow(i, a, p);
    }
  }
  return false;
}
`;

// Labels live in an RG8 texture: R is the ink index (255 bare), G the drop's tint.
export const LABELS = /* glsl */ `
uniform highp sampler2D uLabels;
uniform vec4 uWindow;   // tray-space rectangle the label texture covers: x0, y0, width, height

vec2 labelTexel(ivec2 q) {
  ivec2 size = textureSize(uLabels, 0);
  if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) return vec2(1.0, 0.5);
  return texelFetch(uLabels, q, 0).rg;
}

// The label at a point of the tray, with no new values invented: of the four texels round the
// point, the label that carries the most bilinear weight wins. Edges stay edges however often
// the texture is resampled.
vec2 labelAt(vec2 p) {
  vec2 size = vec2(textureSize(uLabels, 0));
  vec2 t = (p - uWindow.xy) / uWindow.zw * size - 0.5;
  ivec2 i = ivec2(floor(t));
  vec2 w = t - vec2(i);
  vec2 a = labelTexel(i), b = labelTexel(i + ivec2(1, 0)), c = labelTexel(i + ivec2(0, 1)), d = labelTexel(i + ivec2(1, 1));
  float wa = (1.0 - w.x) * (1.0 - w.y), wb = w.x * (1.0 - w.y), wc = (1.0 - w.x) * w.y, wd = w.x * w.y;
  float sa = wa + (b.r == a.r ? wb : 0.0) + (c.r == a.r ? wc : 0.0) + (d.r == a.r ? wd : 0.0);
  float sb = wb + (a.r == b.r ? wa : 0.0) + (c.r == b.r ? wc : 0.0) + (d.r == b.r ? wd : 0.0);
  float sc = wc + (a.r == c.r ? wa : 0.0) + (b.r == c.r ? wb : 0.0) + (d.r == c.r ? wd : 0.0);
  float sd = wd + (a.r == d.r ? wa : 0.0) + (b.r == d.r ? wb : 0.0) + (c.r == d.r ? wc : 0.0);
  vec2 best = a; float s = sa;
  if (sb > s) { best = b; s = sb; }
  if (sc > s) { best = c; s = sc; }
  if (sd > s) { best = d; }
  return best;
}
`;

// The print's own coordinates: where a point of the paper met the bath (the sheet may have been
// rocked as it was laid), and how much more thinly or thickly the colour lies there for it.
export const LAY = /* glsl */ `
uniform vec4 uLay;      // amplitude, wavelength, angle, 1 when the sheet was rocked
uniform float uSheetW;

// s is a point of the print, face up. Returns the point of the bath it took its colour from;
// gamma is the stretch of the paper over the bath there (1 when laid still).
vec2 printToBath(vec2 s, out float gamma) {
  vec2 q = s;
  gamma = 1.0;
  if (uLay.w > 0.5) {
    vec2 L = vec2(cos(uLay.z), sin(uLay.z));
    float ph = 6.2831853 * dot(s, L) / uLay.y;
    q = s + L * (0.5 * uLay.x * sin(ph));
    gamma = 1.0 + (3.14159265 * uLay.x / uLay.y) * cos(ph);
  }
  // Turned face up, the sheet shows the bath's left on its right.
  return vec2(uSheetW - q.x, q.y);
}
`;

// Writes labels: either every operation from the first (exact), or the operations since the
// last bake on top of the labels already baked.
export const FRAG_LABELS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;
uniform vec4 uTarget;    // rectangle this draw covers: of the tray, or of the print
uniform int uFirst;
uniform int uLast;
uniform bool uFromLabels;
uniform bool uPrint;     // uTarget is in the print's coordinates
${TRACE}
${LABELS}
${LAY}
void main() {
  vec2 p = uTarget.xy + vUv * uTarget.zw;
  if (uPrint) { float g; p = printToBath(p, g); }
  vec2 hit;
  if (traceBack(p, uFirst, uLast, hit)) {
    outColor = vec4(hit.x / 255.0, hit.y, 0.0, 1.0);
  } else if (uFromLabels) {
    outColor = vec4(labelAt(p), 0.0, 1.0);
  } else {
    outColor = vec4(1.0, 0.5, 0.0, 1.0);
  }
}`;

// How colour sits on the bath and on the paper. Shared by the screen and by exports.
export const FINISH = /* glsl */ `
uniform vec3 uInk[16];      // linear RGB
uniform vec3 uPaper;        // linear RGB
uniform vec3 uSize;         // the bare bath, linear RGB

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; ++i) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// Colour floating on the bath: wet, saturated, the size showing through thin films.
vec3 bathColour(vec2 label) {
  int ink = int(label.x * 255.0 + 0.5);
  if (ink > 15) return uSize;
  float body = 0.955 + 0.045 * label.y;
  return mix(uSize, uInk[ink], body);
}

// Colour taken up by the paper: p in sheet units, grain is 0 for flat colour, 1 for paper.
vec3 paperColour(vec2 label, vec2 p, float grain) {
  int ink = int(label.x * 255.0 + 0.5);
  // Fibres: long faint streaks plus a fine tooth.
  float fibre = fbm(p * vec2(38.0, 190.0)) * 0.6 + fbm(p * 420.0) * 0.4;
  vec3 sheet = uPaper * (1.0 - grain * 0.035 * (fibre - 0.5) * 2.0);
  if (ink > 15) return sheet;
  // Pigment lies unevenly: each drop a little denser or thinner, mottled within, and it
  // settles into the tooth of the paper.
  float mottle = fbm(p * 26.0 + label.y * 31.0);
  float density = 0.93 + 0.05 * label.y + grain * (0.06 * (mottle - 0.5) - 0.04 * (fibre - 0.5));
  return mix(sheet, uInk[ink], clamp(density, 0.0, 1.0));
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;

// The bench as the visitor sees it: the tray, the bath with whatever is being done to it, the
// sheet being laid and lifted, and the finished print.
export const FRAG_BENCH = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;
uniform vec2 uResolution;   // canvas size in px
uniform vec3 uView;         // px of the sheet's origin (x, y from the top), px per unit
uniform vec2 uSheet;        // sheet width and height
uniform float uMargin;      // tray margin beyond the sheet
uniform int uFirst;         // operations not yet baked: [uFirst, uLast)
uniform int uLast;
uniform float uTime;
uniform vec4 uRipple[8];    // x, y, start time, strength
uniform vec3 uBench;        // bench colour, linear
uniform float uLay;         // 0..1: the sheet's contact line crossing the bath
uniform float uGhost;       // 0..1: how much colour is left on the bath after the print
uniform float uDim;         // 0..1: darkens the bath behind the print
uniform vec4 uTool;         // a tool's shadow: x, y, radius, strength
${TRACE}
${LABELS}
${FINISH}

float sdBox(vec2 p, vec2 c, vec2 halfSize, float r) {
  vec2 q = abs(p - c) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Height of the water surface: rings spreading from where things touched it.
float surface(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 8; ++i) {
    vec4 r = uRipple[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 4.0) continue;
    float d = length(p - r.xy);
    float front = 0.02 + age * 0.26;
    float x = (d - front) / 0.024;
    // The ring rises as it leaves the point of contact, then dies away as it spreads.
    h += r.w * exp(-x * x * 0.5) * cos(x * 1.8) * smoothstep(0.0, 0.25, age) * exp(-age * 1.5) / (1.0 + 5.0 * front);
  }
  return h;
}

vec3 bathAt(vec2 p, float px) {
  vec2 q = p;
  vec2 label = vec2(1.0, 0.5);
  float edge = 0.0;
  vec3 edgeColour = vec3(0.0);
  // The newest drops are still spreading and are not baked: soften their rims here.
  bool done = false;
  for (int i = uLast - 1; i >= uFirst; --i) {
    vec4 a = opTexel(3 * i);
    if (a.x < 0.5) {
      vec2 v = q - a.yz;
      float d = length(v);
      float e = (a.w - d) / px;
      if (e > 0.5) { label = opTexel(3 * i + 1).xy; label.x /= 255.0; done = true; break; }
      if (e > -0.5 && edge == 0.0) {
        vec2 l = opTexel(3 * i + 1).xy; l.x /= 255.0;
        edge = e + 0.5;
        edgeColour = bathColour(l);
      }
      float dd = max(d, a.w * 1.0005 + 1e-7);
      q = a.yz + (v / max(d, 1e-9)) * sqrt(max(dd * dd - a.w * a.w, 0.0));
    } else {
      unapplyFlow(i, a, q);
    }
  }
  vec3 col;
  if (done) {
    col = bathColour(label);
  } else {
    // Blend the colours of the four baked texels round the point.
    vec2 size = vec2(textureSize(uLabels, 0));
    vec2 t = (q - uWindow.xy) / uWindow.zw * size - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 w = t - vec2(i);
    // Sharpen the blend when texels are larger than screen pixels.
    float texelPx = uWindow.z / size.x / px;
    w = clamp((w - 0.5) * max(texelPx, 1.0) + 0.5, 0.0, 1.0);
    col = mix(mix(bathColour(labelTexel(i)), bathColour(labelTexel(i + ivec2(1, 0))), w.x),
              mix(bathColour(labelTexel(i + ivec2(0, 1))), bathColour(labelTexel(i + ivec2(1, 1))), w.x), w.y);
  }
  return mix(col, edgeColour, edge);
}

void main() {
  vec2 frag = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
  float px = 1.0 / uView.z;
  vec2 p = (frag - uView.xy) * px;

  vec2 trayC = 0.5 * uSheet;
  vec2 trayHalf = 0.5 * uSheet + uMargin;
  float rim = 0.028;
  float dTray = sdBox(p, trayC, trayHalf, 0.012);
  float dOuter = sdBox(p, trayC, trayHalf + rim, 0.02);

  // The bench, with the tray's shadow on it.
  float shade = 1.0 - smoothstep(0.0, 0.16, sdBox(p - vec2(0.012, 0.022), trayC, trayHalf + rim, 0.02));
  float wood = fbm(p * vec2(3.0, 40.0)) - 0.5;
  vec3 col = uBench * (1.0 + 0.10 * wood) * (1.0 - 0.38 * shade);

  if (dOuter < 0.0) {
    // The rim of the tray: a light wooden frame, lit from the upper left.
    vec2 g = normalize(p - trayC + 1e-5);
    float lit = 0.5 + 0.5 * dot(normalize(vec2(-0.6, -0.8)), -g);
    vec3 frame = vec3(0.33, 0.24, 0.16) * (0.75 + 0.5 * lit) * (0.92 + 0.16 * fbm(p * vec2(60.0, 6.0)));
    col = mix(col, frame * (1.0 - 0.6 * uDim), smoothstep(0.0, 1.5 * px, -dOuter));
  }

  if (dTray < 0.0) {
    // The bath. Ripples bend what is seen through the surface a little and catch the light.
    float e = 0.004;
    float h0 = surface(p);
    vec2 slope = vec2(surface(p + vec2(e, 0.0)) - h0, surface(p + vec2(0.0, e)) - h0) / e;
    slope = clamp(slope, vec2(-1.5), vec2(1.5));
    vec2 ps = p + slope * 0.0005;
    vec3 bath = bathAt(ps, px);
    bath = mix(uSize, bath, uGhost);
    // Shadow of the tray wall on the water, upper and left sides.
    float wall = (1.0 - smoothstep(0.0, 0.03, -dTray)) * (0.5 + 0.5 * dot(normalize(p - trayC + 1e-5), normalize(vec2(-0.6, -0.8))));
    bath *= 1.0 - 0.22 * wall;
    // A broad window light lying across the surface, broken by the ripples.
    vec2 n = slope * 0.02;
    float band = (p.x * 0.55 + p.y * 0.83 - 0.25 * (uSheet.x + uSheet.y)) + (n.x + n.y) * 6.0;
    float window = exp(-band * band * 7.0);
    bath += vec3(1.0, 0.98, 0.94) * (0.045 * window + 0.16 * smoothstep(0.3, 1.5, (n.x + n.y) * -9.0));
    // A tool's shadow.
    float ts = uTool.w * (1.0 - smoothstep(uTool.z * 0.3, uTool.z, length(p - uTool.xy - vec2(0.01, 0.014))));
    bath *= 1.0 - 0.25 * ts;
    bath *= 1.0 - 0.45 * uDim;
    col = mix(col, bath, smoothstep(0.0, 1.5 * px, -dTray));

    // Where the sheet will lie.
    float dSheet = sdBox(p, 0.5 * uSheet, 0.5 * uSheet, 0.0);
    float mark = (1.0 - smoothstep(0.0, 1.5 * px, abs(dSheet))) * step(0.5, fract((p.x + p.y) * 22.0));
    col = mix(col, vec3(1.0), 0.22 * mark * (1.0 - uDim) * (1.0 - step(0.001, uLay)));

    // The sheet going down: its back, white, from the left edge to the contact line.
    if (uLay > 0.0 && dSheet < 0.0) {
      float line = uLay * (uSheet.x + 0.06) - 0.03;
      float lift = smoothstep(line - 0.02, line + 0.06, p.x);
      if (p.x < line + 0.06) {
        float fibre = fbm(p * vec2(38.0, 190.0));
        vec3 back = uPaper * (0.97 + 0.03 * fibre) * (1.0 - 0.10 * lift);
        // The colour ghosts through the wet paper where it has touched.
        vec3 through = bathAt(p, px);
        back = mix(back, through, 0.10 * (1.0 - lift));
        col = mix(col, back, 1.0 - smoothstep(line + 0.05, line + 0.06, p.x));
      }
      col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.09, p.x - line - 0.06)) * step(line + 0.06, p.x);
    }
  }
  outColor = vec4(toSrgb(col), 1.0);
}`;

// The print itself, exact: every sample traced back through every operation. Used for the
// picture shown after the sheet is lifted, for thumbnails and for exported pictures.
export const FRAG_PRINT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;
uniform vec4 uTarget;      // sheet-space rectangle this draw covers (x0, y0, w, h), y down
uniform vec2 uPixel;       // size of one output pixel in sheet units
uniform int uLast;
uniform int uSamples;      // samples per axis
uniform float uGrain;      // 0 flat colour, 1 paper
uniform bool uFromLabels;  // quick: read the baked labels instead of tracing every operation
uniform int uFirst;
${TRACE}
${LABELS}
${FINISH}
${LAY}
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
void main() {
  vec2 base = uTarget.xy + vec2(vUv.x, 1.0 - vUv.y) * uTarget.zw;
  vec3 sum = vec3(0.0);
  for (int sy = 0; sy < uSamples; ++sy) {
    for (int sx = 0; sx < uSamples; ++sx) {
      vec2 o = (vec2(float(sx), float(sy)) + 0.5) / float(uSamples) - 0.5;
      vec2 s = base + o * uPixel;
      float gamma;
      vec2 p = printToBath(s, gamma);
      vec2 hit;
      vec2 label;
      if (traceBack(p, uFirst, uLast, hit)) label = vec2(hit.x / 255.0, hit.y);
      else if (uFromLabels) label = labelAt(p);
      else label = vec2(1.0, 0.5);
      vec3 c = paperColour(label, s, uGrain);
      // Where the paper was stretched over the bath the pigment lies thinner and prints paler;
      // where it was squeezed, darker (Jaffer 2019): colour c becomes 1 - (1 - c)^gamma.
      // Bare paper carries no pigment to thin or thicken.
      if (uLay.w > 0.5 && label.x * 255.0 < 15.5) c = toLinear(1.0 - pow(1.0 - toSrgb(c), vec3(gamma)));
      sum += c;
    }
  }
  outColor = vec4(toSrgb(sum / float(uSamples * uSamples)), 1.0);
}`;

// Shows a finished print (a texture) lying on the bench: lifted, turned over and set down.
export const FRAG_SHEET = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPrint;
uniform vec2 uResolution;
uniform vec4 uRect;        // where the sheet lies, px: centre x, centre y, half width, half height
uniform float uTurn;       // 0 back showing, 1 face showing; the sheet turns about its vertical axis
uniform float uLift;       // 0 on the bench, 1 held up: bigger shadow
uniform vec3 uPaperS;      // paper colour, sRGB
uniform float uAlpha;
void main() {
  vec2 frag = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
  float c = cos(3.14159265 * uTurn);
  float squash = max(abs(c), 0.02);
  vec2 q = (frag - uRect.xy) / vec2(uRect.z * squash, uRect.w);
  // The edge nearer the eye looks taller while the sheet is edge on.
  float persp = 1.0 + 0.10 * q.x * sin(3.14159265 * uTurn);
  q.y /= persp;
  // Shadow, cast down and to the right, softer the higher the sheet is held.
  vec2 sq = (frag - uRect.xy - vec2(10.0, 16.0) * (0.4 + uLift * 1.6)) / vec2(uRect.z * squash, uRect.w);
  float blur = 0.03 + 0.10 * uLift;
  float sh = (1.0 - smoothstep(1.0 - blur, 1.0 + blur, abs(sq.x))) * (1.0 - smoothstep(1.0 - blur, 1.0 + blur, abs(sq.y)));
  vec4 col = vec4(0.0, 0.0, 0.0, 0.42 * sh * uAlpha);
  if (abs(q.x) < 1.0 && abs(q.y) < 1.0) {
    vec2 uv = q * 0.5 + 0.5;
    vec3 face;
    if (c < 0.0) {
      face = texture(uPrint, vec2(uv.x, 1.0 - uv.y)).rgb;
    } else {
      face = uPaperS * 0.985;
    }
    // Light falls off as the sheet turns away.
    face *= 0.72 + 0.28 * abs(c);
    float aa = (1.0 - smoothstep(1.0 - 2.0 / uRect.w, 1.0, abs(q.y))) * (1.0 - smoothstep(1.0 - 2.0 / max(uRect.z * squash, 1.0), 1.0, abs(q.x)));
    col = mix(col, vec4(face, 1.0), aa * uAlpha);
  }
  outColor = vec4(col.rgb * col.a, col.a);
}`;
