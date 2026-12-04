// Entity physics, mobs, projectiles, XP orbs, lit TNT, particles and dropped items.
import { B, BLOCKS, SOLID, SHAPED, I, HEIGHT, collisionBoxes, armorId } from './blocks.js';
import { TILE, ATLAS_TILES, iconIndex, ICON_COLS } from './textures.js';

export const GRAVITY = 28;
const FULLBOX = [0, 0, 0, 1, 1, 1];

// ---------------- Collision ----------------
export function boxesIn(world, x0, y0, z0, x1, y1, z1, out = []) {
  out.length = 0;
  for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++) {
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        if (y < 0) { out.push([x, y, z, x + 1, y + 1, z + 1]); continue; }
        if (y >= HEIGHT) continue;
        if (!world.isLoaded(x, z)) { out.push([x, y, z, x + 1, y + 1, z + 1]); continue; }
        const id = world.getBlock(x, y, z);
        if (!SOLID[id]) continue;
        const bx = SHAPED[id] ? collisionBoxes(id, world.getMeta(x, y, z), world.nbFn(x, y, z)) : null;
        if (!bx) { out.push([x, y, z, x + 1, y + 1, z + 1]); continue; }
        for (const b of bx) out.push([x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]]);
      }
    }
  }
  return out;
}
const scratch = [];
export function collide(world, x0, y0, z0, x1, y1, z1) {
  const bs = boxesIn(world, x0, y0, z0, x1, y1, z1, scratch);
  for (const b of bs) if (x1 > b[0] && x0 < b[3] && y1 > b[1] && y0 < b[4] && z1 > b[2] && z0 < b[5]) return true;
  return false;
}
function clip(bs, a, axis, d) {
  const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
  for (const b of bs) {
    if (a[o1 + 3] <= b[o1] || a[o1] >= b[o1 + 3] || a[o2 + 3] <= b[o2] || a[o2] >= b[o2 + 3]) continue;
    if (d > 0 && a[axis + 3] <= b[axis] + 1e-7) { const m = b[axis] - a[axis + 3]; if (m < d) d = Math.max(0, m); }
    else if (d < 0 && a[axis] >= b[axis + 3] - 1e-7) { const m = b[axis + 3] - a[axis]; if (m > d) d = Math.min(0, m); }
  }
  return d;
}
function sweep(bs, a, dx, dy, dz) {
  const ady = clip(bs, a, 1, dy); a[1] += ady; a[4] += ady;
  const adx = clip(bs, a, 0, dx); a[0] += adx; a[3] += adx;
  const adz = clip(bs, a, 2, dz); a[2] += adz; a[5] += adz;
  return [adx, ady, adz];
}

// Move an entity by its velocity, with step-up and block effects.
export function moveEntity(world, e, dt) {
  const hw = e.w / 2;
  let dx = e.vx * dt, dy = e.vy * dt, dz = e.vz * dt;
  if (e.inWeb) { dx *= 0.25; dy *= 0.05; dz *= 0.25; }
  const reach = Math.max(Math.abs(dx), Math.abs(dz)) + (e.stepH || 0) + 0.1;
  const bs = boxesIn(world, e.x - hw - reach, e.y - Math.abs(dy) - 0.6, e.z - hw - reach, e.x + hw + reach, e.y + e.h + Math.abs(dy) + (e.stepH || 0), e.z + hw + reach, []);
  const start = [e.x - hw, e.y, e.z - hw, e.x + hw, e.y + e.h, e.z + hw];
  let a = start.slice();
  let [adx, ady, adz] = sweep(bs, a, dx, dy, dz);
  const wasGround = e.onGround;
  // step up onto slabs / single blocks
  if (e.stepH && (wasGround || (dy < 0 && ady !== dy)) && (adx !== dx || adz !== dz)) {
    const b2 = start.slice();
    const up = clip(bs, b2, 1, e.stepH); b2[1] += up; b2[4] += up;
    const sx = clip(bs, b2, 0, dx); b2[0] += sx; b2[3] += sx;
    const sz = clip(bs, b2, 2, dz); b2[2] += sz; b2[5] += sz;
    const down = clip(bs, b2, 1, -up + Math.min(0, dy)); b2[1] += down; b2[4] += down;
    if (sx * sx + sz * sz > adx * adx + adz * adz + 1e-6) { a = b2; adx = sx; adz = sz; ady = up + down; dy = ady - 1; }
  }
  e.onGround = dy < 0 && ady > dy + 1e-9;
  e.hitWall = Math.abs(adx - dx) > 1e-9 || Math.abs(adz - dz) > 1e-9;
  if (Math.abs(adx - dx) > 1e-9) e.vx = 0;
  if (Math.abs(adz - dz) > 1e-9) e.vz = 0;
  if (Math.abs(ady - dy) > 1e-9) e.vy = 0;
  e.x = (a[0] + a[3]) / 2; e.y = a[1]; e.z = (a[2] + a[5]) / 2;
  if (!e.onGround && e.vy <= 0 && collide(world, e.x - hw, e.y - 0.02, e.z - hw, e.x + hw, e.y, e.z + hw)) e.onGround = true;
  // block contacts
  e.inWater = false; e.inLava = false; e.inWeb = false; e.inPortal = false; e.inFire = false;
  const yHi = e.y + e.h * 0.6;
  for (let y = Math.floor(e.y + 0.05); y <= Math.floor(e.y + e.h - 0.05); y++)
    for (let z = Math.floor(e.z - hw); z <= Math.floor(e.z + hw); z++)
      for (let x = Math.floor(e.x - hw); x <= Math.floor(e.x + hw); x++) {
        const b = world.getBlock(x, y, z);
        if (b === B.WATER && y <= yHi) e.inWater = true;
        else if (b === B.LAVA && y <= yHi) e.inLava = true;
        else if (b === B.COBWEB) e.inWeb = true;
        else if (b === B.PORTAL) e.inPortal = true;
        else if (b === B.FIRE) e.inFire = true;
      }
  const eyeY = e.y + (e.eye || e.h * 0.85);
  const eb = world.getBlock(Math.floor(e.x), Math.floor(eyeY), Math.floor(e.z));
  e.headInWater = eb === B.WATER && eyeY - Math.floor(eyeY) < 0.9;
  e.headInLava = eb === B.LAVA;
  const fx = Math.floor(e.x), fz = Math.floor(e.z);
  e.onLadder = world.getBlock(fx, Math.floor(e.y + 0.01), fz) === B.LADDER || world.getBlock(fx, Math.floor(e.y + 1), fz) === B.LADDER && e.h > 1;
  e.groundBlock = e.onGround ? world.getBlock(fx, Math.floor(e.y - 0.05), fz) : 0;
}

// ---------------- Box model drawing ----------------
function tileUV(t) { return [(t % ATLAS_TILES) / ATLAS_TILES, Math.floor(t / ATLAS_TILES) / ATLAS_TILES]; }
const TS = 1 / ATLAS_TILES;

// opts: ox,oy,oz world origin, yaw, pivot [x,y,z], rot (pitch about local x), roll (about local z), box, tiles, light
export function drawBox(b, opts) {
  const { ox, oy, oz, yaw, pivot, rot, roll, box, tiles, light, red } = opts;
  const [x0, y0, z0, x1, y1, z1] = box;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
  const cl = Math.cos(roll || 0), sl = Math.sin(roll || 0);
  const [px, py, pz] = pivot || [0, 0, 0];
  const tf = (x, y, z) => {
    let lx = x - px, ly = y - py, lz = z - pz;
    // roll around z
    let rx = lx * cl - ly * sl, ry = lx * sl + ly * cl;
    // pitch around x
    const ry2 = ry * cr - lz * sr, rz = ry * sr + lz * cr;
    const wx = rx + px, wy = ry2 + py, wz = rz + pz;
    return [ox + wx * cy + wz * sy, oy + wy, oz - wx * sy + wz * cy];
  };
  const sk = (red ? 15 : light[0]) * 16, bk = (red ? 15 : light[1]) * 16;
  const F = [
    [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 'side', 0.6],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 'side', 0.6],
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 'top', 1.0],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 'bottom', 0.5],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 'front', 0.8],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 'back', 0.8],
  ];
  const uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
  for (const f of F) {
    const t = tiles[f[4]] ?? tiles.side;
    const [u0, v0] = tileUV(t);
    const sh = Math.round(f[5] * (red ? 190 : 255));
    for (let k = 0; k < 4; k++) {
      const p = tf(f[k][0], f[k][1], f[k][2]);
      b.vert(p[0], p[1], p[2], u0 + uv[k][0] * TS * 0.998 + 0.0002, v0 + uv[k][1] * TS * 0.998 + 0.0002, sk, bk, sh);
    }
  }
}

// Biped (shambler, bonewalker, player): returns nothing; parts drawn with given tiles
export function drawBiped(b, base, t, o) {
  const { swing, armRot = 0, armRotR, tilt = 0, scale = 1, headYaw = 0, headPitch = 0, slim = false, sneak = false } = o;
  const s = scale;
  const L = (box) => box.map(v => v * s);
  const legW = slim ? 0.07 : 0.11;
  drawBox(b, { ...base, box: L([-0.02 - legW * 2, 0, -legW, -0.02, 0.75, legW]), tiles: { side: t.legs }, pivot: [0, 0.75 * s, 0], rot: swing });
  drawBox(b, { ...base, box: L([0.02, 0, -legW, 0.02 + legW * 2, 0.75, legW]), tiles: { side: t.legs }, pivot: [0, 0.75 * s, 0], rot: -swing });
  drawBox(b, { ...base, box: L([-0.25, 0.75, -0.13, 0.25, 1.45, 0.13]), tiles: { side: t.body }, pivot: [0, 0.75 * s, 0], rot: tilt + (sneak ? 0.4 : 0) });
  const aw = slim ? 0.07 : 0.09;
  drawBox(b, { ...base, box: L([-0.25 - aw * 2, 0.75, -aw, -0.25, 1.45, aw]), tiles: { side: t.arms }, pivot: [0, 1.38 * s, 0], rot: armRot + swing * 0.8 });
  drawBox(b, { ...base, box: L([0.25, 0.75, -aw, 0.25 + aw * 2, 1.45, aw]), tiles: { side: t.arms }, pivot: [0, 1.38 * s, 0], rot: (armRotR ?? armRot) - swing * 0.8 });
  const hb = { ...base, yaw: base.yaw + headYaw };
  drawBox(b, { ...hb, box: L([-0.24, 1.45, -0.24, 0.24, 1.93, 0.24]), tiles: { side: t.head, top: t.hair || t.head, back: t.face }, pivot: [0, 1.45 * s, 0], rot: headPitch + tilt });
}

// ---------------- Mobs ----------------
export const MOB_TYPES = {
  boar: { w: 0.9, h: 0.9, health: 10, speed: 1.6, passive: true, xp: [1, 3] },
  woolly: { w: 0.9, h: 1.3, health: 8, speed: 1.4, passive: true, xp: [1, 3] },
  cluck: { w: 0.4, h: 0.7, health: 4, speed: 1.4, passive: true, xp: [1, 3] },
  shambler: { w: 0.6, h: 1.9, health: 20, speed: 2.3, hostile: true, dmg: [2, 3, 4], xp: [5, 5], burns: true },
  bonewalker: { w: 0.6, h: 1.95, health: 20, speed: 2.4, hostile: true, ranged: true, xp: [5, 5], burns: true },
  crawler: { w: 1.3, h: 0.9, health: 16, speed: 3.0, hostile: true, dmg: [2, 2, 3], xp: [5, 5], climbs: true, dayNeutral: true },
  boomcap: { w: 0.6, h: 1.7, health: 20, speed: 2.2, hostile: true, xp: [5, 5], explodes: true },
  magmite: { w: 0.9, h: 0.9, health: 16, speed: 2.6, hostile: true, dmg: [3, 4, 6], xp: [4, 4], fireproof: true, hops: true },
  scorchling: { w: 0.7, h: 1.6, health: 20, speed: 2.0, hostile: true, flies: true, shoots: true, xp: [10, 10], fireproof: true },
};
export const HOSTILE_OVER = ['shambler', 'shambler', 'bonewalker', 'crawler', 'boomcap'];
export const HOSTILE_NETHER = ['magmite', 'scorchling', 'shambler'];

let nextId = 1;
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export class Mob {
  constructor(type, x, y, z) {
    this.id = nextId++;
    this.type = type;
    const T = MOB_TYPES[type];
    this.T = T;
    this.w = T.w; this.h = T.h; this.health = T.health; this.maxHealth = T.health;
    this.x = x; this.y = y; this.z = z;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.stepH = 0.6;
    this.yaw = Math.random() * Math.PI * 2;
    this.targetYaw = this.yaw;
    this.walk = 0; this.walkPhase = 0;
    this.aiTimer = 0; this.moving = false;
    this.hurtTime = 0; this.attackCooldown = 1;
    this.dead = false; this.deathTime = 0;
    this.fireT = 0; this.fireTick = 0;
    this.sheared = false; this.eggT = rnd(300, 600);
    this.fuse = 0; this.charge = 0;
    this.fallDist = 0; this.airT = 0;
    this.persistent = false;
  }
  get hostile() { return !!this.T.hostile; }
  serialize() { return { t: this.type, x: this.x, y: this.y, z: this.z, h: this.health, s: this.sheared ? 1 : 0 }; }

  update(dt, game) {
    const T = this.T, world = game.world, p = game.player;
    if (this.dead) { this.deathTime += dt; return; }
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.aiTimer -= dt;
    let speed = T.speed;
    const dxp = p.x - this.x, dzp = p.z - this.z, dyp = p.y - this.y;
    const distP = Math.sqrt(dxp * dxp + dzp * dzp + dyp * dyp);
    const canTarget = !p.dead && p.mode === 'survival' && game.difficulty > 0;
    let aggro = T.hostile && canTarget && distP < 16;
    if (T.dayNeutral && game.daylight > 0.6 && !this.provoked && world.dim === 'over') {
      const [sky] = world.getLight(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z));
      if (sky > 10) aggro = false;
    }
    let wantFly = 0;
    if (aggro) {
      this.targetYaw = Math.atan2(-dxp, -dzp);
      if (T.ranged || T.shoots) {
        // keep distance and shoot
        this.moving = distP > (T.shoots ? 10 : 7);
        if (this.attackCooldown <= 0 && distP < 15 && game.canSee(this, p)) {
          this.attackCooldown = T.shoots ? 3 : 1.8 - game.difficulty * 0.2;
          if (T.shoots) game.shootFireball(this, p);
          else game.shootArrow(this, p, 1.6, 2 + game.difficulty);
        }
        if (T.flies) wantFly = (p.y + 3 - this.y) > 0 ? 1 : -0.6;
      } else if (T.explodes) {
        this.moving = distP > 2;
        if (distP < 3 && game.canSee(this, p)) {
          if (this.fuse === 0) game.sound.play('hiss');
          this.fuse += dt;
          this.moving = false;
          if (this.fuse >= 1.5) { this.dead = true; this.deathTime = 9; game.explode(this.x, this.y + 0.5, this.z, 3, false); return; }
        } else this.fuse = Math.max(0, this.fuse - dt);
      } else {
        this.moving = distP > 0.9;
        const reach = 1.4 + this.w / 2;
        if (distP < reach && Math.abs(dyp) < 1.8 && this.attackCooldown <= 0) {
          this.attackCooldown = 1.0;
          const d = T.dmg[Math.max(0, game.difficulty - 1)];
          game.hurtPlayer(d, this.x, this.z, this.type);
          if (this.type === 'magmite') {} // knockback only
        }
      }
      if (T.hops && this.onGround && this.moving) { this.vy = 9; speed *= 1.4; }
    } else {
      this.fuse = Math.max(0, this.fuse - dt);
      const lure = T.passive && this.lureItem(game) && distP < 8;
      if (lure) {
        this.targetYaw = Math.atan2(-dxp, -dzp);
        this.moving = distP > 2;
      } else if (this.panic > 0) {
        this.panic -= dt;
        speed *= 1.8;
        this.moving = true;
        if (this.aiTimer <= 0) { this.targetYaw = Math.atan2(dxp, dzp) + (Math.random() - 0.5) * 1.5; this.aiTimer = 0.6; }
      } else if (this.aiTimer <= 0) {
        this.aiTimer = 2 + Math.random() * 4;
        this.moving = Math.random() < 0.5;
        this.targetYaw = Math.random() * Math.PI * 2;
        if (T.flies) wantFly = rnd(-0.5, 0.5);
      }
    }
    // turn
    let dyaw = this.targetYaw - this.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.yaw += Math.max(-6 * dt, Math.min(6 * dt, dyaw));
    let tvx = 0, tvz = 0;
    if (this.moving) {
      tvx = -Math.sin(this.yaw) * speed; tvz = -Math.cos(this.yaw) * speed;
      if (T.passive) {
        const ax = Math.floor(this.x + tvx * 0.5), az = Math.floor(this.z + tvz * 0.5);
        const fy = Math.floor(this.y);
        if (!SOLID[world.getBlock(ax, fy - 1, az)] && !SOLID[world.getBlock(ax, fy - 2, az)] && !SOLID[world.getBlock(ax, fy, az)]) {
          tvx = 0; tvz = 0; this.aiTimer = 0;
        }
        const lb = world.getBlock(ax, fy, az);
        if (lb === B.LAVA || lb === B.FIRE) { tvx = 0; tvz = 0; this.aiTimer = 0; }
      }
    }
    const slip = this.groundBlock === B.ICE ? 0.25 : 1;
    const acc = (this.onGround ? 12 : T.flies ? 4 : 3) * slip;
    if (this.knockT > 0) this.knockT -= dt;
    else {
      this.vx += (tvx - this.vx) * Math.min(1, acc * dt);
      this.vz += (tvz - this.vz) * Math.min(1, acc * dt);
    }
    if (T.flies) {
      this.vy += ((wantFly || Math.sin(this.walkPhase) * 0.3) * 2 - this.vy) * Math.min(1, 2 * dt);
    } else if (this.inWater || this.inLava) {
      this.vy += -GRAVITY * 0.25 * dt;
      this.vy = Math.max(this.vy, -2);
      if (this.headInWater || this.headInLava || this.moving) this.vy = Math.max(this.vy, 1.5);
    } else if ((this.onLadder || (T.climbs && this.hitWall)) && this.moving) {
      this.vy = 2.4;
    } else this.vy -= GRAVITY * dt * (this.type === 'cluck' && this.vy < 0 ? 0.3 : 1);
    if (this.type === 'cluck' && this.vy < -3) this.vy = -3;
    this.vy = Math.max(this.vy, -50);
    const oy = this.y;
    moveEntity(world, this, dt);
    if (this.hitWall && this.onGround && this.moving && !T.climbs) this.vy = 8.2;
    // falling
    if (!this.onGround && this.y < oy && !this.inWater && !T.flies) this.fallDist += oy - this.y;
    if (this.onGround || this.inWater || this.onLadder) {
      if (this.fallDist > 3.5 && this.type !== 'cluck') this.damage(Math.floor(this.fallDist - 3), game, undefined, undefined, 'fall');
      this.fallDist = 0;
    }
    this.walk = Math.min(1, Math.hypot(this.vx, this.vz) / speed);
    this.walkPhase += Math.hypot(this.vx, this.vz) * dt * 2.2 + (T.flies ? dt * 3 : 0);
    // burning
    if (T.burns && game.daylight > 0.7 && world.dim === 'over' && !game.raining) {
      const [sky] = world.getLight(Math.floor(this.x), Math.floor(this.y + 1.6), Math.floor(this.z));
      if (sky >= 15 && !this.inWater) this.fireT = Math.max(this.fireT, 2);
    }
    if ((this.inLava || this.inFire) && !T.fireproof) { this.fireT = Math.max(this.fireT, this.inLava ? 8 : 4); this.damage(this.inLava ? 4 : 1, game, undefined, undefined, 'fire'); }
    if (this.inWater) this.fireT = 0;
    if (this.fireT > 0) {
      this.fireT -= dt; this.fireTick += dt;
      if (this.fireTick > 1) { this.fireTick = 0; if (!T.fireproof) { this.hurtTime = 0; this.damage(1, game, undefined, undefined, 'fire'); } }
      if (Math.random() < dt * 8) game.particles(this.x, this.y + this.h * 0.6, this.z, 'flame', 1);
    }
    // drowning for non-swimmers (none of ours breathe water)
    if (this.headInWater) { this.airT += dt; if (this.airT > 15) { this.airT = 14; this.hurtTime = 0; this.damage(2, game, undefined, undefined, 'drown'); } } else this.airT = 0;
    // clucks lay eggs
    if (this.type === 'cluck') { this.eggT -= dt; if (this.eggT <= 0) { this.eggT = rnd(300, 600); game.dropItem(this.x, this.y + 0.3, this.z, I.EGG, 1); game.sound.play('pop'); } }
    // woolly regrows wool
    if (this.type === 'woolly' && this.sheared && this.groundBlock === B.GRASS && Math.random() < dt / 60) {
      this.sheared = false; world.setBlock(Math.floor(this.x), Math.floor(this.y - 0.05), Math.floor(this.z), B.DIRT);
    }
    if (this.y < -40) { this.dead = true; this.deathTime = 9; }
  }

  lureItem(game) {
    const h = game.inv.slots[game.player.selected];
    if (!h) return false;
    if (this.type === 'boar') return h.id === I.SEEDS || h.id === I.WHEAT || h.id === I.APPLE;
    if (this.type === 'woolly') return h.id === I.WHEAT;
    if (this.type === 'cluck') return h.id === I.SEEDS;
    return false;
  }

  // returns true if damage applied
  damage(n, game, fromX, fromZ, cause = 'mob', kb = 1) {
    if (this.dead || this.hurtTime > 0 || n <= 0) return false;
    if (this.T.fireproof && (cause === 'fire' || cause === 'lava')) return false;
    this.health -= n;
    this.hurtTime = 0.5;
    if (fromX !== undefined) {
      const dx = this.x - fromX, dz = this.z - fromZ, d = Math.hypot(dx, dz) || 1;
      this.vx = dx / d * 7 * kb; this.vz = dz / d * 7 * kb; this.vy = 6; this.knockT = 0.25;
    }
    if (cause === 'player' || cause === 'arrow') this.provoked = true;
    if (this.T.passive) { this.panic = 5; this.aiTimer = 0; }
    game.sound.play(this.type === 'bonewalker' ? 'rattle' : 'hit');
    if (this.health <= 0) this.die(game, cause);
    return true;
  }

  die(game, cause) {
    this.dead = true;
    this.deathTime = 0;
    const x = this.x, y = this.y + 0.5, z = this.z;
    const loot = (game.lootingLevel && cause === 'player') ? game.lootingLevel : 0;
    const n = (a, b) => rint(a, b + loot);
    const burnt = this.fireT > 0;
    const drop = (id, c) => { if (c > 0) game.dropItem(x, y, z, id, c); };
    switch (this.type) {
      case 'boar': drop(burnt ? I.COOKED_MEAT : I.RAW_MEAT, n(1, 3)); drop(I.LEATHER, n(0, 1)); break;
      case 'woolly': if (!this.sheared) drop(B.WOOL, 1); drop(burnt ? I.COOKED_MUTTON : I.RAW_MUTTON, n(1, 2)); break;
      case 'cluck': drop(I.FEATHER, n(0, 2)); drop(burnt ? I.COOKED_CHICKEN : I.RAW_CHICKEN, 1); break;
      case 'shambler':
        drop(I.FLESH, n(0, 2));
        if (Math.random() < 0.025 + loot * 0.01) drop([I.IRON_INGOT, I.APPLE, I.SEEDS][rint(0, 2)], 1);
        break;
      case 'bonewalker': drop(I.BONE, n(0, 2)); drop(I.ARROW, n(0, 2)); break;
      case 'crawler': drop(I.STRING, n(0, 2)); break;
      case 'boomcap': drop(I.GUNPOWDER, n(0, 2)); break;
      case 'magmite': drop(I.GLOWSTONE_DUST, n(0, 1)); drop(B.NETHERRACK, n(0, 1)); break;
      case 'scorchling': drop(I.GLOWSTONE_DUST, n(0, 2)); drop(I.QUARTZ, n(0, 1)); break;
    }
    if (game.recentPlayerHit(this) || cause === 'player' || cause === 'arrow') {
      const [a, b] = this.T.xp; game.spawnXP(x, y, z, rint(a, b));
    }
    game.particles(x, y, z, 'smoke', 8);
  }

  shear(game) {
    if (this.type !== 'woolly' || this.sheared || this.dead) return false;
    this.sheared = true;
    game.dropItem(this.x, this.y + 1, this.z, B.WOOL, rint(1, 3));
    game.sound.play('shear');
    return true;
  }

  draw(b, world) {
    const light = world.getLight(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z));
    const tilt = this.dead ? Math.min(Math.PI / 2, this.deathTime * 5) : 0;
    const swing = Math.sin(this.walkPhase * 3) * 0.7 * this.walk;
    const red = this.hurtTime > 0.25 || this.dead;
    const flash = this.fuse > 0 && Math.floor(this.fuse * 8) % 2 === 0;
    const base = { ox: this.x, oy: this.y, oz: this.z, yaw: this.yaw, light: flash ? [15, 15] : light, red };
    const quad = (lx, lz, s, h, w) => drawBox(b, { ...base, box: [lx - w, 0, lz - w, lx + w, h, lz + w], tiles: this._legT, pivot: [0, h, lz], rot: swing * s });
    switch (this.type) {
      case 'boar': {
        const sk = { side: TILE.boar_skin };
        this._legT = sk;
        for (const [lx, lz, s] of [[-0.3, -0.35, 1], [0.3, -0.35, -1], [-0.3, 0.35, -1], [0.3, 0.35, 1]]) quad(lx, lz, s, 0.4, 0.1);
        drawBox(b, { ...base, box: [-0.35, 0.35, -0.55, 0.35, 0.85, 0.55], tiles: sk, rot: tilt });
        drawBox(b, { ...base, box: [-0.25, 0.45, -0.95, 0.25, 0.9, -0.55], tiles: { side: TILE.boar_skin, back: TILE.boar_face }, rot: tilt });
        drawBox(b, { ...base, box: [-0.13, 0.5, -1.05, 0.13, 0.66, -0.95], tiles: { side: TILE.boar_snout } });
        drawBox(b, { ...base, box: [-0.2, 0.55, -1.0, -0.14, 0.72, -0.96], tiles: { side: TILE.white } });
        drawBox(b, { ...base, box: [0.14, 0.55, -1.0, 0.2, 0.72, -0.96], tiles: { side: TILE.white } });
        break;
      }
      case 'woolly': {
        this._legT = { side: TILE.woolly_skin };
        for (const [lx, lz, s] of [[-0.25, -0.35, 1], [0.25, -0.35, -1], [-0.25, 0.35, -1], [0.25, 0.35, 1]]) quad(lx, lz, s, 0.6, 0.1);
        const wool = this.sheared ? TILE.woolly_skin : TILE.woolly_wool;
        const pad = this.sheared ? 0 : 0.08;
        drawBox(b, { ...base, box: [-0.32 - pad, 0.55 - pad, -0.55 - pad, 0.32 + pad, 1.0 + pad, 0.5 + pad], tiles: { side: wool }, rot: tilt });
        drawBox(b, { ...base, box: [-0.2, 0.8, -0.95, 0.2, 1.22, -0.55], tiles: { side: TILE.woolly_skin, back: TILE.woolly_face, top: wool }, rot: tilt });
        break;
      }
      case 'cluck': {
        this._legT = { side: TILE.cluck_legs };
        quad(-0.07, 0, 1, 0.3, 0.03); quad(0.07, 0, -1, 0.3, 0.03);
        drawBox(b, { ...base, box: [-0.17, 0.25, -0.22, 0.17, 0.55, 0.25], tiles: { side: TILE.cluck_body }, rot: tilt });
        const flap = this.onGround ? 0 : Math.sin(this.walkPhase * 12) * 0.8;
        drawBox(b, { ...base, box: [-0.21, 0.3, -0.15, -0.17, 0.5, 0.2], tiles: { side: TILE.cluck_body }, pivot: [-0.17, 0.5, 0], roll: flap });
        drawBox(b, { ...base, box: [0.17, 0.3, -0.15, 0.21, 0.5, 0.2], tiles: { side: TILE.cluck_body }, pivot: [0.17, 0.5, 0], roll: -flap });
        drawBox(b, { ...base, box: [-0.1, 0.5, -0.32, 0.1, 0.78, -0.17], tiles: { side: TILE.cluck_body, back: TILE.cluck_face }, rot: tilt });
        drawBox(b, { ...base, box: [-0.06, 0.58, -0.4, 0.06, 0.65, -0.32], tiles: { side: TILE.cluck_beak } });
        break;
      }
      case 'shambler':
        drawBiped(b, base, { legs: TILE.sham_pants, body: TILE.sham_shirt, arms: TILE.sham_skin, head: TILE.sham_skin, face: TILE.sham_face }, { swing, armRot: Math.PI / 2 + Math.sin(this.walkPhase * 1.5) * 0.08, tilt });
        break;
      case 'bonewalker':
        drawBiped(b, base, { legs: TILE.bone_skin, body: TILE.bone_skin, arms: TILE.bone_skin, head: TILE.bone_skin, face: TILE.bone_face }, { swing, armRot: Math.PI / 2, tilt, slim: true });
        break;
      case 'crawler': {
        const body = { side: TILE.crawler_body };
        drawBox(b, { ...base, box: [-0.25, 0.3, -0.05, 0.25, 0.75, 0.6], tiles: body, rot: tilt });
        drawBox(b, { ...base, box: [-0.18, 0.35, -0.2, 0.18, 0.7, -0.05], tiles: body, rot: tilt });
        drawBox(b, { ...base, box: [-0.25, 0.3, -0.55, 0.25, 0.75, -0.2], tiles: { side: TILE.crawler_body, back: TILE.crawler_face }, rot: tilt });
        for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {
          const ph = Math.sin(this.walkPhase * 4 + i * 1.3 + (sd > 0 ? Math.PI : 0)) * 0.35 * this.walk;
          const lz = -0.2 + i * 0.13;
          drawBox(b, { ...base, box: sd < 0 ? [-0.75, 0.5, lz - 0.03, -0.1, 0.56, lz + 0.03] : [0.1, 0.5, lz - 0.03, 0.75, 0.56, lz + 0.03],
            tiles: body, pivot: [0, 0.53, lz], roll: sd * (0.5 + ph) });
        }
        break;
      }
      case 'boomcap': {
        this._legT = { side: TILE.boomcap_stem };
        for (const [lx, lz, s] of [[-0.12, -0.15, 1], [0.12, -0.15, -1], [-0.12, 0.15, -1], [0.12, 0.15, 1]]) quad(lx, lz, s, 0.35, 0.08);
        const sw = 1 + this.fuse * 0.12;
        drawBox(b, { ...base, box: [-0.2 * sw, 0.35, -0.15 * sw, 0.2 * sw, 1.15, 0.15 * sw], tiles: { side: TILE.boomcap_stem, back: TILE.boomcap_face }, rot: tilt });
        drawBox(b, { ...base, box: [-0.42 * sw, 1.15, -0.42 * sw, 0.42 * sw, 1.6, 0.42 * sw], tiles: { side: TILE.boomcap_cap }, rot: tilt });
        break;
      }
      case 'magmite': {
        const sq = this.onGround ? 1 : 1.25;
        drawBox(b, { ...base, light: [15, 15], box: [-0.45, 0, -0.45, 0.45, 0.85 * sq, 0.45], tiles: { side: TILE.magmite_skin, back: TILE.magmite_face }, rot: tilt });
        break;
      }
      case 'scorchling': {
        const bob = Math.sin(this.walkPhase * 2) * 0.08;
        const L = { ...base, oy: this.y + bob, light: [15, 15] };
        drawBox(b, { ...L, box: [-0.25, 1.0, -0.25, 0.25, 1.5, 0.25], tiles: { side: TILE.scorch_body, back: TILE.scorch_face } });
        for (let i = 0; i < 6; i++) {
          const a = this.walkPhase * 1.5 + i * Math.PI / 3, r = 0.45, yy = 0.2 + (i % 2) * 0.35;
          const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
          drawBox(b, { ...L, box: [cx - 0.05, yy, cz - 0.05, cx + 0.05, yy + 0.4, cz + 0.05], tiles: { side: TILE.scorch_body } });
        }
        break;
      }
    }
  }
}

// ---------------- Projectiles ----------------
export class Projectile {
  // kind: 'arrow' | 'fireball' | 'egg' | 'pearl'
  constructor(kind, x, y, z, vx, vy, vz, owner) {
    this.kind = kind;
    this.x = x; this.y = y; this.z = z; this.vx = vx; this.vy = vy; this.vz = vz;
    this.owner = owner; // 'player' or mob
    this.age = 0; this.stuck = false; this.dead = false;
    this.damage = 2; this.knock = 0; this.fire = false; this.crit = false; this.pickup = true;
  }
  update(dt, game) {
    this.age += dt;
    if (this.stuck) {
      if (this.age > 60) this.dead = true;
      // pick up
      const p = game.player;
      if (this.kind === 'arrow' && this.pickup && Math.abs(p.x - this.x) < 1 && Math.abs(p.y + 0.9 - this.y) < 1.4 && Math.abs(p.z - this.z) < 1) {
        if (p.mode === 'creative' || game.inv.add(I.ARROW, 1) === 0) { this.dead = true; game.sound.play('pop'); }
      }
      const w = game.world;
      if (!SOLID[w.getBlock(Math.floor(this.sx), Math.floor(this.sy), Math.floor(this.sz))]) { this.stuck = false; }
      return;
    }
    if (this.age > 20) { this.dead = true; return; }
    const w = game.world;
    const grav = this.kind === 'fireball' ? 0 : this.kind === 'arrow' ? 20 : 12;
    this.vy -= grav * dt;
    const drag = Math.pow(this.inWater ? 0.4 : 0.99, dt * 20);
    this.vx *= drag; this.vy *= drag; this.vz *= drag;
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    const steps = Math.max(1, Math.ceil(sp * dt / 0.25));
    for (let s = 0; s < steps; s++) {
      const nx = this.x + this.vx * dt / steps, ny = this.y + this.vy * dt / steps, nz = this.z + this.vz * dt / steps;
      // entity hits
      const hit = game.projectileHit(this, nx, ny, nz);
      if (hit) { this.onHitEntity(hit, game); return; }
      const bx = Math.floor(nx), by = Math.floor(ny), bz = Math.floor(nz);
      const b = w.getBlock(bx, by, bz);
      this.inWater = b === B.WATER;
      if (SOLID[b] && collide(w, nx - 0.05, ny - 0.05, nz - 0.05, nx + 0.05, ny + 0.05, nz + 0.05)) {
        this.onHitBlock(game, bx, by, bz, b);
        return;
      }
      this.x = nx; this.y = ny; this.z = nz;
    }
    if (this.fire && Math.random() < 0.5) game.particles(this.x, this.y, this.z, 'flame', 1);
    if (this.crit && Math.random() < 0.5) game.particles(this.x, this.y, this.z, 'crit', 1);
    if (this.kind === 'fireball' && Math.random() < 0.6) game.particles(this.x, this.y, this.z, 'smoke', 1);
  }
  onHitBlock(game, bx, by, bz, b) {
    if (this.kind === 'fireball') { this.dead = true; game.explode(this.x, this.y, this.z, 1, true, true); return; }
    if (this.kind === 'egg') { this.eggBreak(game); return; }
    if (b === B.TNT && this.fire) game.igniteTNT(bx, by, bz);
    this.stuck = true; this.age = 0;
    this.sx = bx + 0.5; this.sy = by + 0.5; this.sz = bz + 0.5;
    game.sound.play('thunk');
  }
  onHitEntity(target, game) {
    if (this.kind === 'egg') { this.eggBreak(game); return; }
    if (this.kind === 'fireball') { this.dead = true; game.explode(this.x, this.y, this.z, 1, true, true); return; }
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    let dmg = Math.ceil(sp / 30 * this.damage * 2.5);
    if (this.crit) dmg += Math.floor(Math.random() * (dmg / 2 + 2));
    const fx = this.x - this.vx, fz = this.z - this.vz;
    if (target === game.player) game.hurtPlayer(dmg, fx, fz, 'arrow');
    else {
      if (target.damage(dmg, game, fx, fz, this.owner === 'player' ? 'arrow' : 'mob', 1 + this.knock)) {
        if (this.owner === 'player') game.markPlayerHit(target);
        if (this.fire) target.fireT = 5;
      }
    }
    this.dead = true;
  }
  eggBreak(game) {
    this.dead = true;
    game.particles(this.x, this.y, this.z, 'crit', 4);
    if (Math.random() < 0.125) game.mobs.push(new Mob('cluck', this.x, this.y, this.z));
  }
  draw(b, world) {
    const light = world.getLight(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z));
    if (this.kind === 'arrow') {
      const yaw = Math.atan2(-this.vx, -this.vz), pitch = Math.atan2(this.vy, Math.hypot(this.vx, this.vz));
      const base = this.stuck ? this.base : { ox: this.x, oy: this.y, oz: this.z, yaw, light };
      if (!this.stuck) this.base = base, this.pitch = pitch;
      drawBox(b, { ...base, light, box: [-0.03, -0.03, -0.35, 0.03, 0.03, 0.35], tiles: { side: TILE.planks, back: TILE.cobble }, pivot: [0, 0, 0], rot: this.pitch });
    } else {
      const s = this.kind === 'fireball' ? 0.3 : 0.12;
      const t = this.kind === 'fireball' ? TILE.lava : TILE.white;
      drawBox(b, { ox: this.x, oy: this.y - s, oz: this.z, yaw: this.age * 4, light: this.kind === 'fireball' ? [15, 15] : light, box: [-s, 0, -s, s, s * 2, s], tiles: { side: t } });
    }
  }
}

// ---------------- XP orbs ----------------
export class XPOrb {
  constructor(x, y, z, value) {
    this.x = x; this.y = y; this.z = z; this.value = value;
    this.vx = rnd(-2, 2); this.vy = rnd(2, 4); this.vz = rnd(-2, 2);
    this.w = 0.25; this.h = 0.25; this.age = 0; this.dead = false;
  }
  update(dt, game) {
    this.age += dt;
    const p = game.player;
    const dx = p.x - this.x, dy = p.y + 0.8 - this.y, dz = p.z - this.z, d = Math.hypot(dx, dy, dz);
    if (!p.dead && d < 7) {
      const f = (1 - d / 7) * 30;
      this.vx += dx / d * f * dt; this.vy += dy / d * f * dt; this.vz += dz / d * f * dt;
    }
    this.vy -= GRAVITY * 0.5 * dt;
    const fr = this.onGround ? Math.pow(0.02, dt) : Math.pow(0.6, dt);
    this.vx *= fr; this.vz *= fr;
    moveEntity(game.world, this, dt);
    if (!p.dead && d < 1.2 && this.age > 0.3) { game.addXP(this.value); this.dead = true; game.sound.play('xp'); }
    if (this.age > 300) this.dead = true;
  }
  draw(b, world, cam) {
    const s = 0.08 + Math.min(0.12, this.value * 0.01);
    billboard(b, cam, this.x, this.y + 0.15, this.z, s, TILE.xp_particle, [15, 15], 255);
  }
}

// ---------------- Lit TNT ----------------
export class PrimedTNT {
  constructor(x, y, z, fuse = 4) {
    this.x = x; this.y = y; this.z = z; this.vx = rnd(-0.6, 0.6); this.vy = 4; this.vz = rnd(-0.6, 0.6);
    this.w = 0.98; this.h = 0.98; this.fuse = fuse; this.dead = false;
  }
  update(dt, game) {
    this.vy -= GRAVITY * dt;
    const f = this.onGround ? Math.pow(0.01, dt) : 1;
    this.vx *= f; this.vz *= f;
    moveEntity(game.world, this, dt);
    this.fuse -= dt;
    if (Math.random() < dt * 10) game.particles(this.x, this.y + 1.05, this.z, 'smoke', 1);
    if (this.fuse <= 0) { this.dead = true; game.explode(this.x, this.y + 0.5, this.z, 4, false); }
  }
  draw(b, world) {
    const light = world.getLight(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z));
    const flash = Math.floor(this.fuse * 4) % 2 === 0;
    const sc = this.fuse < 0.3 ? 1 + (0.3 - this.fuse) * 0.5 : 1;
    const h = 0.49 * sc;
    drawBox(b, { ox: this.x, oy: this.y + 0.49 - h, oz: this.z, yaw: 0, light: flash ? [15, 15] : light, box: [-h, 0, -h, h, h * 2, h],
      tiles: { side: TILE.tnt_side, front: TILE.tnt_side, back: TILE.tnt_side, top: TILE.tnt_top, bottom: TILE.tnt_bottom } });
  }
}

// ---------------- Particles ----------------
const PTILE = { smoke: 'smoke', flame: 'flame_particle', xp: 'xp_particle', crit: 'crit_particle', portal: 'portal_particle', rain: 'rain', snow: 'snowflake' };
export class Particle {
  constructor(x, y, z, kind, tile) {
    this.x = x; this.y = y; this.z = z; this.kind = kind;
    this.tile = tile ?? TILE[PTILE[kind]] ?? TILE.smoke;
    const sp = kind === 'block' ? 3 : kind === 'portal' ? 1.2 : 0.8;
    this.vx = rnd(-sp, sp); this.vy = kind === 'block' ? rnd(1, 4) : rnd(0.2, 1.2); this.vz = rnd(-sp, sp);
    this.life = kind === 'block' ? rnd(0.4, 1) : kind === 'smoke' ? rnd(0.8, 1.8) : rnd(0.4, 0.9);
    this.age = 0;
    this.size = kind === 'block' ? 0.07 : kind === 'smoke' ? rnd(0.1, 0.22) : 0.08;
    this.uv = kind === 'block' ? [Math.floor(Math.random() * 3) / 4, Math.floor(Math.random() * 3) / 4] : null;
  }
  update(dt, world) {
    this.age += dt;
    if (this.kind === 'block') {
      this.vy -= 18 * dt;
      const ny = this.y + this.vy * dt;
      if (SOLID[world.getBlock(Math.floor(this.x), Math.floor(ny), Math.floor(this.z))]) { this.vy = 0; this.vx *= 0.5; this.vz *= 0.5; }
      else this.y = ny;
    } else {
      if (this.kind === 'smoke') this.vy += 0.6 * dt;
      this.y += this.vy * dt;
    }
    this.x += this.vx * dt; this.z += this.vz * dt;
    return this.age < this.life;
  }
  draw(b, world, cam) {
    const L = this.kind === 'flame' || this.kind === 'portal' || this.kind === 'xp' ? [15, 15] : world.getLight(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z));
    const s = this.kind === 'smoke' ? this.size * (1 + this.age) : this.size;
    billboard(b, cam, this.x, this.y, this.z, s, this.tile, L, 255, this.uv);
  }
}
export function billboard(b, cam, x, y, z, s, tile, L, shade = 255, sub = null) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  // camera right and up vectors
  const rx = cy, rz = -sy;
  const ux = sy * sp, uy = cp, uz = cy * sp;
  let u0 = (tile % ATLAS_TILES) / ATLAS_TILES, v0 = Math.floor(tile / ATLAS_TILES) / ATLAS_TILES, ts = 1 / ATLAS_TILES;
  if (sub) { u0 += sub[0] * ts; v0 += sub[1] * ts; ts *= 0.25; }
  const sk = L[0] * 16, bk = L[1] * 16;
  const P = (a, c) => [x + (rx * a + ux * c) * s, y + uy * c * s, z + (rz * a + uz * c) * s];
  const pts = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)];
  const uv = [[u0, v0 + ts], [u0 + ts, v0 + ts], [u0 + ts, v0], [u0, v0]];
  for (let k = 0; k < 4; k++) b.vert(pts[k][0], pts[k][1], pts[k][2], uv[k][0], uv[k][1], sk, bk, shade);
}

// ---------------- Dropped items ----------------
export class ItemDrop {
  constructor(x, y, z, id, count, dmg = 0, ench = null) {
    this.x = x; this.y = y; this.z = z;
    this.vx = (Math.random() - 0.5) * 3; this.vy = 4; this.vz = (Math.random() - 0.5) * 3;
    this.w = 0.25; this.h = 0.25;
    this.id = id; this.count = count; this.dmg = dmg; this.ench = ench;
    this.age = 0; this.pickupDelay = 0.6;
    this.spin = Math.random() * 6;
  }
  update(dt, world) {
    this.age += dt;
    this.pickupDelay -= dt;
    if (this.inWater) { this.vy += (2 - this.vy) * Math.min(1, 3 * dt); }
    else this.vy -= GRAVITY * dt;
    const slip = this.groundBlock === B.ICE ? 0.4 : 0.0005;
    const f = this.onGround ? Math.pow(slip, dt) : Math.pow(0.5, dt);
    this.vx *= f; this.vz *= f;
    moveEntity(world, this, dt);
    if (this.inLava || this.inFire) { this.count = 0; }
  }
  draw(b, world, cam) {
    const light = world.getLight(Math.floor(this.x), Math.floor(this.y + 0.2), Math.floor(this.z));
    const ii = iconIndex.get(this.id) ?? 0;
    const u0 = (ii % ICON_COLS) / ICON_COLS, v0 = Math.floor(ii / ICON_COLS) / ICON_COLS, s = 1 / ICON_COLS;
    const bob = Math.sin(this.age * 2.5 + this.spin) * 0.06 + 0.25;
    const ang = this.age * 1.6 + this.spin;
    const r = 0.22;
    const ax = Math.cos(ang) * r, az = Math.sin(ang) * r;
    const cy = this.y + bob;
    const sk = light[0] * 16, bk = light[1] * 16;
    const copies = this.count > 16 ? 3 : this.count > 1 ? 2 : 1;
    for (let c = 0; c < copies; c++) {
      const offx = c * 0.06, offy = c * 0.05;
      const px = this.x + offx, pz = this.z + offx * 0.5;
      const P = [[px - ax, cy - r + offy, pz - az], [px + ax, cy - r + offy, pz + az], [px + ax, cy + r + offy, pz + az], [px - ax, cy + r + offy, pz - az]];
      const UV = [[u0, v0 + s], [u0 + s, v0 + s], [u0 + s, v0], [u0, v0]];
      for (const order of [[0, 1, 2, 3], [1, 0, 3, 2]]) {
        for (const k of order) b.vert(P[k][0], P[k][1], P[k][2], UV[k][0], UV[k][1], sk, bk, 255);
      }
    }
  }
}
export { armorId };
