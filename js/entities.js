// Entity physics, mobs and dropped items.
import { B, BLOCKS, SOLID, I, HEIGHT } from './blocks.js';
import { TILE, ATLAS_TILES, iconIndex, ICON_COLS } from './textures.js';

export const GRAVITY = 28;

// Axis-aligned collision against the voxel world.
export function moveEntity(world, e, dt) {
  const hw = e.w / 2;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(e.vx), Math.abs(e.vy), Math.abs(e.vz)) * dt / 0.35));
  const sdt = dt / steps;
  e.onGround = false;
  e.hitWall = false;
  for (let s = 0; s < steps; s++) {
    // Y
    let dy = e.vy * sdt;
    if (dy !== 0) {
      e.y += dy;
      const hit = collide(world, e.x - hw, e.y, e.z - hw, e.x + hw, e.y + e.h, e.z + hw);
      if (hit) {
        if (dy < 0) { e.y = Math.floor(e.y) + 1; e.onGround = true; }
        else { e.y = Math.ceil(e.y + e.h) - 1 - e.h - 0.001; }
        e.vy = 0;
      }
    }
    // X
    let dx = e.vx * sdt;
    if (dx !== 0) {
      const oldX = e.x;
      e.x += dx;
      if (collide(world, e.x - hw, e.y, e.z - hw, e.x + hw, e.y + e.h, e.z + hw)) {
        if (e.sneak && e.onGround) { e.x = oldX; }
        else if (dx > 0) e.x = Math.ceil(e.x + hw) - 1 - hw - 0.001; else e.x = Math.floor(e.x - hw) + 1 + hw + 0.001;
        e.vx = 0; e.hitWall = true;
      }
    }
    // Z
    let dz = e.vz * sdt;
    if (dz !== 0) {
      e.z += dz;
      if (collide(world, e.x - hw, e.y, e.z - hw, e.x + hw, e.y + e.h, e.z + hw)) {
        if (dz > 0) e.z = Math.ceil(e.z + hw) - 1 - hw - 0.001; else e.z = Math.floor(e.z - hw) + 1 + hw + 0.001;
        e.vz = 0; e.hitWall = true;
      }
    }
  }
  if (!e.onGround && e.vy <= 0) {
    // ground probe (so standing still on ground counts)
    if (collide(world, e.x - hw, e.y - 0.01, e.z - hw, e.x + hw, e.y, e.z + hw)) e.onGround = true;
  }
  e.inWater = touches(world, e, B.WATER, 0.1, e.h * 0.6);
  e.headInWater = world.getBlock(Math.floor(e.x), Math.floor(e.y + (e.eye || e.h * 0.85)), Math.floor(e.z)) === B.WATER;
}

export function collide(world, x0, y0, z0, x1, y1, z1) {
  const ex = 1e-6;
  for (let y = Math.floor(y0 + ex); y <= Math.floor(y1 - ex); y++) {
    if (y < 0) return true;
    if (y >= HEIGHT) continue;
    for (let z = Math.floor(z0 + ex); z <= Math.floor(z1 - ex); z++) {
      for (let x = Math.floor(x0 + ex); x <= Math.floor(x1 - ex); x++) {
        if (!world.isLoaded(x, z)) return true;
        if (SOLID[world.getBlock(x, y, z)]) return true;
      }
    }
  }
  return false;
}

function touches(world, e, id, yLo, yHi) {
  const hw = e.w / 2;
  for (let y = Math.floor(e.y + yLo); y <= Math.floor(e.y + yHi); y++)
    for (let z = Math.floor(e.z - hw); z <= Math.floor(e.z + hw); z++)
      for (let x = Math.floor(e.x - hw); x <= Math.floor(e.x + hw); x++)
        if (world.getBlock(x, y, z) === id) return true;
  return false;
}

// ---------------- Box model drawing ----------------
// Draw an oriented box. Local box [x0..x1]x[y0..y1]x[z0..z1] around pivot, rotated by pitch (around x) then yaw.
function tileUV(t) { return [(t % ATLAS_TILES) / ATLAS_TILES, Math.floor(t / ATLAS_TILES) / ATLAS_TILES]; }
const TS = 1 / ATLAS_TILES;

export function drawBox(b, opts) {
  const { ox, oy, oz, yaw, pivot, rot, box, tiles, light, flash } = opts;
  const [x0, y0, z0, x1, y1, z1] = box;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
  const [px, py, pz] = pivot || [0, 0, 0];
  const tf = (x, y, z) => {
    // rotate around pivot x-axis by rot
    let ly = y - py, lz = z - pz;
    const ry = ly * cr - lz * sr, rz = ly * sr + lz * cr;
    const lx = x;
    const wy = ry + py, wz = rz + pz;
    // yaw rotation around entity origin
    return [ox + lx * cy + wz * sy, oy + wy, oz - lx * sy + wz * cy];
  };
  const sk = light[0] * 16, bk = light[1] * 16;
  // faces: [corners], tileKey, shade
  const F = [
    [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 'side', 0.6],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 'side', 0.6],
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 'top', 1.0],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 'bottom', 0.5],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 'front', 0.8],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 'back', 0.8],
  ];
  for (const f of F) {
    const t = tiles[f[4]] ?? tiles.side;
    const [u0, v0] = tileUV(t);
    const sh = Math.round(f[5] * 255 * (flash ? 1 : 1));
    const uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
    for (let k = 0; k < 4; k++) {
      const p = tf(f[k][0], f[k][1], f[k][2]);
      b.vert(p[0], p[1], p[2], u0 + uv[k][0] * TS * 0.999 + 0.0002, v0 + uv[k][1] * TS * 0.999 + 0.0002, sk, bk, sh);
    }
  }
}

// ---------------- Mobs ----------------
export const MOB_TYPES = {
  boar: { w: 0.9, h: 0.9, health: 10, speed: 1.6, hostile: false },
  shambler: { w: 0.6, h: 1.9, health: 20, speed: 2.4, hostile: true },
};

let nextId = 1;
export class Mob {
  constructor(type, x, y, z) {
    this.id = nextId++;
    this.type = type;
    const T = MOB_TYPES[type];
    this.w = T.w; this.h = T.h; this.health = T.health; this.maxHealth = T.health;
    this.x = x; this.y = y; this.z = z;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = Math.random() * Math.PI * 2;
    this.targetYaw = this.yaw;
    this.walk = 0; this.walkPhase = 0;
    this.aiTimer = 0; this.moving = false;
    this.hurtTime = 0; this.attackCooldown = 0;
    this.dead = false; this.deathTime = 0;
    this.burnTimer = 0;
  }

  update(dt, game) {
    const T = MOB_TYPES[this.type];
    const world = game.world;
    const p = game.player;
    if (this.dead) { this.deathTime += dt; return; }
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.aiTimer -= dt;
    let speed = T.speed;
    const dxp = p.x - this.x, dzp = p.z - this.z, dyp = p.y - this.y;
    const distP = Math.sqrt(dxp * dxp + dzp * dzp + dyp * dyp);
    if (T.hostile && !p.dead && p.mode === 'survival' && distP < 18) {
      this.targetYaw = Math.atan2(-dxp, -dzp);
      this.moving = distP > 0.9;
      if (distP < 1.5 && Math.abs(dyp) < 1.6 && this.attackCooldown <= 0) {
        this.attackCooldown = 1.0;
        game.hurtPlayer(3, this.x, this.z);
      }
    } else if (this.panic > 0) {
      this.panic -= dt;
      speed *= 1.8;
      this.moving = true;
      if (this.aiTimer <= 0) { this.targetYaw = Math.atan2(dxp, dzp) + (Math.random() - 0.5) * 1.5; this.aiTimer = 0.6; }
    } else if (this.aiTimer <= 0) {
      this.aiTimer = 2 + Math.random() * 4;
      this.moving = Math.random() < 0.55;
      this.targetYaw = Math.random() * Math.PI * 2;
    }
    // turn toward target yaw
    let dyaw = this.targetYaw - this.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.yaw += Math.max(-6 * dt, Math.min(6 * dt, dyaw));
    let tvx = 0, tvz = 0;
    if (this.moving) {
      tvx = -Math.sin(this.yaw) * speed; tvz = -Math.cos(this.yaw) * speed;
      // avoid walking off big drops / into water when passive
      if (!T.hostile) {
        const ax = Math.floor(this.x + tvx * 0.5), az = Math.floor(this.z + tvz * 0.5);
        const fy = Math.floor(this.y);
        if (!SOLID[world.getBlock(ax, fy - 1, az)] && !SOLID[world.getBlock(ax, fy - 2, az)] && !SOLID[world.getBlock(ax, fy, az)]) {
          tvx = 0; tvz = 0; this.aiTimer = 0;
        }
      }
    }
    const acc = this.onGround ? 12 : 3;
    if (this.knockT > 0) this.knockT -= dt;
    else {
      this.vx += (tvx - this.vx) * Math.min(1, acc * dt);
      this.vz += (tvz - this.vz) * Math.min(1, acc * dt);
    }
    if (this.inWater) {
      this.vy += -GRAVITY * 0.25 * dt;
      this.vy = Math.max(this.vy, -2);
      if (this.headInWater || this.moving) this.vy = Math.max(this.vy, 1.5);
    } else this.vy -= GRAVITY * dt;
    this.vy = Math.max(this.vy, -50);
    const prevVy = this.vy;
    moveEntity(world, this, dt);
    if (this.hitWall && this.onGround && this.moving) this.vy = 8.2;
    if (this.onGround && prevVy < -15) this.damage(Math.floor((prevVy * prevVy) / (2 * GRAVITY) - 3), game);
    this.walk = Math.min(1, Math.hypot(this.vx, this.vz) / speed);
    this.walkPhase += Math.hypot(this.vx, this.vz) * dt * 2.2;
    // sunlight burns shamblers
    if (this.type === 'shambler' && game.daylight > 0.7) {
      const [sky] = world.getLight(Math.floor(this.x), Math.floor(this.y + 1.6), Math.floor(this.z));
      if (sky >= 15 && !this.inWater) {
        this.burnTimer += dt;
        if (this.burnTimer > 1) { this.burnTimer = 0; this.damage(2, game); }
      }
    }
  }

  damage(n, game, fromX, fromZ) {
    if (this.dead || this.hurtTime > 0 || n <= 0) return false;
    this.health -= n;
    this.hurtTime = 0.5;
    if (fromX !== undefined) {
      const dx = this.x - fromX, dz = this.z - fromZ, d = Math.hypot(dx, dz) || 1;
      this.vx = dx / d * 7; this.vz = dz / d * 7; this.vy = 6; this.knockT = 0.25;
    }
    if (!MOB_TYPES[this.type].hostile) { this.panic = 5; this.aiTimer = 0; }
    game.sound.play('hit');
    if (this.health <= 0) {
      this.dead = true;
      this.deathTime = 0;
      if (this.type === 'boar') game.dropItem(this.x, this.y + 0.5, this.z, I.RAW_MEAT, 1 + Math.floor(Math.random() * 3));
      else if (this.type === 'shambler') game.dropItem(this.x, this.y + 0.5, this.z, I.FLESH, Math.floor(Math.random() * 3));
    }
    return true;
  }

  draw(b, world) {
    const light = world.getLight(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z));
    const tilt = this.dead ? Math.min(Math.PI / 2, this.deathTime * 5) : 0;
    const swing = Math.sin(this.walkPhase * 3) * 0.7 * this.walk;
    const base = { ox: this.x, oy: this.y, oz: this.z, yaw: this.yaw, light };
    const red = this.hurtTime > 0.25 || this.dead;
    const L = red ? [Math.max(light[0], 15), 15] : light;
    // Note: entity front is -z (towards facing direction)
    if (this.type === 'boar') {
      const skin = { side: TILE.boar_skin }, sk = TILE.boar_skin;
      const legs = [[-0.3, -0.35, 1], [0.3, -0.35, -1], [-0.3, 0.35, -1], [0.3, 0.35, 1]];
      for (const [lx, lz, s] of legs) {
        drawBox(b, { ...base, light: L, box: [lx - 0.1, 0, lz - 0.1, lx + 0.1, 0.4, lz + 0.1], tiles: skin, pivot: [0, 0.4, lz], rot: swing * s });
      }
      drawBox(b, { ...base, light: L, box: [-0.35, 0.35, -0.55, 0.35, 0.85, 0.55], tiles: skin, rot: tilt, pivot: [0, 0, 0] });
      drawBox(b, { ...base, light: L, box: [-0.25, 0.45, -0.95, 0.25, 0.9, -0.55], tiles: { side: sk, back: TILE.boar_face }, rot: tilt });
      drawBox(b, { ...base, light: L, box: [-0.13, 0.5, -1.05, 0.13, 0.66, -0.95], tiles: { side: TILE.boar_snout } });
      // tusks
      drawBox(b, { ...base, light: L, box: [-0.2, 0.55, -1.0, -0.14, 0.72, -0.96], tiles: { side: TILE.white } });
      drawBox(b, { ...base, light: L, box: [0.14, 0.55, -1.0, 0.2, 0.72, -0.96], tiles: { side: TILE.white } });
    } else if (this.type === 'shambler') {
      const skin = TILE.sham_skin;
      drawBox(b, { ...base, light: L, box: [-0.22, 0, -0.1, -0.02, 0.75, 0.1], tiles: { side: TILE.sham_pants }, pivot: [0, 0.75, 0], rot: swing });
      drawBox(b, { ...base, light: L, box: [0.02, 0, -0.1, 0.22, 0.75, 0.1], tiles: { side: TILE.sham_pants }, pivot: [0, 0.75, 0], rot: -swing });
      drawBox(b, { ...base, light: L, box: [-0.25, 0.75, -0.13, 0.25, 1.45, 0.13], tiles: { side: TILE.sham_shirt }, pivot: [0, 0, 0], rot: tilt });
      // arms held forward
      const armRot = Math.PI / 2 + Math.sin(this.walkPhase * 1.5) * 0.08;
      drawBox(b, { ...base, light: L, box: [-0.43, 0.75, -0.1, -0.25, 1.45, 0.1], tiles: { side: skin }, pivot: [0, 1.38, 0], rot: armRot });
      drawBox(b, { ...base, light: L, box: [0.25, 0.75, -0.1, 0.43, 1.45, 0.1], tiles: { side: skin }, pivot: [0, 1.38, 0], rot: armRot });
      drawBox(b, { ...base, light: L, box: [-0.24, 1.45, -0.24, 0.24, 1.93, 0.24], tiles: { side: skin, back: TILE.sham_face }, pivot: [0, 0, 0], rot: tilt });
    }
  }
}

// ---------------- Dropped items ----------------
export class ItemDrop {
  constructor(x, y, z, id, count, dmg = 0) {
    this.x = x; this.y = y; this.z = z;
    this.vx = (Math.random() - 0.5) * 3; this.vy = 4; this.vz = (Math.random() - 0.5) * 3;
    this.w = 0.25; this.h = 0.25;
    this.id = id; this.count = count; this.dmg = dmg;
    this.age = 0; this.pickupDelay = 0.6;
    this.spin = Math.random() * 6;
  }
  update(dt, world) {
    this.age += dt;
    this.pickupDelay -= dt;
    if (this.inWater) { this.vy += (2 - this.vy) * Math.min(1, 3 * dt); }
    else this.vy -= GRAVITY * dt;
    const f = this.onGround ? Math.pow(0.0005, dt) : Math.pow(0.5, dt);
    this.vx *= f; this.vz *= f;
    moveEntity(world, this, dt);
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
      // two-sided quad
      const P = [[px - ax, cy - r + offy, pz - az], [px + ax, cy - r + offy, pz + az], [px + ax, cy + r + offy, pz + az], [px - ax, cy + r + offy, pz - az]];
      const UV = [[u0, v0 + s], [u0 + s, v0 + s], [u0 + s, v0], [u0, v0]];
      for (const order of [[0, 1, 2, 3], [1, 0, 3, 2]]) {
        for (const k of order) b.vert(P[k][0], P[k][1], P[k][2], UV[k][0], UV[k][1], sk, bk, 255);
      }
    }
  }
}
