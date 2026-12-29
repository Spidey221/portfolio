import { createArm } from './arm.js';
import { projects, toolkit, links } from './data.js';
import * as pcb from './backgrounds/pcb.js';
import * as lidar from './backgrounds/lidar.js';
import * as scope from './backgrounds/scope.js';
import * as sonar from './backgrounds/sonar.js';

const $ = (s) => document.querySelector(s);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

// ---------- Content ----------
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

$('#work-list').innerHTML = projects
  .map(
    (p) => `
  <li class="work-item" id="p-${p.id}">
    <button class="work-toggle" type="button" aria-expanded="false" aria-controls="panel-${p.id}">
      <span class="work-name">${esc(p.name)}</span>
      <span class="work-summary">${esc(p.summary)}</span>
      <span class="status" data-s="${p.status}">${esc(p.statusLabel)}</span>
      <span class="plus" aria-hidden="true"></span>
    </button>
    <div class="work-panel" id="panel-${p.id}" role="region" aria-label="${esc(p.name)} details">
      <div>
        <div class="spec">
          <section><h3>What it does</h3><p>${esc(p.does)}</p></section>
          <section><h3>How it’s built</h3><p>${esc(p.built)}</p></section>
          <section><h3>Where it stands</h3><p>${esc(p.notes)}</p></section>
          <div class="stack" aria-label="Stack">${p.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
        </div>
      </div>
    </div>
  </li>`
  )
  .join('');

document.querySelectorAll('.work-toggle').forEach((btn) => {
  const panel = btn.nextElementSibling;
  panel.inert = true;
  btn.addEventListener('click', () => toggleProject(btn.closest('.work-item')));
});

let lastOpened = null; // the PCB background routes its pulses towards this project
function toggleProject(item, force) {
  const btn = item.querySelector('.work-toggle');
  const panel = item.querySelector('.work-panel');
  const open = force ?? !item.classList.contains('open');
  item.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', String(open));
  panel.inert = !open;
  if (open) lastOpened = item;
  else if (lastOpened === item) lastOpened = document.querySelector('.work-item.open');
}

$('#toolkit-grid').innerHTML = toolkit
  .map((g) => `<div><h3>${esc(g.group)}</h3><ul>${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`)
  .join('');

const emailLink = $('#email-link');
emailLink.href = `mailto:${links.email}`;
emailLink.textContent = links.email;
$('#contact-links').innerHTML = [
  ['GitHub', links.github],
  ['LinkedIn', links.linkedin],
  ['Download CV', links.cv],
]
  .filter(([, href]) => href)
  .map(([label, href]) => `<li><a href="${href}" ${href.startsWith('http') ? 'target="_blank" rel="noopener"' : 'download'}>${label}</a></li>`)
  .join('');

// ---------- Top bar ----------
// Each screen scrolls inside its own container, so watch those (scroll doesn't bubble: capture it)
const topbar = $('.topbar');
const scrollerOf = (name) => screens[name]?.querySelector('.screen-scroll');
const updateTopbar = () => topbar.classList.toggle('scrolled', (scrollerOf(current)?.scrollTop ?? 0) > 10);
document.addEventListener('scroll', updateTopbar, { capture: true, passive: true });

// ---------- Arm ----------
const logEl = $('#log');
function pushLog(text) {
  const li = document.createElement('li');
  li.textContent = text;
  logEl.append(li);
  while (logEl.children.length > 3) logEl.firstElementChild.remove();
}

if (coarse) $('#hint').textContent = 'Tap the floor to move the arm. Tap a block to pick it up.';

const deg = (r) => `${((r * 180) / Math.PI).toFixed(1)}°`;
const mm = (v) => `${Math.round(v * 1000)} mm`;
const t = {
  mode: $('#t-mode'),
  j1: $('#t-j1'),
  j2: $('#t-j2'),
  j3: $('#t-j3'),
  j4: $('#t-j4'),
  x: $('#t-x'),
  y: $('#t-y'),
  z: $('#t-z'),
  g: $('#t-g'),
};

let arm = null;
try {
  arm = createArm($('#arm'), {
    reducedMotion,
    onLog: pushLog,
    onTelemetry: ({ joints, tip, gripper, mode }) => {
      t.j1.textContent = deg(joints.j1);
      t.j2.textContent = deg(joints.j2);
      t.j3.textContent = deg(joints.j3);
      t.j4.textContent = deg(joints.j4);
      t.x.textContent = mm(tip.x);
      t.y.textContent = mm(tip.y);
      t.z.textContent = mm(tip.z);
      t.g.textContent = gripper;
      t.mode.textContent = mode;
      t.mode.classList.toggle('seq', mode === 'sequence');
    },
  });
} catch (err) {
  console.error(err);
  $('#hint').textContent = 'The 3D arm needs WebGL, which this browser has turned off.';
  $('.telemetry').hidden = true;
}

// ---------- Screens and hash routing ----------
const SCREENS = ['home', 'work', 'about', 'toolkit', 'contact'];
const TITLES = { work: 'Work', about: 'About', toolkit: 'Toolkit', contact: 'Contact' };
const baseTitle = document.title;
const screens = Object.fromEntries([...document.querySelectorAll('[data-screen]')].map((s) => [s.dataset.screen, s]));
const wipeLine = $('.wipe-line');
const keysEl = $('#keys');
const WIPE_MS = 320;

// Each section's background: start(canvas, opts) / stop()
const backgrounds = {
  work: { mod: pcb, opts: { getTarget: () => (lastOpened?.classList.contains('open') ? lastOpened.getBoundingClientRect() : null) } },
  about: { mod: lidar },
  toolkit: { mod: scope },
  contact: { mod: sonar, opts: { getEcho: () => emailLink.getBoundingClientRect() } },
};

let current = null;
let wipe = null; // { anim, line, done } while a transition is running

// "#/work" -> "work"; "", "#", "#/" -> home; anything else is unknown (null)
function parseHash(hash) {
  const m = /^#\/?([a-z]*)\/?$/.exec(hash || '');
  if (!hash || hash === '#') return 'home';
  if (!m) return null;
  const name = m[1] || 'home';
  return SCREENS.includes(name) ? name : null;
}

function show(name, { focus = true, focusEl = null } = {}) {
  if (name === current) {
    if (focusEl) focusEl.focus({ preventScroll: true });
    return;
  }
  if (wipe) {
    // a new navigation interrupts the running wipe: jump it to the end
    wipe.anim.cancel();
    wipe.line.cancel();
    wipe.done();
  }
  const prev = current ? screens[current] : null;
  const prevName = current;
  const next = screens[name];
  current = name;

  next.hidden = false;
  if (name === 'home') arm?.setActive(true);
  // a background failing must never break navigation
  try {
    if (prevName) backgrounds[prevName]?.mod.stop();
    const bg = backgrounds[name];
    if (bg) bg.mod.start(next.querySelector('.screen-bg'), bg.opts);
  } catch (err) {
    console.error(err);
  }

  document.title = TITLES[name] ? `${TITLES[name]} · ${baseTitle}` : baseTitle;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  keysEl.textContent = name === 'home' ? '↑↓ select · Enter open · Esc back' : '↑↓ scroll · Esc back';
  updateTopbar();

  const done = () => {
    wipe = null;
    next.classList.remove('entering');
    next.style.clipPath = '';
    if (prev) prev.hidden = true;
    // first paint (e.g. a deep link to #/work): Home is visible in the HTML, so hide all the others
    else Object.values(screens).forEach((s) => (s.hidden = s !== next));
    if (name !== 'home') arm?.setActive(false); // pause the arm's render loop off Home
    if (focusEl) focusEl.focus({ preventScroll: true });
    else if (focus) next.querySelector('[data-heading]')?.focus({ preventScroll: true });
  };

  if (!prev || reducedMotion) return done(); // first paint, or reduced motion: instant cut

  // horizontal scanline wipe: the new screen is revealed top-down behind a moving line
  next.classList.add('entering');
  const timing = { duration: WIPE_MS, easing: 'cubic-bezier(0.55, 0, 0.35, 1)' };
  const anim = next.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], timing);
  const line = wipeLine.animate(
    [
      { transform: 'translateY(0)', opacity: 1 },
      { transform: `translateY(${innerHeight + 2}px)`, opacity: 1 },
    ],
    timing
  );
  wipe = { anim, line, done };
  anim.onfinish = done;
}

function route({ focus = true } = {}) {
  const name = parseHash(location.hash);
  if (name === null) {
    // unknown hash: go Home and tidy the URL
    window.history.replaceState(null, '', '#/'); // window.: the console's `history` array shadows it
    return show('home', { focus });
  }
  show(name, { focus });
}

function navigate(name, opts) {
  const hash = name === 'home' ? '#/' : `#/${name}`;
  if (location.hash !== hash) location.hash = hash; // adds a history entry; hashchange is then a no-op
  show(name, opts);
}

addEventListener('hashchange', () => route());
route({ focus: false });

// Keyboard: arrows move through the Home menu, Esc or Backspace go back to Home
const menuLinks = [...document.querySelectorAll('[data-menu]')];
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const el = document.activeElement;
  const typing = /INPUT|TEXTAREA|SELECT/.test(el?.tagName) || el?.isContentEditable;
  if (typing || !consoleEl.hidden) return;
  if (current !== 'home' && (e.key === 'Escape' || e.key === 'Backspace')) {
    e.preventDefault();
    navigate('home');
    return;
  }
  if (current === 'home' && el?.id !== 'arm') {
    const i = menuLinks.indexOf(el);
    const down = e.key === 'ArrowDown' || (i >= 0 && e.key === 'ArrowRight');
    const up = e.key === 'ArrowUp' || (i >= 0 && e.key === 'ArrowLeft');
    if (!down && !up) return;
    e.preventDefault();
    const n = menuLinks.length;
    const j = i < 0 ? (down ? 0 : n - 1) : (i + (down ? 1 : -1) + n) % n;
    menuLinks[j].focus();
  }
});

// ---------- Console ----------
const consoleEl = $('#console');
const out = $('#console-out');
const input = $('#console-in');
let lastFocus = null;
const history = [];
let hIndex = 0;

function print(html, cls = '') {
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.innerHTML = html;
  out.append(div);
  out.scrollTop = out.scrollHeight;
}

function openConsole() {
  if (!consoleEl.hidden) return;
  lastFocus = document.activeElement;
  consoleEl.hidden = false;
  if (!out.childElementCount) {
    print('Nikunj’s lab console. Type <span class="cmd">help</span> to see what it can do.', 'muted');
  }
  input.focus();
}
function closeConsole() {
  consoleEl.hidden = true;
  lastFocus?.focus?.();
}

const goto = (id) => {
  consoleEl.hidden = true; // close without restoring focus: the new screen takes it
  navigate(id === 'top' ? 'home' : id);
};

const commands = {
  help: () =>
    print(
      [
        'whoami            who built this',
        'ls                list projects',
        'open &lt;project&gt;    expand a project, e.g. open trustcase',
        'goto &lt;section&gt;    work, about, toolkit or contact',
        'grab              make the arm pick up or place a block',
        'home              re-run the arm’s homing sequence',
        'contact           ways to reach me',
        'clear             clear the console',
      ].join('\n')
    ),
  whoami: () =>
    print('Nikunj Agrawal. Computer engineering student in Mumbai.\nRobotics, embedded systems and hardware security.'),
  ls: () => print(projects.map((p) => `${p.id.padEnd(16)} ${esc(p.statusLabel.toLowerCase())}`).join('\n')),
  open: (arg) => {
    if (!arg) return print('Usage: open &lt;project&gt;. Run ls to see project names.', 'muted');
    const q = arg.toLowerCase();
    const p = projects.find((x) => x.id === q || x.id.startsWith(q) || x.name.toLowerCase().includes(q));
    if (!p) return print(`No project matches “${esc(arg)}”. Run ls to see project names.`, 'muted');
    const item = document.getElementById(`p-${p.id}`);
    toggleProject(item, true);
    consoleEl.hidden = true;
    navigate('work', { focusEl: item.querySelector('.work-toggle') });
    item.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  },
  goto: (arg) => {
    const ids = ['work', 'about', 'toolkit', 'contact', 'top', 'home'];
    if (!ids.includes(arg)) return print('Usage: goto work, about, toolkit or contact.', 'muted');
    goto(arg);
  },
  grab: () => {
    if (!arm) return print('The arm is offline: WebGL is unavailable.', 'muted');
    goto('top');
    setTimeout(() => arm.grab(), 400);
  },
  home: () => {
    if (!arm) return print('The arm is offline: WebGL is unavailable.', 'muted');
    goto('top');
    setTimeout(() => arm.home(), 400);
  },
  contact: () =>
    print(
      `Email     <a href="mailto:${links.email}">${links.email}</a>\nGitHub    <a href="${links.github}" target="_blank" rel="noopener">${links.github}</a>\nLinkedIn  <a href="${links.linkedin}" target="_blank" rel="noopener">${links.linkedin}</a>`
    ),
  clear: () => (out.innerHTML = ''),
  sudo: (arg) => {
    if (/hire/.test(arg)) {
      print('Permission granted. Opening your email client…');
      setTimeout(() => (location.href = `mailto:${links.email}?subject=Let%E2%80%99s%20talk`), 600);
    } else print('Nice try. Only one sudo command works here.', 'muted');
  },
};

$('#console-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = input.value.trim();
  input.value = '';
  if (!raw) return;
  history.push(raw);
  hIndex = history.length;
  print(`<span class="cmd">$ ${esc(raw)}</span>`);
  const [cmd, ...rest] = raw.split(/\s+/);
  const fn = commands[cmd.toLowerCase()];
  if (fn) fn(rest.join(' '));
  else print(`Unknown command: ${esc(cmd)}. Type help for the list.`, 'muted');
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' && history.length) {
    e.preventDefault();
    hIndex = Math.max(0, hIndex - 1);
    input.value = history[hIndex];
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    hIndex = Math.min(history.length, hIndex + 1);
    input.value = history[hIndex] ?? '';
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const m = Object.keys(commands).find((c) => c.startsWith(input.value));
    if (m) input.value = m + ' ';
  }
});

document.querySelectorAll('[data-open-console]').forEach((b) => b.addEventListener('click', openConsole));
document.querySelectorAll('[data-close-console]').forEach((b) => b.addEventListener('click', closeConsole));
consoleEl.addEventListener('click', (e) => {
  if (e.target === consoleEl) closeConsole();
});

addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName);
  if (e.key === '/' && !typing && consoleEl.hidden) {
    e.preventDefault();
    openConsole();
  } else if (e.key === 'Escape' && !consoleEl.hidden) {
    closeConsole();
  }
});
