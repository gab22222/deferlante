// Start-up, touch controls, display of the score.
import { createRenderer } from './render.js';
import { loadSurfer } from './surfer.js';
import { createSpray } from './spray.js';
import { createTrail } from './trail.js';
import { createAudio } from './audio.js';
import { createGame } from './game.js';

const $ = id => document.getElementById(id), root = document.body, canvas = $('sea'), nf = new Intl.NumberFormat('fr-FR'), dec = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('deferlante.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('deferlante.' + k, JSON.stringify(v)); } catch { } } };
let game, R, audio = createAudio(), paused = false, best = store.get('record', 0), rides = store.get('rides', 0), scale = 1, raf = 0, last = 0;
const screen_ = s => { root.dataset.screen = s; };
const progress = v => { $('bar').style.width = Math.round(v * 100) + '%'; };

async function boot() {
  try {
    const img = new Image(); img.src = 'assets/sky.webp'; progress(.15); await img.decode(); progress(.55); await new Promise(r => setTimeout(r, 30));
    const touch = matchMedia('(pointer:coarse)').matches; R = createRenderer(canvas, img, { quality: touch ? .85 : 1 }); if (!R) return fail("Ce navigateur ne sait pas afficher la 3D (WebGL 2). Sur iPhone, il faut iOS 15 ou plus récent.");
    progress(.8); const surfer = await loadSurfer(R.gl, 'assets/surfer.json'), spray = createSpray(R.gl, R), trail = createTrail(R.gl); R.trail = trail; R.shade = surfer.shade; let camVel = [0, 0, 0];
    R.extra.before.push(() => surfer.drawShade()); R.extra.opaque.push(u => surfer.draw(u)); R.extra.blend.push(u => spray.draw(u, camVel));
    game = createGame({ surfer, spray, trail, renderer: R, audio, on: hud }); game.vel = v => { camVel = v; }; resize(); progress(1); screen_('title'); showBest(); window.jeu = { game, R, spray, surfer, trail, frame, resize, tick, hud };
    if (!new URLSearchParams(location.search).has('arret')) raf = requestAnimationFrame(loop); performance.mark?.('pret'); document.dispatchEvent(new Event('pret'));
  } catch (e) { console.error(e); fail("Le jeu n'a pas pu se charger. Recharge la page pour réessayer."); }
}
function fail(t) { $('loadText').textContent = t; $('bar').parentElement.hidden = true; }

// ---- size of the picture: as sharp as the phone can draw smoothly
function resize() {
  const w = Math.max(innerWidth, 1), h = Math.max(innerHeight, 1), dpr = Math.min(devicePixelRatio || 1, 3), most = 1.55e6, k = Math.max(Math.min(dpr, Math.sqrt(most / (w * h))) * scale, 240 / Math.min(w, h)), W = Math.round(w * k / 2) * 2, H = Math.round(h * k / 2) * 2;
  if (!R) return; if (R.size[0] !== W || R.size[1] !== H) R.resize(W, H); if (game) game.portrait = h > w * 1.05; root.classList.toggle('portrait', h > w);
}
let slow = 0, fast = 0, warm = 0, acc = 0, cnt = 0, was = null, held = false;
function adapt(ms) {
  if (++warm < 40 || ms > 200) return; acc += ms; if (++cnt < 30) return; const m = acc / cnt; acc = cnt = 0;
  if (was) {                                                   // fewer pixels but still 30 images a second: the phone holds that pace itself (low power mode), so the sharp picture comes back
    const w = was; was = null; if (Math.abs(m - 33.3) < 1.4 && Math.abs(w.m - 33.3) < 1.4) { held = true; scale = w.scale; game.load = w.load; slow = 0; warm = 0; resize(); return; }
  }
  if (m > (held ? 40 : 22)) { slow++; fast = 0; } else if (m < (held ? 34.6 : 17.6)) { fast++; slow = 0; } else slow = fast = 0;
  if (slow >= 2 && scale > .5) { was = { m, scale, load: game.load }; scale = Math.max(.5, scale * (m > 34 ? .74 : .82)); game.load = scale < .7 ? .6 : .8; slow = 0; warm = 0; resize(); } else if (fast >= 14 && scale < 1 && !adapt.done) { scale = Math.min(1, scale * 1.1); fast = 0; warm = 0; adapt.done = scale > .95; resize(); }
}
function frame(dt) { game.step(dt); const f = game.frame(); game.vel(f.cam ? game.cam.vel : [0, 0, 0]); R.frame({ ...f, dt }); }
function loop(now) { raf = requestAnimationFrame(loop); const ms = Math.min(250, now - last); last = now; if (paused || document.hidden) return; frame(ms / 1000); adapt(ms); tick(); }

// ---- score, tricks, messages
let shownScore = -1, shownV = -1, hint = '', hintT = 0;
function tick() {
  const s = Math.round(game.shown += (game.score - game.shown) * .18); if (s !== shownScore) { $('score').textContent = nf.format(s); shownScore = s; } const v = Math.round(game.speed * 3.6); if (Math.abs(v - shownV) > 0) { $('speed').textContent = v; shownV = v; }
  $('mult').textContent = '×' + (Number.isInteger(game.mult) ? game.mult : dec.format(game.mult)); root.classList.toggle('chain', game.mult > 1); $('chainBar').style.transform = `scaleX(${Math.max(0, Math.min(1, game.chainT / 4.2))})`;
  root.classList.toggle('tube', game.tube > .5 && game.tubeT > .3); if (game.tubeT > .3) $('tubeT').textContent = dec.format(game.tubeT) + ' s';
  if (root.dataset.screen === 'ride' && rides < 3) teach();
}
function say(t, s = 2.6) { if (hint === t) return; hint = t; $('hint').textContent = t; root.classList.add('hint'); clearTimeout(hintT); hintT = setTimeout(() => { root.classList.remove('hint'); hint = ''; }, s * 1000); }
const taught = {}; function teach() {
  const t = game.rideT, once = (k, x, s) => { if (!taught[k]) { taught[k] = 1; say(x, s); } };
  if (t > .6) once('turn', 'Glisse le doigt à droite pour remonter la vague, à gauche pour redescendre', 4.2); if (t > 6 && game.pos[1] < 1.5 && game.speed > 17) once('up', 'Tu as de la vitesse : remonte à fond vers la crête pour décoller', 3.6);
  if (game.mode === 'air') once('air', 'En l’air : glisse pour tourner, relâche avant de toucher l’eau', 3.2); if (t > 24 && game.mode === 'ride') once('tube', 'Glisse vers le bas pour freiner et te laisser rattraper par le tube', 4);
}
let trickT = 0; const hud = {
  trick(name, pts, mult, big) { const e = $('trick'); e.innerHTML = ''; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = name; b.textContent = '+' + nf.format(pts); e.append(a, b); e.className = big ? 'on big' : 'on'; e.style.animation = 'none'; e.offsetWidth; e.style.animation = ''; clearTimeout(trickT); trickT = setTimeout(() => { e.className = ''; }, 1700); audio.event('trick', game.chain); },
  fall() { $('trick').className = ''; root.classList.remove('hint'); try { navigator.vibrate?.(60); } catch { } },
  over() {
    const s = game.score, rec = s > best; if (rec) { best = s; store.set('record', best); } store.set('rides', ++rides); const why = { mousse: 'La mousse t’a rattrapé', 'lèvre': 'La lèvre t’est tombée dessus', 'réception': 'Réception de travers' }[game.why] || 'Chute';
    $('why').textContent = why; $('final').textContent = nf.format(s); $('rec').textContent = rec && s > 0 ? 'Nouveau record' : 'Record : ' + nf.format(best); $('rec').className = rec && s > 0 ? 'new' : ''; $('stAir').textContent = dec.format(game.best.air) + ' s'; $('stTube').textContent = dec.format(game.best.tube) + ' s'; $('stSpeed').textContent = Math.round(game.best.speed * 3.6) + ' km/h'; $('stTricks').textContent = game.best.tricks; screen_('end'); if (!matchMedia('(pointer:coarse)').matches) setTimeout(() => $('again').focus({ preventScroll: true }), 350);
  },
};
function showBest() { $('best').textContent = best ? 'Record : ' + nf.format(best) : ''; }
function start() { audio.unlock(); game.input.steer = game.input.lift = 0; game.input.hold = false; ptr = null; game.start(); shownScore = -1; root.classList.remove('hint'); hint = ''; $('trick').className = ''; screen_('ride'); }
function pause(v) { if (root.dataset.screen !== 'ride' && root.dataset.screen !== 'pause') return; paused = v; screen_(v ? 'pause' : 'ride'); audio.hush(v); }

// ---- one thumb anywhere on the screen
let ptr = null; const ring = $('ring'), knob = $('knob');
const put = (x, y) => { const I = game.input, m = Math.min(innerWidth, innerHeight), rx = Math.max(46, m * .15), dx = x - ptr.x, dy = y - ptr.y, k = Math.hypot(dx, dy) / rx; if (k > 1.25) { ptr.x = x - dx / k * 1.25; ptr.y = y - dy / k * 1.25; } const q = v => { const a = Math.abs(v); return a < .10 ? 0 : Math.sign(v) * Math.min(1, (a - .10) / .8); }; I.steer = q((x - ptr.x) / rx); I.lift = q(-(y - ptr.y) / rx * .9); ring.style.transform = `translate(${ptr.x}px,${ptr.y}px)`; knob.style.transform = `translate(${x}px,${y}px)`; };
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
addEventListener('resize', () => { resize(); setTimeout(resize, 250); }); addEventListener('orientationchange', () => setTimeout(resize, 300)); document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); audio.hush(true); } else if (!paused) audio.hush(false); last = performance.now(); });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (performance.now() > 20000) return location.reload(); cancelAnimationFrame(raf); screen_('load'); fail('L’image s’est coupée. Recharge la page pour reprendre.'); });
boot();
