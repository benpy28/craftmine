// DOM user interface: HUD, inventory screens, menus.
import { ITEMS, itemDef, SMELT, BLOCKS } from './blocks.js';
import { iconIndex, ICON_COLS } from './textures.js';
import { matchRecipe, stack, maxStack } from './crafting.js';

const $ = (id) => document.getElementById(id);
const SLOT_PX = 40;

export class UI {
  constructor(game) {
    this.game = game;
    this.cursor = null;     // held stack in inventory screens
    this.open = null;       // current screen kind
    this.slots = [];        // active slot descriptors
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
    if (!s) { icon.style.display = 'none'; cnt.textContent = ''; dura.style.display = 'none'; return; }
    const i = iconIndex.get(s.id) ?? 0;
    icon.style.display = 'block';
    icon.style.backgroundPosition = `-${(i % ICON_COLS) * 32}px -${Math.floor(i / ICON_COLS) * 32}px`;
    cnt.textContent = s.count > 1 ? s.count : '';
    const def = itemDef(s.id);
    if (def && def.tool && s.dmg > 0) {
      const f = 1 - s.dmg / def.tool.durability;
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
    if (surv) {
      this.pips($('health'), p.health, 'hp');
      this.pips($('hunger'), p.hunger, 'food');
      const air = $('air');
      if (p.air < p.maxAir) { air.style.display = 'flex'; this.pips(air, Math.ceil(p.air / p.maxAir * 20), 'air'); }
      else air.style.display = 'none';
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) $('message').style.opacity = 0;
    }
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

  // ---------- screens ----------
  showScreen(id) {
    for (const s of document.querySelectorAll('.screen')) s.style.display = s.id === id ? 'flex' : 'none';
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
    title.textContent = { player: 'Inventory', table: 'Crafting Bench', furnace: 'Furnace', chest: 'Chest', creative: 'Creative Catalog' }[kind];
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
      const grid = document.createElement('div'); grid.className = 'grid'; grid.style.gridTemplateColumns = `repeat(${this.craftN}, ${SLOT_PX}px)`;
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
      this.addSlot(col, { kind: 'normal', get: () => f.input, set: (s) => { f.input = s; } });
      const flame = document.createElement('div'); flame.className = 'flame'; flame.id = 'flame';
      col.appendChild(flame);
      this.addSlot(col, { kind: 'normal', get: () => f.fuel, set: (s) => { f.fuel = s; }, accept: (s) => (itemDef(s.id)?.fuel || 0) > 0 });
      const prog = document.createElement('div'); prog.className = 'progress'; prog.innerHTML = '<div id="cook"></div>';
      const outWrap = document.createElement('div');
      this.addSlot(outWrap, { kind: 'take', get: () => f.output, set: (s) => { f.output = s; } }).classList.add('big');
      row.append(col, prog, outWrap);
      root.appendChild(row);
    } else if (kind === 'chest') {
      const grid = document.createElement('div'); grid.className = 'grid'; grid.style.gridTemplateColumns = `repeat(9, ${SLOT_PX}px)`;
      for (let i = 0; i < 27; i++) this.addSlot(grid, { kind: 'normal', section: 'container', get: () => data.slots[i], set: (s) => { data.slots[i] = s; } });
      root.appendChild(grid);
    }

    const sep = document.createElement('div'); sep.className = 'inv-sub'; sep.textContent = 'Inventory';
    root.appendChild(sep);
    const main = document.createElement('div'); main.className = 'grid'; main.style.gridTemplateColumns = `repeat(9, ${SLOT_PX}px)`;
    for (let i = 9; i < 36; i++) this.addSlot(main, { kind: 'normal', section: 'main', get: () => g.inv.slots[i], set: (s) => { g.inv.slots[i] = s; } });
    root.appendChild(main);
    const hb = document.createElement('div'); hb.className = 'grid hb'; hb.style.gridTemplateColumns = `repeat(9, ${SLOT_PX}px)`;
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
        const d = itemDef(s.id);
        let t = d ? d.name : '?';
        if (d && d.tool) t += `<br><small>Durability ${d.tool.durability - (s.dmg || 0)}/${d.tool.durability}</small>`;
        if (d && d.food) t += `<br><small>Restores ${d.food / 2} food</small>`;
        this.tooltip.innerHTML = t; this.tooltip.style.display = 'block';
        this.tooltip.style.left = (this.mouse.x + 14) + 'px'; this.tooltip.style.top = (this.mouse.y - 10) + 'px';
      }
    });
    el.addEventListener('mouseleave', () => { this.tooltip.style.display = 'none'; });
    parent.appendChild(el);
    this.slots.push(desc);
    return el;
  }

  craftResult() {
    const r = matchRecipe(this.craft, this.craftN);
    return r ? stack(r.out, r.count) : null;
  }

  consumeCraft() {
    for (let i = 0; i < this.craft.length; i++) {
      const s = this.craft[i];
      if (s) { s.count--; if (s.count <= 0) this.craft[i] = null; }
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
          const left = g.inv.add(rr.id, rr.count);
          this.consumeCraft();
          if (left > 0) { g.dropItem(g.player.x, g.player.y + 1.2, g.player.z, rr.id, left); break; }
        }
      } else if (!cur) { this.cursor = r; this.consumeCraft(); }
      else if (cur.id === r.id && cur.count + r.count <= maxStack(r.id)) { cur.count += r.count; this.consumeCraft(); }
      return this.refresh();
    }
    const s = desc.get();
    if (shift && s) { this.quickMove(desc); return this.refresh(); }
    if (desc.kind === 'take') {
      if (!s) return;
      if (!cur) { this.cursor = s; desc.set(null); }
      else if (cur.id === s.id && cur.count + s.count <= maxStack(s.id)) { cur.count += s.count; desc.set(null); }
      return this.refresh();
    }
    const accept = (st) => !desc.accept || desc.accept(st);
    if (button === 2) {
      if (!cur && s) {
        const half = Math.ceil(s.count / 2);
        this.cursor = stack(s.id, half, s.dmg);
        s.count -= half; if (s.count <= 0) desc.set(null);
      } else if (cur && accept(cur)) {
        if (!s) { desc.set(stack(cur.id, 1, cur.dmg)); cur.count--; }
        else if (s.id === cur.id && s.count < maxStack(s.id)) { s.count++; cur.count--; }
        else { desc.set(cur); this.cursor = s; }
        if (this.cursor && this.cursor.count <= 0) this.cursor = null;
      }
    } else {
      if (!cur && s) { this.cursor = s; desc.set(null); }
      else if (cur && !s) { if (accept(cur)) { desc.set(cur); this.cursor = null; } }
      else if (cur && s) {
        if (s.id === cur.id && maxStack(s.id) > 1) {
          const t = Math.min(maxStack(s.id) - s.count, cur.count);
          s.count += t; cur.count -= t; if (cur.count <= 0) this.cursor = null;
        } else if (accept(cur)) { desc.set(cur); this.cursor = s; }
      }
    }
    this.refresh();
  }

  quickMove(desc) {
    const g = this.game, s = desc.get();
    const sec = desc.section;
    const moveInto = (targets) => {
      // merge first
      for (const t of targets) {
        const ts = t.get();
        if (ts && ts.id === s.id && maxStack(s.id) > 1 && ts.count < maxStack(s.id) && (!t.accept || t.accept(s))) {
          const n = Math.min(maxStack(s.id) - ts.count, s.count); ts.count += n; s.count -= n;
          if (s.count <= 0) break;
        }
      }
      if (s.count > 0) for (const t of targets) {
        if (!t.get() && (!t.accept || t.accept(s))) { t.set(stack(s.id, s.count, s.dmg)); s.count = 0; break; }
      }
      if (s.count <= 0) desc.set(null);
    };
    const bySec = (name) => this.slots.filter(d => d.section === name);
    if (sec === 'main' || sec === 'hotbar') {
      if (this.open === 'chest') moveInto(bySec('container'));
      else if (this.open === 'furnace') {
        const fslots = this.slots.filter(d => d.kind === 'normal' && d.section === 'normal');
        const isFuel = (itemDef(s.id)?.fuel || 0) > 0;
        if (SMELT.has(s.id)) moveInto([fslots[0]]);
        else if (isFuel) moveInto([fslots[1]]);
      } else moveInto(bySec(sec === 'main' ? 'hotbar' : 'main'));
    } else {
      moveInto([...bySec('hotbar').reverse(), ...bySec('main').reverse()].reverse());
    }
  }

  refresh() {
    for (const d of this.slots) this.fillSlot(d.el, d.get());
    if (this.cursor) { this.heldEl.style.display = 'block'; this.fillSlot(this.heldEl, this.cursor); }
    else this.heldEl.style.display = 'none';
    this.updateFurnace();
  }

  updateFurnace() {
    if (this.open !== 'furnace') return;
    const f = this.data;
    const fl = $('flame'), ck = $('cook');
    if (fl) fl.style.opacity = f.burn > 0 ? 1 : 0.2;
    if (fl) fl.style.setProperty('--h', (f.burnMax ? f.burn / f.burnMax * 100 : 0) + '%');
    if (ck) ck.style.width = (f.cook / 200 * 100) + '%';
  }

  close() {
    const g = this.game;
    // return crafting grid + cursor to inventory
    for (const s of this.craft) if (s) { const l = g.inv.add(s.id, s.count, s.dmg); if (l) g.dropItem(g.player.x, g.player.y + 1.2, g.player.z, s.id, l); }
    this.craft = [];
    if (this.cursor) {
      if (this.open !== 'creative') {
        const l = g.inv.add(this.cursor.id, this.cursor.count, this.cursor.dmg);
        if (l) g.dropItem(g.player.x, g.player.y + 1.2, g.player.z, this.cursor.id, l);
      }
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
