// Start-up, touch controls, display of the score.
import { createRenderer } from './render.js';
import { loadSurfer } from './surfer.js';
import { createSpray } from './spray.js';
import { createTrail } from './trail.js';
import { createAudio } from './audio.js';
import { createGame } from './game.js';

const $ = id => document.getElementById(id), root = document.body, canvas = $('sea'), nf = new Intl.NumberFormat('fr-FR'), dec = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('deferlante.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('deferlante.' + k, JSON.stringify(v)); } catch { } } };
let game, R, audio = createAudio(), paused = false, best = store.get('record', 0), rides = store.get('rides', 0), flips = store.get('saltos', 0), raf = 0, last = 0;
const ask = new URLSearchParams(location.search), still = ask.has('arret'), touch = matchMedia('(pointer:coarse)').matches, MOST = touch ? 2.1e6 : 2.6e6; let area = 1.55e6;       // number of pixels drawn
const screen_ = s => { root.dataset.screen = s; };
const stamp = k => performance.mark?.(k), progress = v => { $('bar').style.width = Math.round(v * 100) + '%'; };

async function boot() {
  try {
    const img = new Image(), body = fetch('assets/surfer.json?v=16'), rest = ms => new Promise(r => setTimeout(r, ms)); body.catch(() => { }); img.src = 'assets/sky.webp?v=16'; const seen = img.decode(); seen.catch(() => { }); progress(.08); await rest(20);
    R = createRenderer(canvas, null, { quality: touch ? .85 : 1 }); if (!R) return fail("Ce navigateur ne sait pas afficher la 3D (WebGL 2). Sur iPhone, il faut iOS 15 ou plus récent.");
    // while the graphics chip prepares its programs, the rest is read and worked out
    const coming = loadSurfer(R.gl, body), spray = createSpray(R.gl), trail = createTrail(R.gl); coming.catch(() => { }); progress(.2); await rest(0); stamp('programmes'); R.ripples(); progress(.35); stamp('rides'); await seen; const surfer = await coming;
    for (let i = 0; i < 400; i++) { const c = R.ready(); progress(.4 + .4 * c); if (c === 1) break; await rest(25); } stamp('compiles'); R.load(img); progress(.88); stamp('peint'); R.trail = trail; R.shade = surfer.shade; let camVel = [0, 0, 0];
    R.extra.before.push(() => spray.flush(), () => surfer.drawShade()); R.extra.opaque.push(u => surfer.draw(u)); R.extra.blend.push(u => spray.draw(u, camVel));
    game = createGame({ surfer, spray, trail, renderer: R, audio, on: hud }); game.vel = v => { camVel = v; }; resize(); if (!still) { await rest(30); gauge(); stamp('jauge'); } progress(1); screen_('title'); showBest(); window.jeu = { game, R, spray, surfer, trail, frame, resize, tick, hud, get speed() { return { ...speed, area }; } };
    if (!still) raf = requestAnimationFrame(loop); stamp('pret'); document.dispatchEvent(new Event('pret'));
  } catch (e) { console.error(e); fail("Le jeu n'a pas pu se charger. Recharge la page pour réessayer."); }
}
function fail(t) { $('loadText').textContent = t; $('bar').parentElement.hidden = true; }

// ---- size of the picture: as sharp as the phone can draw smoothly.
// The canvas keeps its size during a ride; inside it the scene is drawn with more or fewer pixels, which costs no hitch.
let box = 0;                                                    // pixels of the canvas
const full = () => innerWidth * innerHeight * Math.min(devicePixelRatio || 1, 3) ** 2, top = () => Math.min(MOST, full());
function resize(fit) {
  if (!R) return; const w = Math.max(innerWidth, 1), h = Math.max(innerHeight, 1), dpr = Math.min(devicePixelRatio || 1, 3); if (fit === true || !box) box = still ? area : Math.min(top(), Math.max(area * 1.45, .9e6));
  const k = Math.max(Math.min(dpr, Math.sqrt(box / (w * h))), 240 / Math.min(w, h)), W = Math.round(w * k / 2) * 2, H = Math.round(h * k / 2) * 2;
  if (R.size[0] !== W || R.size[1] !== H) R.resize(W, H); R.zoom(Math.sqrt(area / (W * H))); if (game) game.portrait = h > w * 1.05; root.classList.toggle('portrait', h > w);
}
// before the first picture is shown, a few are drawn out of sight, small then large, to learn how fast this phone is
let speed = null;
function gauge() {
  const gl = R.gl, px = new Uint8Array(4), f = game.frame(), run = n => { const t = performance.now(); for (let i = 0; i < n; i++) R.frame({ ...f, dt: 1 / 60 }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / n; };
  const at = (a, n) => { area = box = a; resize(); let m = run(1); if (m > 120) return m; m = 1e9; for (let i = 0; i < 3; i++) m = Math.min(m, run(n)); return m; }, all = top(), big = Math.min(all, 1.4e6), small = Math.min(all * .4, .4e6);
  try {
    for (let i = 0; i < 40; i++) game.step(1 / 60); area = box = small; resize(); R.drops.push({ x: .5, y: .5, r: .01, a: .5, v: 0, l: 1 }); for (const x of [1, -1]) R.frame({ ...f, cam: { ...f.cam, fwd: [x * .97, .05, -.2] } });
    const go = performance.now(); area = box = big; resize(); run(1); while (performance.now() - go < 900 && performance.now() - go < 60 * run(3)) ;
    // a ride, with its spray, costs nearly twice as much as the title screen; a third of the time is left free, or the phone heats up and slows down
    const t2 = at(big, 4), t1 = at(small, 4), b = Math.max((t2 - t1) / (big - small), 1e-9), a = Math.max(t1 - b * small, .1); speed = { a: a * 1.9, b: b * 1.75e6 }; const was = store.get('pixels', 0), fits = ms => (ms - speed.a) / speed.b * 1e6;
    area = Math.min(all, Math.max(.75e6, was > 0 ? Math.min(was, Math.max(fits(12.5), was * .75)) : fits(11.5))); if (t1 > 9) game.load = .65;
  } catch { area = Math.min(all, 1.2e6); }
  game.menu(); resize(true);
}
// while playing: pictures that arrive late make the scene a little smaller, a long smooth stretch makes it sharper again.
// The speed measured at the start can be too harsh (a phone busy elsewhere): the real limit is looked for little by little, once, then a margin is kept under it
const LEAST = .6e6; let warm = 0, calm = 0, win = [], tried = null, held = false, stuck = 0, fails = 0, found = store.get('plafond', 0) > 0, cap = (store.get('plafond', 0) || 1e9) * 1.1, late = 0;
function adapt(ms) {
  if (++warm < 8 || ms > 250) return; win.push(ms); if (win.length < 24) return; const o = win.slice().sort((a, b) => a - b), mid = o[12], base = held ? 33.4 : 16.7; late = win.filter(v => v > base * 1.45).length / 24; win = [];
  const set = a => { area = Math.max(LEAST, Math.min(top(), a)); warm = 0; calm = 0; resize(); };
  if (tried) {                                                 // did the last change help?
    const t = tried; tried = null; if (t.up) { if (late > .10) { if (++fails < 2) return set(t.area); fails = 0; found = true; cap = t.area * .92; store.set('plafond', Math.round(cap)); set(cap); return; } }      // once can be a hiccup of the phone, twice is its limit
    else if (Math.abs(mid - 33.3) < 1.6 && Math.abs(t.mid - 33.3) < 1.6) { if (++t.n > 2) { held = true; game.load = t.load; set(t.from); return; } tried = t; }       // fewer pixels and still 30 pictures a second: the phone holds that pace itself (low power mode)
  }
  if (late > .14) { if (area <= LEAST * 1.01) { if (Math.abs(mid - 33.3) < 1.6 && ++stuck > 4) held = true; return; } const t = tried || { from: area, mid, load: game.load, n: 0 }; tried = t; if (area < .8e6) game.load = .7; set(area * (late > .4 ? .76 : .88)); }
  else if (late < .05 && ++calm === 8) store.set('pixels', Math.round(area)); else if (late < .05 && calm >= 6 && area < Math.min(top(), box, cap) * .985) { const now = speed ? speed.a + speed.b * area * 1e-6 : 8, fit = speed ? (11.5 - speed.a) / (speed.b * area * 1e-6) : 2, room = Math.min(now < 9 ? 1.12 : 1.08, fit > .55 && (!found || calm >= 14) ? Math.max(fit, 1.08) : fit); if (room > 1.02) { tried = { area, up: 1 }; set(Math.min(area * room, box, cap)); } }
}
function frame(dt) { game.step(dt); const f = game.frame(); game.vel(f.cam ? game.cam.vel : [0, 0, 0]); R.frame({ ...f, dt }); }
// time moves by whole beats of the screen, so that a clock that trembles does not make the picture tremble
let beat = 16.67, debt = 0; const beats = [];
function steady(ms) {
  if (ms > 5 && ms < 45) { beats.push(ms); if (beats.length > 40) { const o = beats.slice().sort((a, b) => a - b), m = o[10]; beats.length = 0; beat += (m - beat) * (Math.abs(m - beat) > 2 ? 1 : .25); } }
  if (ms > 100) { debt = 0; return ms; } const n = Math.max(1, Math.round((ms + debt * .5) / beat)); let d = n * beat; debt += ms - d; const c = Math.max(-.06 * beat, Math.min(.06 * beat, debt * .08)); d += c; debt -= c; if (Math.abs(debt) > beat * 1.6) { d += debt; debt = 0; } return Math.max(d, 1);
}
function loop(now) { raf = requestAnimationFrame(loop); const ms = Math.min(250, now - last); last = now; if (paused || document.hidden) return; frame(steady(ms) / 1000); adapt(ms); tick(); if (meter) meter(ms); }
// ?mesure shows how the phone copes
let meter = null; if (ask.has('mesure')) { const e = document.createElement('div'); e.id = 'meter'; e.style.cssText = 'position:fixed;left:50%;top:calc(6px + env(safe-area-inset-top));transform:translateX(-50%);z-index:9;font:500 13px/1.3 Kanit,sans-serif;color:#fff;background:rgba(3,24,40,.62);padding:4px 10px;border-radius:9px;pointer-events:none;white-space:pre'; root.append(e); let n = 0, sum = 0, worst = 0; meter = ms => { n++; sum += ms; worst = Math.max(worst, ms); if (n < 60) return; e.textContent = `${(1000 * n / sum).toFixed(0)} images/s · pire ${worst.toFixed(0)} ms · ${R.view.join(' × ')} sur ${R.size.join(' × ')}` + (speed ? ` · ${(speed.a + speed.b * area / 1e6).toFixed(1)} ms` : ''); n = sum = worst = 0; }; }

// ---- score, tricks, messages
// the page is only touched when something to read has changed, and the figures ten times a second: redrawing text on every picture costs the phone more than it shows
let shownScore = -1, shownV = -1, shownMult = 0, shownBar = -1, shownTube = '', readAt = 0, hint = '', hintT = 0; const scoreBox = $('score'), speedBox = $('speed'), multBox = $('mult'), barBox = $('chainBar'), tubeBox = $('tubeT'), flags = {}, flag = (k, v) => { if (flags[k] !== v) { flags[k] = v; root.classList.toggle(k, v); } };
function tick() {
  const now = performance.now(), read = now - readAt > 95; game.shown += (game.score - game.shown) * .18;
  if (read) { readAt = now; const s = Math.round(game.shown), v = Math.round(game.speed * 3.6); if (s !== shownScore) { scoreBox.textContent = nf.format(s); shownScore = s; } if (v !== shownV) { speedBox.textContent = v; shownV = v; } }
  if (game.mult !== shownMult) { shownMult = game.mult; multBox.textContent = '×' + (Number.isInteger(game.mult) ? game.mult : dec.format(game.mult)); } flag('chain', game.mult > 1);
  const bar = game.mult > 1 ? Math.round(Math.max(0, Math.min(1, game.chainT / 4.2)) * 74) : 0; if (bar !== shownBar) { shownBar = bar; barBox.style.transform = `scaleX(${bar / 74})`; }
  flag('tube', game.tube > .5 && game.tubeT > .3); if (read && game.tubeT > .3) { const t = dec.format(game.tubeT) + ' s'; if (t !== shownTube) tubeBox.textContent = shownTube = t; }
  if (root.dataset.screen === 'ride') { if (flips < 2 && game.mode === 'air' && game.air.t > .1) say(touch ? 'Doigt vers le bas : backflip. Vers le haut : frontflip.' : 'Flèche bas : backflip. Flèche haut : frontflip.', 2.2); if (rides < 3) teach(); }
}
function say(t, s = 2.6) { if (hint === t) return; hint = t; $('hint').textContent = t; root.classList.add('hint'); clearTimeout(hintT); hintT = setTimeout(() => { root.classList.remove('hint'); hint = ''; }, s * 1000); }
const taught = {}; function teach() {
  const t = game.rideT, once = (k, x, s) => { if (!taught[k]) { taught[k] = 1; say(x, s); } };
  if (t > .6) once('turn', 'Glisse le doigt à droite pour remonter la vague, à gauche pour redescendre', 4.2); if (t > 6 && game.pos[1] < 1.5 && game.speed > 17) once('up', 'Tu as de la vitesse : remonte à fond vers la crête pour décoller', 3.6);
  if (game.mode === 'air' && flips > 1) once('air', 'En l’air, glisse sur les côtés pour tourner', 3.2); if (t > 24 && game.mode === 'ride') once('tube', 'Glisse vers le bas pour freiner et te laisser rattraper par le tube', 4);
}
let trickT = 0; const hud = {
  trick(name, pts, mult, big) { const e = $('trick'); e.innerHTML = ''; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = name; b.textContent = '+' + nf.format(pts); e.append(a, b); e.className = big ? 'on big' : 'on'; e.style.animation = 'none'; e.offsetWidth; e.style.animation = ''; clearTimeout(trickT); trickT = setTimeout(() => { e.className = ''; }, 1700); audio.event('trick', game.chain); },
  air(v) { root.classList.toggle('air', v && flips < 4); if (ptr) { ptr.x = ptr.px; ptr.y = ptr.py; put(ptr.px, ptr.py); } },       // the stick starts again from the thumb when he takes off and when he lands
  flip() { if (flips < 9) store.set('saltos', ++flips); },
  fall() { $('trick').className = ''; root.classList.remove('hint'); try { navigator.vibrate?.(60); } catch { } },
  over() {
    const s = game.score, rec = s > best; if (rec) { best = s; store.set('record', best); } store.set('rides', ++rides); const why = { mousse: 'La mousse t’a rattrapé', 'lèvre': 'La lèvre t’est tombée dessus', 'réception': 'Réception de travers', salto: 'Salto pas terminé' }[game.why] || 'Chute';
    $('why').textContent = why; $('final').textContent = nf.format(s); $('rec').textContent = rec && s > 0 ? 'Nouveau record' : 'Record : ' + nf.format(best); $('rec').className = rec && s > 0 ? 'new' : ''; $('stAir').textContent = dec.format(game.best.air) + ' s'; $('stTube').textContent = dec.format(game.best.tube) + ' s'; $('stSpeed').textContent = Math.round(game.best.speed * 3.6) + ' km/h'; $('stTricks').textContent = game.best.tricks; screen_('end'); if (!matchMedia('(pointer:coarse)').matches) setTimeout(() => $('again').focus({ preventScroll: true }), 350);
  },
};
function showBest() { $('best').textContent = best ? 'Record : ' + nf.format(best) : ''; }
function start() { if (area < box * .58 || area > box * .96 && box < top() * .97) resize(true); audio.unlock(); game.input.steer = game.input.lift = 0; game.input.hold = false; ptr = null; game.start(); shownScore = -1; root.classList.remove('hint'); hint = ''; $('trick').className = ''; root.classList.remove('air'); screen_('ride'); }
function pause(v) { if (root.dataset.screen !== 'ride' && root.dataset.screen !== 'pause') return; paused = v; screen_(v ? 'pause' : 'ride'); audio.hush(v); }

// ---- one thumb anywhere on the screen
let ptr = null; const ring = $('ring'), knob = $('knob');
const put = (x, y) => { ptr.px = x; ptr.py = y; const I = game.input, m = Math.min(innerWidth, innerHeight), rx = Math.max(46, m * .15), dx = x - ptr.x, dy = y - ptr.y, k = Math.hypot(dx, dy) / rx; if (k > 1.25) { ptr.x = x - dx / k * 1.25; ptr.y = y - dy / k * 1.25; } const q = v => { const a = Math.abs(v); return a < .10 ? 0 : Math.sign(v) * Math.min(1, (a - .10) / .8); }; I.steer = q((x - ptr.x) / rx); I.lift = q(-(y - ptr.y) / rx * .9); ring.style.transform = `translate(${ptr.x}px,${ptr.y}px)`; knob.style.transform = `translate(${x}px,${y}px)`; };
canvas.addEventListener('pointerdown', e => { if (!game || root.dataset.screen !== 'ride') return; e.preventDefault(); audio.unlock(); if (ptr) { game.input.hold = true; return; } ptr = { id: e.pointerId, x: e.clientX, y: e.clientY }; game.input.hold = true; put(e.clientX, e.clientY); root.classList.add('touch'); try { canvas.setPointerCapture(e.pointerId); } catch { } });
canvas.addEventListener('pointermove', e => { if (ptr && e.pointerId === ptr.id) { e.preventDefault(); put(e.clientX, e.clientY); } });
const end = e => { if (ptr && e.pointerId === ptr.id) { ptr = null; game.input.steer = game.input.lift = 0; game.input.hold = false; root.classList.remove('touch'); } }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
for (const t of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(t, e => { if (e.target === canvas || t === 'gesturestart' || t === 'touchmove') e.preventDefault(); }, { passive: false });
const keys = {}; const onKey = () => { if (!game) return; const l = keys.ArrowLeft || keys.KeyA || keys.KeyQ, r = keys.ArrowRight || keys.KeyD, u = keys.ArrowUp || keys.KeyW || keys.KeyZ, d = keys.ArrowDown || keys.KeyS; game.input.steer = (r ? 1 : 0) - (l ? 1 : 0); game.input.lift = (u ? 1 : 0) - (d ? 1 : 0); game.input.hold = !!keys.Space; };
addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && root.dataset.screen === 'ride') e.preventDefault(); if (e.code === 'KeyP' || e.code === 'Escape') pause(!paused); if (e.code === 'KeyM') toggleSound(); onKey(); }); addEventListener('keyup', e => { delete keys[e.code]; onKey(); });

const showSound = off => { root.dataset.sound = off ? 'off' : 'on'; for (const b of document.querySelectorAll('.snd')) { b.setAttribute('aria-pressed', String(!off)); b.textContent = off ? 'Son coupé' : 'Son activé'; } };
function toggleSound() { const off = root.dataset.sound !== 'off'; audio.unlock(); audio.mute(off); store.set('muet', off); showSound(off); }
if (store.get('muet', false)) { audio.mute(true); showSound(true); }
$('go').onclick = start; $('again').onclick = start; $('resume').onclick = () => pause(false); $('quit').onclick = () => { paused = false; audio.hush(false); game.menu(); showBest(); screen_('title'); }; $('home').onclick = () => { game.menu(); showBest(); screen_('title'); }; $('pause').onclick = () => pause(true); for (const b of document.querySelectorAll('.snd')) b.onclick = toggleSound;
addEventListener('resize', () => { resize(true); setTimeout(() => resize(), 250); }); addEventListener('orientationchange', () => setTimeout(() => resize(), 300)); document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); audio.hush(true); } else if (!paused) audio.hush(false); last = performance.now(); warm = 0; win = []; });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (performance.now() > 20000) return location.reload(); cancelAnimationFrame(raf); screen_('load'); fail('L’image s’est coupée. Recharge la page pour reprendre.'); });
boot();
