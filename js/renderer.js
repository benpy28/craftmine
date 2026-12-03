// WebGL2 renderer: chunks, water, entities, sky, selection box.
import { CHUNK } from './blocks.js';

export const mat4 = {
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  },
  multiply(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  },
  identity() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  translate(x, y, z) { const m = mat4.identity(); m[12] = x; m[13] = y; m[14] = z; return m; },
  rotX(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  rotY(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rotZ(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  scale(x, y, z) { const m = mat4.identity(); m[0] = x; m[5] = y; m[10] = z; return m; },
};

const WORLD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec2 a_uv;
layout(location=2) in vec4 a_light;
uniform mat4 u_proj, u_view, u_model;
uniform float u_daylight;
uniform vec3 u_camPos;
uniform float u_bright; // global gamma boost
out vec2 v_uv;
out vec3 v_col;
out float v_dist;
float curve(float l){ return pow(0.8, (1.0 - l) * 15.0); }
void main(){
  vec4 wp = u_model * vec4(a_pos, 1.0);
  gl_Position = u_proj * u_view * wp;
  v_uv = a_uv;
  float sky = a_light.x / 240.0;
  float blk = a_light.y / 240.0;
  float shade = a_light.z / 255.0;
  float s = curve(sky) * u_daylight;
  float b = curve(blk);
  vec3 c = max(vec3(s), vec3(b, b * 0.88, b * 0.7));
  c = max(c, vec3(0.035 + u_bright));
  v_col = c * shade;
  v_dist = length(wp.xyz - u_camPos);
}`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_col;
in float v_dist;
uniform sampler2D u_tex;
uniform vec3 u_fogColor;
uniform float u_fogNear, u_fogFar;
uniform float u_alpha;
uniform vec4 u_tint;
out vec4 o;
void main(){
  vec4 t = texture(u_tex, v_uv);
  if (t.a < 0.1) discard;
  vec3 c = t.rgb * v_col * u_tint.rgb;
  float f = clamp((v_dist - u_fogNear) / (u_fogFar - u_fogNear), 0.0, 1.0);
  c = mix(c, u_fogColor, f);
  o = vec4(c, t.a * u_alpha * u_tint.a);
}`;

const LINE_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
uniform mat4 u_proj, u_view;
void main(){ gl_Position = u_proj * u_view * vec4(a_pos,1.0); }`;
const LINE_FS = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 o;
void main(){ o = u_color; }`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.world = program(gl, WORLD_VS, WORLD_FS);
    this.line = program(gl, LINE_VS, LINE_FS);
    this.indexQuads = 0;
    this.ibo = gl.createBuffer();
    this.ensureIndices(1 << 16);
    this.dyn = this.makeVAO();
    this.lineVAO = gl.createVertexArray();
    this.lineVBO = gl.createBuffer();
    gl.bindVertexArray(this.lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    this.fov = 70;
    this.stats = { chunks: 0, quads: 0 };
  }

  ensureIndices(quads) {
    if (quads <= this.indexQuads) return;
    let n = Math.max(this.indexQuads * 2, quads, 1024);
    const idx = new Uint32Array(n * 6);
    for (let q = 0; q < n; q++) {
      const v = q * 4, o = q * 6;
      idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    }
    const gl = this.gl;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.indexQuads = n;
    // rebind on all existing VAOs is handled because each VAO binds ibo at creation; recreate binding
    if (this._vaos) for (const v of this._vaos) { gl.bindVertexArray(v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); }
    gl.bindVertexArray(null);
  }

  makeVAO() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 20, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 20, 16);
    gl.bindVertexArray(null);
    if (!this._vaos) this._vaos = new Set();
    this._vaos.add(vao);
    return { vao, vbo, quads: 0 };
  }

  freeVAO(m) {
    if (!m) return;
    const gl = this.gl;
    gl.deleteBuffer(m.vbo); gl.deleteVertexArray(m.vao);
    this._vaos.delete(m.vao);
  }

  upload(m, data, quads) {
    const gl = this.gl;
    this.ensureIndices(quads);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    m.quads = quads;
  }

  setChunkMesh(chunk, mesh) {
    if (!chunk.mesh) chunk.mesh = { opaque: null, water: null };
    const cm = chunk.mesh;
    for (const kind of ['opaque', 'water']) {
      const data = mesh[kind];
      if (data) {
        if (!cm[kind]) cm[kind] = this.makeVAO();
        this.upload(cm[kind], data, mesh[kind + 'Quads']);
      } else if (cm[kind]) { this.freeVAO(cm[kind]); cm[kind] = null; }
    }
  }

  freeChunk(chunk) {
    if (!chunk.mesh) return;
    this.freeVAO(chunk.mesh.opaque); this.freeVAO(chunk.mesh.water);
    chunk.mesh = null;
  }

  setTextures(atlasCanvas, iconCanvas) {
    const gl = this.gl;
    const mk = (img) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.atlasTex = mk(atlasCanvas);
    this.iconTex = mk(iconCanvas);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr), h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  // frustum planes from view-projection matrix
  static planes(m) {
    const p = [];
    const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
    const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
    const add = (a, b, s) => p.push([a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2], a[3] + s * b[3]]);
    add(r3, r0, 1); add(r3, r0, -1); add(r3, r1, 1); add(r3, r1, -1); add(r3, r2, 1); add(r3, r2, -1);
    return p;
  }
  static boxVisible(planes, x0, y0, z0, x1, y1, z1) {
    for (const pl of planes) {
      const x = pl[0] > 0 ? x1 : x0, y = pl[1] > 0 ? y1 : y0, z = pl[2] > 0 ? z1 : z0;
      if (pl[0] * x + pl[1] * y + pl[2] * z + pl[3] < 0) return false;
    }
    return true;
  }

  beginFrame(cam, env) {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const sc = env.skyColor;
    gl.clearColor(sc[0], sc[1], sc[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = this.canvas.width / this.canvas.height;
    this.proj = mat4.perspective(cam.fov * Math.PI / 180, aspect, 0.05, 1000);
    this.view = mat4.multiply(mat4.rotX(-cam.pitch), mat4.multiply(mat4.rotY(-cam.yaw), mat4.translate(-cam.x, -cam.y, -cam.z)));
    this.viewRot = mat4.multiply(mat4.rotX(-cam.pitch), mat4.rotY(-cam.yaw));
    this.vp = mat4.multiply(this.proj, this.view);
    this.frustum = Renderer.planes(this.vp);
    this.cam = cam; this.env = env;
    const w = this.world;
    gl.useProgram(w.p);
    gl.uniformMatrix4fv(w.u.u_proj, false, this.proj);
    gl.uniformMatrix4fv(w.u.u_view, false, this.view);
    gl.uniformMatrix4fv(w.u.u_model, false, mat4.identity());
    gl.uniform1f(w.u.u_daylight, env.daylight);
    gl.uniform3f(w.u.u_camPos, cam.x, cam.y, cam.z);
    gl.uniform3fv(w.u.u_fogColor, env.fogColor);
    gl.uniform1f(w.u.u_fogNear, env.fogNear);
    gl.uniform1f(w.u.u_fogFar, env.fogFar);
    gl.uniform1f(w.u.u_alpha, 1);
    gl.uniform4f(w.u.u_tint, 1, 1, 1, 1);
    gl.uniform1f(w.u.u_bright, env.brightness || 0);
    gl.uniform1i(w.u.u_tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
  }

  drawSky(env) {
    // sun and moon quads, rendered relative to camera without depth
    const gl = this.gl, w = this.world;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(w.u.u_view, false, this.viewRot);
    gl.uniform1f(w.u.u_fogNear, 1e6); gl.uniform1f(w.u.u_fogFar, 2e6);
    gl.uniform3f(w.u.u_camPos, 0, 0, 0);
    gl.uniform1f(w.u.u_daylight, 1);
    const b = this.dynBuilder();
    const ang = env.sunAngle;
    const quad = (dirSign, tile, size) => {
      // place on circle in the x/y plane
      const cx = Math.cos(ang) * 100 * dirSign, cy = Math.sin(ang) * 100 * dirSign;
      // tangent vectors
      const tx = -Math.sin(ang) * size, ty = Math.cos(ang) * size;
      const u0 = (tile % 16) / 16, v0 = Math.floor(tile / 16) / 16, s = 1 / 16;
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [a, c] of pts) {
        b.vert(cx + tx * a, cy + ty * a, size * c, u0 + (a > 0 ? s : 0), v0 + (c > 0 ? 0 : s), 240, 0, 255);
      }
    };
    quad(1, env.sunTile, 12);
    quad(-1, env.moonTile, 9);
    this.drawDyn(b);
    // clouds
    gl.uniformMatrix4fv(w.u.u_view, false, this.view);
    gl.uniform3f(w.u.u_camPos, this.cam.x, this.cam.y, this.cam.z);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(w.u.u_fogNear, env.fogFar * 1.2); gl.uniform1f(w.u.u_fogFar, env.fogFar * 3.2);
    gl.uniform1f(w.u.u_daylight, env.daylight);
    gl.uniform1f(w.u.u_alpha, 0.8);
    if (env.clouds && env.clouds.n) this.drawDyn(env.clouds);
    gl.uniform1f(w.u.u_alpha, 1);
    gl.uniform1f(w.u.u_daylight, env.daylight);
    gl.uniform1f(w.u.u_fogNear, env.fogNear); gl.uniform1f(w.u.u_fogFar, env.fogFar);
    gl.disable(gl.BLEND);
  }

  drawChunks(chunks, cam) {
    const gl = this.gl, w = this.world;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);
    let n = 0, q = 0;
    const visible = [];
    for (const c of chunks) {
      if (!c.mesh) continue;
      const x0 = c.cx * CHUNK, z0 = c.cz * CHUNK;
      if (!Renderer.boxVisible(this.frustum, x0, 0, z0, x0 + CHUNK, c.maxY + 2, z0 + CHUNK)) continue;
      visible.push(c);
      const m = c.mesh.opaque;
      if (!m) continue;
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
      n++; q += m.quads;
    }
    this.stats.chunks = n; this.stats.quads = q;
    this.visible = visible;
    gl.bindVertexArray(null);
  }

  drawWater(cam) {
    const gl = this.gl, w = this.world;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.uniform1f(w.u.u_alpha, 0.72);
    const list = this.visible.filter(c => c.mesh && c.mesh.water);
    list.sort((a, b) => {
      const da = (a.cx * 16 + 8 - cam.x) ** 2 + (a.cz * 16 + 8 - cam.z) ** 2;
      const db = (b.cx * 16 + 8 - cam.x) ** 2 + (b.cz * 16 + 8 - cam.z) ** 2;
      return db - da;
    });
    for (const c of list) {
      const m = c.mesh.water;
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
    gl.uniform1f(w.u.u_alpha, 1);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  // dynamic geometry helper (entities, items, crack overlay)
  dynBuilder() {
    if (!this._dynB) this._dynB = new DynBuilder();
    this._dynB.reset();
    return this._dynB;
  }

  drawDyn(b, tex = null, blend = false) {
    if (!b.n) return;
    const gl = this.gl;
    if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
    this.ensureIndices(b.n >> 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, b.buf.subarray(0, b.n * 5), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(this.dyn.vao);
    if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawElements(gl.TRIANGLES, (b.n >> 2) * 6, gl.UNSIGNED_INT, 0);
    if (blend) gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    if (tex) gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
  }

  drawBoxLines(x0, y0, z0, x1, y1, z1, color) {
    const gl = this.gl, l = this.line;
    const e = 0.002;
    x0 -= e; y0 -= e; z0 -= e; x1 += e; y1 += e; z1 += e;
    const v = new Float32Array([
      x0, y0, z0, x1, y0, z0, x1, y0, z0, x1, y0, z1, x1, y0, z1, x0, y0, z1, x0, y0, z1, x0, y0, z0,
      x0, y1, z0, x1, y1, z0, x1, y1, z0, x1, y1, z1, x1, y1, z1, x0, y1, z1, x0, y1, z1, x0, y1, z0,
      x0, y0, z0, x0, y1, z0, x1, y0, z0, x1, y1, z0, x1, y0, z1, x1, y1, z1, x0, y0, z1, x0, y1, z1,
    ]);
    gl.useProgram(l.p);
    gl.uniformMatrix4fv(l.u.u_proj, false, this.proj);
    gl.uniformMatrix4fv(l.u.u_view, false, this.view);
    gl.uniform4fv(l.u.u_color, color);
    gl.bindVertexArray(this.lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, 24);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.useProgram(this.world.p);
  }
}

// Same vertex layout as chunk meshes, Float32 + Uint32 views.
export class DynBuilder {
  constructor() {
    this.ab = new ArrayBuffer(20 * 8192);
    this.buf = new Float32Array(this.ab);
    this.u = new Uint32Array(this.ab);
    this.n = 0;
  }
  reset() { this.n = 0; }
  vert(x, y, z, u, v, sky, blk, shade) {
    if ((this.n + 1) * 5 > this.buf.length) {
      const nb = new ArrayBuffer(this.ab.byteLength * 2);
      new Uint8Array(nb).set(new Uint8Array(this.ab));
      this.ab = nb; this.buf = new Float32Array(nb); this.u = new Uint32Array(nb);
    }
    const o = this.n * 5;
    this.buf[o] = x; this.buf[o + 1] = y; this.buf[o + 2] = z;
    this.u[o + 3] = (Math.round(Math.min(1, Math.max(0, u)) * 65535) & 0xffff) | ((Math.round(Math.min(1, Math.max(0, v)) * 65535) & 0xffff) << 16);
    this.u[o + 4] = (sky & 255) | ((blk & 255) << 8) | ((shade & 255) << 16);
    this.n++;
  }
}
