// x = exterior estimate or signed bound in world units.
// yzw = short orbit, plane proximity and iteration/cut feature, each in [0,1].
// The color channels do not enter the distance calculation.
vec4 ndBulb(vec3 p) {
    float n = uParams.x;
    vec3 v = p;
    float r = length(v), dr = 1.0;
    vec2 trap = vec2(1.0);
    int k = 0;
    for (int i = 0; i < 24; ++i) {
        if (i >= int(uParams.y) || r > 4.0) break;
        trap = min(trap, vec2(r, abs(v.y) * 2.0));
        // Polar axis +Y. The azimuth at the poles is immaterial.
        float theta = n * atan(length(v.xz), abs(v.y) < 1e-15 ? 1e-15 : v.y);
        float phi = n * atan(v.z, abs(v.x) < 1e-15 ? 1e-15 : v.x) + uParams.z;
        float m = pow(r, n - 1.0);
        dr = min(1e25, n * m * dr + 1.0);
        float st = sin(theta);
        v = p + (r * m) * vec3(st * cos(phi), cos(theta), st * sin(phi));
        r = length(v);
        ++k;
    }
    return vec4(0.5 * r * log(max(r, 1e-12)) / dr, trap, float(k) / uParams.y);
}

vec4 ndBox(vec3 p) {
    float s = uParams.x;
    // Map the axial two-cycle (a, -2) to a world half-width of 0.84.
    float unit = 2.0 * (s + 1.0) / ((s - 1.0) * 0.84);
    vec3 c = p * unit, v = c;
    float dr = 1.0, rr = uParams.z * uParams.z;
    vec2 trap = vec2(1.0);
    int k = 0;
    for (int i = 0; i < 24; ++i) {
        if (i >= int(uParams.y) || dot(v,v) > 4096.0) break;
        v = 2.0 * clamp(v, -1.0, 1.0) - v;
        float r2 = dot(v, v);
        trap = min(trap, vec2(0.32 * r2, abs(v.y)));
        float m = s / clamp(r2, rr, 1.0);
        dr = min(1e30, dr * m + 1.0);
        v = m * v + c;
        ++k;
    }
    return vec4((length(v) - 8.0) / (dr * unit), trap, float(k) / uParams.y);
}

vec4 ndJulia(vec3 p) {
    vec4 q = vec4(p, 0.0);
    vec4 c = vec4(uParams.x, uParams.z, 0.18, 0.14);
    float r = length(q), dr = 1.0;
    vec2 trap = vec2(1.0);
    int k = 0;
    for (int i = 0; i < 24; ++i) {
        if (i >= int(uParams.y) || r > 4.0) break;
        trap = min(trap, vec2(r, abs(q.x) * 2.0));
        dr = max(1.0, 2.0 * r * dr);
        q = vec4(q.x*q.x - dot(q.yzw, q.yzw), 2.0*q.x*q.yzw) + c;
        r = length(q);
        ++k;
    }
    return vec4(0.5 * r * log(max(r, 1e-12)) / dr, trap, float(k) / uParams.y);
}

vec4 ndSponge(vec3 p) {
    float angle = uParams.y * p.y;
    float sn = sin(angle), cs = cos(angle);
    p.xz = mat2(cs, sn, -sn, cs) * p.xz;
    float size = 0.84, bevel = uParams.z;
    vec3 edge = abs(p) - (size - bevel);
    float d = length(max(edge, 0.0)) + min(max(edge.x, max(edge.y, edge.z)), 0.0) - bevel;
    vec3 trap = vec3(1.0, abs(p.y) / size, 0.0);
    for (int i = 0; i < 7; ++i) {
        if (i >= int(uParams.x)) break;
        vec3 t = abs(mod(p + size, 2.0 * size) - size);
        size *= 1.0 / 3.0;
        // The nearest of the three orthogonal square tunnels uses
        // the two smallest absolute coordinates in this parent cell.
        float a = min(t.x, min(t.y, t.z));
        float b = max(min(t.x, t.y), min(t.z, max(t.x, t.y)));
        float fillet = min(bevel, 0.75 * size);
        vec2 square = vec2(a, b) - (size - fillet);
        float cut = fillet - min(square.y, 0.0) - length(max(square, 0.0));
        if (cut > d) trap.z = float(i + 1) / uParams.x;
        d = max(d, cut);
        trap.x = min(trap.x, abs(b / size - 1.0));
    }
    return vec4(d / (1.0 + 1.3 * abs(uParams.y)), min(trap, 1.0));
}

vec4 field(vec3 p) {
    if (uKind == 0) return ndBulb(p);
    if (uKind == 1) return ndBox(p);
    if (uKind == 2) return ndJulia(p);
    return ndSponge(p);
}
