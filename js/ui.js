// DOM user interface: HUD, inventory screens, menus.
import { ITEMS, itemDef, SMELT, BLOCKS, I, maxDurability } from './blocks.js';
import { iconIndex, ICON_COLS } from './textures.js';
import { matchRecipe, stack, copyStack, maxStack, canMerge, enchName, enchantOffers } from './crafting.js';

const $ = (id) => document.getElementById(id);
const SLOT_PX = 40;
const ARMOR_NAMES = ['Helmet', 'Chestplate', 'Leggings', 'Boots'];

export class UI {
  constructor(game) {
    this.game = game;
    this.cursor = null;
    this.open = null;
    this.slots = [];
    this.craft = [];
    this.craftN = 2;
    this.iconURL = null;
    this.hotbarEls = [];
    this.tooltip = $('tooltip');
    this.heldEl = $('held');
    this.mouse = { x: 0, y: 0 };
    document.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      this.heldEl.style.left = (e.clientX - SLOT_PX / 2) + 'px';
      this.heldEl.style.top = (e.clientY - SLOT_PX / 2) + 'px';
      if (this.tooltip.style.display === 'block') {
        this.tooltip.style.left = (e.clientX + 14) + 'px';
        this.tooltip.style.top = (e.clientY - 10) + 'px';
      }
    });
    this.msgTimer = 0;
    this.chatLines = [];
  }

  setIcons(canvas) {
    this.iconURL = canvas.toDataURL();
    const style = document.createElement('style');
    style.textContent = `.icon{background-image:url(${this.iconURL});background-size:${ICON_COLS * 32}px ${ICON_COLS * 32}px;}`;
    document.head.appendChild(style);
    this.buildHotbar();
  }

  // ---------- slot rendering ----------
  fillSlot(el, s) {
    let icon = el.querySelector('.icon');
    if (!icon) {
      icon = document.createElement('div'); icon.className = 'icon'; el.appendChild(icon);
      const c = document.createElement('span'); c.className = 'count'; el.appendChild(c);
      const d = document.createElement('div'); d.className = 'dura'; d.appendChild(document.createElement('div')); el.appendChild(d);
    }
    const cnt = el.querySelector('.count'), dura = el.querySelector('.dura');
    if (!s) { icon.style.display = 'none'; cnt.textContent = ''; dura.style.display = 'none'; el.classList.remove('ench'); return; }
    const i = iconIndex.get(s.id) ?? 0;
    icon.style.display = 'block';
    icon.style.backgroundPosition = `-${(i % ICON_COLS) * 32}px -${Math.floor(i / ICON_COLS) * 32}px`;
    cnt.textContent = s.count > 1 ? s.count : '';
    el.classList.toggle('ench', !!s.ench);
    const max = maxDurability(s.id);
    if (max && s.dmg > 0) {
      const f = 1 - s.dmg / max;
      dura.style.display = 'block';
      const bar = dura.firstChild;
      bar.style.width = Math.max(0, f * 100) + '%';
      bar.style.background = `hsl(${f * 120},90%,45%)`;
    } else dura.style.display = 'none';
  }

  buildHotbar() {
    const hb = $('hotbar');
    hb.innerHTML = '';
    this.hotbarEls = [];
    for (let i = 0; i < 9; i++) {
      const el = document.createElement('div'); el.className = 'slot';
      hb.appendChild(el); this.hotbarEls.push(el);
    }
  }

  updateHUD(dt = 1 / 60) {
    const g = this.game, p = g.player;
    for (let i = 0; i < 9; i++) {
      this.fillSlot(this.hotbarEls[i], g.inv.slots[i]);
      this.hotbarEls[i].classList.toggle('sel', i === p.selected);
    }
    const surv = p.mode === 'survival';
    $('bars').style.display = surv ? 'flex' : 'none';
    $('xpbar').style.display = surv ? 'block' : 'none';
    if (surv) {
      this.pips($('health'), Math.ceil(p.health), p.regenEffect > 0 ? 'hp regen' : p.absorb > 0 ? 'hp' : 'hp');
      this.pips($('hunger'), p.hunger, 'food');
      const ap = g.inv.armorPoints();
      const arm = $('armor');
      if (ap > 0) { arm.style.display = 'flex'; this.pips(arm, ap, 'arm'); } else arm.style.display = 'none';
      const air = $('air');
      if (p.air < p.maxAir) { air.style.display = 'flex'; this.pips(air, Math.ceil(Math.max(0, p.air) / p.maxAir * 20), 'air'); }
      else air.style.display = 'none';
      $('xpfill').style.width = (p.xpProgress * 100) + '%';
      $('xplevel').textContent = p.xpLevel > 0 ? p.xpLevel : '';
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) $('message').style.opacity = 0;
    }
    // fade chat
    const now = performance.now();
    const chat = $('chat-log');
    for (const l of this.chatLines) l.el.style.opacity = g.chatOpen ? 1 : Math.max(0, Math.min(1, (l.t + 10000 - now) / 1000));
    if (chat) chat.classList.toggle('open', !!g.chatOpen);
  }

  pips(el, value, cls) {
    const key = cls + ':' + value;
    if (el.dataset.k === key) return;
    el.dataset.k = key;
    let h = '';
    for (let i = 0; i < 10; i++) {
      const v = value - i * 2;
      const st = v >= 2 ? 'full' : v === 1 ? 'half' : 'empty';
      h += `<span class="pip ${cls} ${st}"></span>`;
    }
    el.innerHTML = h;
  }

  message(text, time = 2.5) {
    const m = $('message');
    m.textContent = text; m.style.opacity = 1;
    this.msgTimer = time;
  }

  chat(text, color) {
    const log = $('chat-log');
    const el = document.createElement('div');
    el.textContent = text;
    if (color) el.style.color = color;
    log.appendChild(el);
    this.chatLines.push({ el, t: performance.now() });
    while (this.chatLines.length > 60) { const l = this.chatLines.shift(); l.el.remove(); }
    log.scrollTop = log.scrollHeight;
  }

  // ---------- screens ----------
  showScreen(id) {
    for (const s of document.querySelectorAll('.screen')) s.style.display = s.id === id ? 'flex' : 'none';
  }

  grid(cols) {
    const g = document.createElement('div'); g.className = 'grid';
    g.style.gridTemplateColumns = `repeat(${cols}, ${SLOT_PX}px)`;
    return g;
  }

  openContainer(kind, data) {
    const g = this.game;
    this.open = kind;
    this.data = data;
    this.craftN = kind === 'table' ? 3 : 2;
    this.craft = new Array(this.craftN * this.craftN).fill(null);
    const root = $('inv-panel');
    root.innerHTML = '';
    this.slots = [];
    const title = document.createElement('div'); title.className = 'inv-title';
    title.textContent = { player: 'Inventory', table: 'Crafting Bench', furnace: 'Furnace', chest: 'Chest', creative: 'Creative Catalog', enchant: 'Enchanting Table' }[kind];
    root.appendChild(title);

    if (kind === 'creative') {
      const search = document.createElement('input');
      search.placeholder = 'Search items...'; search.className = 'search';
      root.appendChild(search);
      const cat = document.createElement('div'); cat.className = 'grid catalog';
      root.appendChild(cat);
      const fillCat = () => {
        cat.innerHTML = '';
        this.slots = this.slots.filter(s => s.kind !== 'catalog');
        const q = search.value.toLowerCase();
        for (const [id, it] of ITEMS) {
          if (q && !it.name.toLowerCase().includes(q)) continue;
          this.addSlot(cat, { kind: 'catalog', get: () => stack(id, 1), set: () => {}, id });
        }
        this.refresh();
      };
      search.addEventListener('input', fillCat);
      search.addEventListener('keydown', (e) => e.stopPropagation());
      fillCat();
    } else if (kind === 'player' || kind === 'table') {
      const row = document.createElement('div'); row.className = 'craft-row';
      if (kind === 'player') {
        const arm = this.grid(1); arm.classList.add('armor-col');
        for (let i = 0; i < 4; i++) {
          this.addSlot(arm, { kind: 'normal', section: 'armor', get: () => g.inv.armor[i], set: (s) => { g.inv.armor[i] = s; },
            accept: (s) => itemDef(s.id)?.armor?.slot === i, max: 1, hint: ARMOR_NAMES[i] }).classList.add('armor-slot', 'a' + i);
        }
        row.appendChild(arm);
        const pv = document.createElement('div'); pv.className = 'player-stats';
        pv.innerHTML = `<div>Level <b>${g.player.xpLevel}</b></div><div>Armour <b>${g.inv.armorPoints()}</b></div>`;
        row.appendChild(pv);
      }
      const grid = this.grid(this.craftN);
      for (let i = 0; i < this.craft.length; i++) this.addSlot(grid, { kind: 'craft', get: () => this.craft[i], set: (s) => { this.craft[i] = s; } });
      const arrow = document.createElement('div'); arrow.className = 'arrow'; arrow.textContent = '➜';
      const outWrap = document.createElement('div');
      this.addSlot(outWrap, { kind: 'output', get: () => this.craftResult(), set: () => {} }).classList.add('big');
      row.append(grid, arrow, outWrap);
      root.appendChild(row);
    } else if (kind === 'furnace') {
      const f = data;
      const row = document.createElement('div'); row.className = 'craft-row';
      const col = document.createElement('div'); col.className = 'furnace-col';
      this.addSlot(col, { kind: 'normal', section: 'fin', get: () => f.input, set: (s) => { f.input = s; } });
      const flame = document.createElement('div'); flame.className = 'flame'; flame.id = 'flame';
      col.appendChild(flame);
      this.addSlot(col, { kind: 'normal', section: 'ffuel', get: () => f.fuel, set: (s) => { f.fuel = s; }, accept: (s) => (itemDef(s.id)?.fuel || 0) > 0 });
      const prog = document.createElement('div'); prog.className = 'progress'; prog.innerHTML = '<div id="cook"></div>';
      const outWrap = document.createElement('div');
      this.addSlot(outWrap, { kind: 'take', section: 'fout', get: () => f.output, set: (s) => { f.output = s; } }).classList.add('big');
      row.append(col, prog, outWrap);
      root.appendChild(row);
    } else if (kind === 'chest') {
      const grid = this.grid(9);
      for (let i = 0; i < 27; i++) this.addSlot(grid, { kind: 'normal', section: 'container', get: () => data.slots[i], set: (s) => { data.slots[i] = s; } });
      root.appendChild(grid);
    } else if (kind === 'enchant') {
      const e = data; // { item, lapis, shelves }
      const row = document.createElement('div'); row.className = 'craft-row';
      const col = document.createElement('div'); col.className = 'furnace-col';
      this.addSlot(col, { kind: 'normal', section: 'eitem', get: () => e.item, set: (s) => { e.item = s; }, max: 1,
        accept: (s) => !s.ench && !!enchantOffers(s.id, 0, 1) });
      this.addSlot(col, { kind: 'normal', section: 'elapis', get: () => e.lapis, set: (s) => { e.lapis = s; }, accept: (s) => s.id === I.LAPIS, hint: 'Lapis' });
      const offers = document.createElement('div'); offers.className = 'ench-offers'; offers.id = 'ench-offers';
      row.append(col, offers);
      root.appendChild(row);
      const info = document.createElement('div'); info.className = 'inv-sub'; info.textContent = `Bookshelves nearby: ${e.shelves}`;
      root.appendChild(info);
    }

    const sep = document.createElement('div'); sep.className = 'inv-sub'; sep.textContent = 'Inventory';
    root.appendChild(sep);
    const main = this.grid(9);
    for (let i = 9; i < 36; i++) this.addSlot(main, { kind: 'normal', section: 'main', get: () => g.inv.slots[i], set: (s) => { g.inv.slots[i] = s; } });
    root.appendChild(main);
    const hb = this.grid(9); hb.classList.add('hb');
    for (let i = 0; i < 9; i++) this.addSlot(hb, { kind: 'normal', section: 'hotbar', get: () => g.inv.slots[i], set: (s) => { g.inv.slots[i] = s; } });
    root.appendChild(hb);
    if (kind === 'creative') {
      const trash = document.createElement('div'); trash.className = 'trash-row';
      const lbl = document.createElement('span'); lbl.textContent = 'Drop here to delete';
      this.addSlot(trash, { kind: 'trash', get: () => null, set: () => {} }).classList.add('trash');
      trash.appendChild(lbl);
      root.appendChild(trash);
    }
    this.showScreen('screen-inv');
    this.refresh();
  }

  addSlot(parent, desc) {
    const el = document.createElement('div');
    el.className = 'slot';
    desc.el = el;
    if (!desc.section) desc.section = desc.kind;
    el.addEventListener('mousedown', (e) => { e.preventDefault(); this.click(desc, e.button, e.shiftKey); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mouseenter', () => {
      const s = desc.get();
      if (s) {
        this.tooltip.innerHTML = this.describe(s);
        this.tooltip.style.display = 'block';
        this.tooltip.style.left = (this.mouse.x + 14) + 'px'; this.tooltip.style.top = (this.mouse.y - 10) + 'px';
      } else if (desc.hint) {
        this.tooltip.innerHTML = `<small>${desc.hint}</small>`; this.tooltip.style.display = 'block';
      }
    });
    el.addEventListener('mouseleave', () => { this.tooltip.style.display = 'none'; });
    parent.appendChild(el);
    this.slots.push(desc);
    return el;
  }

  describe(s) {
    const d = itemDef(s.id);
    let t = d ? (s.ench ? `<span class="enchname">${d.name}</span>` : d.name) : '?';
    if (s.ench) for (const [k, lv] of Object.entries(s.ench)) t += `<br><small class="ench-line">${enchName(k, lv)}</small>`;
    const max = maxDurability(s.id);
    if (max) t += `<br><small>Durability ${max - (s.dmg || 0)}/${max}</small>`;
    if (d && d.armor) t += `<br><small>+${d.armor.points} armour</small>`;
    if (d && d.tool && d.tool.damage) t += `<br><small>${d.tool.damage} attack damage</small>`;
    if (d && d.food) t += `<br><small>Restores ${d.food / 2} food</small>`;
    return t;
  }

  craftResult() {
    const r = matchRecipe(this.craft, this.craftN);
    return r ? stack(r.out, r.count, r.dmg || 0) : null;
  }

  consumeCraft() {
    for (let i = 0; i < this.craft.length; i++) {
      const s = this.craft[i];
      if (s) {
        s.count--;
        if (s.count <= 0) this.craft[i] = null;
        // buckets come back empty when used in a recipe
        if (s.id === I.WATER_BUCKET || s.id === I.LAVA_BUCKET) this.craft[i] = stack(I.BUCKET, 1);
      }
    }
  }

  click(desc, button, shift) {
    const g = this.game;
    g.sound.play('click');
    const cur = this.cursor;
    if (desc.kind === 'catalog') {
      const id = desc.id;
      if (cur) this.cursor = null;
      else if (shift) g.inv.add(id, maxStack(id));
      else this.cursor = stack(id, button === 2 ? 1 : maxStack(id));
      return this.refresh();
    }
    if (desc.kind === 'trash') { this.cursor = null; return this.refresh(); }
    if (desc.kind === 'output') {
      const r = this.craftResult();
      if (!r) return;
      if (shift) {
        let guard = 64;
        while (guard-- > 0) {
          const rr = this.craftResult();
          if (!rr || rr.id !== r.id) break;
          const left = g.inv.add(rr.id, rr.count, rr.dmg);
          this.consumeCraft();
          g.onCrafted(rr.id);
          if (left > 0) { g.dropItem(g.player.x, g.player.y + 1.2, g.player.z, rr.id, left); break; }
        }
      } else if (!cur) { this.cursor = r; this.consumeCraft(); g.onCrafted(r.id); }
      else if (canMerge(cur, r) && cur.count + r.count <= maxStack(r.id)) { cur.count += r.count; this.consumeCraft(); g.onCrafted(r.id); }
      return this.refresh();
    }
    const s = desc.get();
    if (shift && s) { this.quickMove(desc); return this.refresh(); }
    if (desc.kind === 'take') {
      if (!s) return;
      if (!cur) { this.cursor = s; desc.set(null); }
      else if (canMerge(cur, s) && cur.count + s.count <= maxStack(s.id)) { cur.count += s.count; desc.set(null); }
      if (desc.section === 'fout') g.furnaceXP(this.data, s);
      return this.refresh();
    }
    const accept = (st) => !desc.accept || desc.accept(st);
    const cap = (st) => Math.min(desc.max || 99, maxStack(st.id));
    if (button === 2) {
      if (!cur && s) {
        const half = Math.ceil(s.count / 2);
        this.cursor = copyStack(s, half);
        s.count -= half; if (s.count <= 0) desc.set(null);
      } else if (cur && accept(cur)) {
        if (!s) { desc.set(copyStack(cur, 1)); cur.count--; }
        else if (canMerge(s, cur) && s.count < cap(s)) { s.count++; cur.count--; }
        else if (cur.count <= cap(cur)) { desc.set(cur); this.cursor = s; }
        if (this.cursor && this.cursor.count <= 0) this.cursor = null;
      }
    } else {
      if (!cur && s) { this.cursor = s; desc.set(null); }
      else if (cur && !s) {
        if (accept(cur)) {
          const c = cap(cur);
          if (cur.count > c) { desc.set(copyStack(cur, c)); cur.count -= c; }
          else { desc.set(cur); this.cursor = null; }
        }
      } else if (cur && s) {
        if (canMerge(s, cur)) {
          const t = Math.min(cap(s) - s.count, cur.count);
          s.count += t; cur.count -= t; if (cur.count <= 0) this.cursor = null;
        } else if (accept(cur) && cur.count <= cap(cur)) { desc.set(cur); this.cursor = s; }
      }
    }
    this.refresh();
  }

  quickMove(desc) {
    const g = this.game, s = desc.get();
    const sec = desc.section;
    const moveInto = (targets) => {
      for (const t of targets) {
        const ts = t.get();
        if (canMerge(ts, s) && ts.count < maxStack(s.id) && (!t.accept || t.accept(s))) {
          const n = Math.min(maxStack(s.id) - ts.count, s.count); ts.count += n; s.count -= n;
          if (s.count <= 0) break;
        }
      }
      if (s.count > 0) for (const t of targets) {
        if (!t.get() && (!t.accept || t.accept(s))) {
          const c = Math.min(t.max || 99, s.count);
          t.set(copyStack(s, c)); s.count -= c;
          if (s.count <= 0) break;
        }
      }
      if (s.count <= 0) desc.set(null);
    };
    const bySec = (name) => this.slots.filter(d => d.section === name);
    if (sec === 'main' || sec === 'hotbar') {
      const d = itemDef(s.id);
      if (this.open === 'player' && d?.armor && !g.inv.armor[d.armor.slot]) moveInto(bySec('armor'));
      else if (this.open === 'chest') moveInto(bySec('container'));
      else if (this.open === 'furnace') {
        if (SMELT.has(s.id)) moveInto(bySec('fin'));
        else if ((d?.fuel || 0) > 0) moveInto(bySec('ffuel'));
      } else if (this.open === 'enchant') {
        if (s.id === I.LAPIS) moveInto(bySec('elapis')); else moveInto(bySec('eitem'));
      } else moveInto(bySec(sec === 'main' ? 'hotbar' : 'main'));
    } else {
      if (desc.section === 'fout') g.furnaceXP(this.data, s);
      moveInto([...bySec('hotbar'), ...bySec('main')]);
    }
  }

  refresh() {
    for (const d of this.slots) this.fillSlot(d.el, d.get());
    if (this.cursor) { this.heldEl.style.display = 'block'; this.fillSlot(this.heldEl, this.cursor); }
    else this.heldEl.style.display = 'none';
    this.updateFurnace();
    this.updateEnchant();
  }

  updateFurnace() {
    if (this.open !== 'furnace') return;
    const f = this.data;
    const fl = $('flame'), ck = $('cook');
    if (fl) fl.style.opacity = f.burn > 0 ? 1 : 0.2;
    if (fl) fl.style.setProperty('--h', (f.burnMax ? f.burn / f.burnMax * 100 : 0) + '%');
    if (ck) ck.style.width = (f.cook / 200 * 100) + '%';
  }

  updateEnchant() {
    if (this.open !== 'enchant') return;
    const g = this.game, e = this.data, box = $('ench-offers');
    if (!box) return;
    const item = e.item;
    const offers = item ? enchantOffers(item.id, e.shelves, g.player.enchSeed + item.id) : null;
    const key = item ? `${item.id}:${e.lapis ? e.lapis.count : 0}:${g.player.xpLevel}:${g.player.enchSeed}` : 'none';
    if (box.dataset.k === key) return;
    box.dataset.k = key;
    box.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('button');
      b.className = 'ench-btn';
      const o = offers && offers[i];
      if (!o) { b.disabled = true; b.textContent = '—'; box.appendChild(b); continue; }
      const first = Object.entries(o.ench)[0];
      const creative = g.player.mode === 'creative';
      const can = creative || (g.player.xpLevel >= o.cost && e.lapis && e.lapis.count >= o.lapis);
      b.innerHTML = `<span class="rune">${first ? enchName(first[0], first[1]) + ' . . .' : '?'}</span><span class="cost">${o.cost}</span>`;
      b.title = `Costs ${o.lapis} lapis and ${o.lapis} level${o.lapis > 1 ? 's' : ''}; needs level ${o.cost}`;
      b.disabled = !can;
      b.onclick = () => {
        if (!can) return;
        item.ench = { ...o.ench };
        if (!creative) {
          g.spendLevels(o.lapis);
          e.lapis.count -= o.lapis; if (e.lapis.count <= 0) e.lapis = null;
        }
        g.player.enchSeed = (Math.random() * 1e9) | 0;
        g.sound.play('enchant');
        this.refresh();
      };
      box.appendChild(b);
    }
  }

  close() {
    const g = this.game;
    const give = (s) => { const l = g.inv.add(s.id, s.count, s.dmg, s.ench); if (l) g.dropItem(g.player.x, g.player.y + 1.2, g.player.z, s.id, l, s.dmg, s.ench); };
    for (const s of this.craft) if (s) give(s);
    this.craft = [];
    if (this.open === 'enchant' && this.data) { if (this.data.item) give(this.data.item); if (this.data.lapis) give(this.data.lapis); }
    if (this.cursor) {
      if (this.open !== 'creative') give(this.cursor);
      this.cursor = null;
    }
    this.open = null;
    this.data = null;
    this.slots = [];
    this.heldEl.style.display = 'none';
    this.tooltip.style.display = 'none';
    this.showScreen(null);
  }
}

export function blockName(id) { return BLOCKS[id]?.name || '?'; }
