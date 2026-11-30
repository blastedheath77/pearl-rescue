// Audio debug overlay, toggled with the backtick (`) key.
// Logs every slot as it fires and shows which of the 32 slots the game has
// triggered this session. Click a slot to audition it.

export function setupDebug(audio, manifest, { onUnlockAll, onRescueAll, adaptive, getDanger } = {}) {
  const panel = document.createElement('aside');
  panel.className = 'debug';
  panel.hidden = true;
  panel.innerHTML = `
    <header><b>Audio debug</b><span class="meta" data-ref="state"></span><button type="button" data-ref="close" data-sound="none">✕</button></header>
    <div class="meta" data-ref="count"></div>
    <div class="slots" data-ref="slots"></div>
    <div class="adaptive">
      <div><b>Adaptive music</b> <span class="meta" data-ref="danger"></span></div>
      <div class="meter"><span data-ref="meter"></span></div>
      <div class="meta" data-ref="amInfo"></div>
      <label><input type="checkbox" data-ref="quantise" /> Quantise fades to bar</label>
    </div>
    <div><button type="button" data-ref="clear" data-sound="none">Clear log</button>
      <button type="button" data-ref="unlock" data-sound="none">Unlock all levels</button> <button type="button" data-ref="rescue" data-sound="none">Rescue all creatures</button></div>
    <ul class="log" data-ref="log"></ul>`;
  document.body.appendChild(panel);
  const ref = (name) => panel.querySelector(`[data-ref="${name}"]`);

  const fired = new Set();
  const buttons = new Map();
  const t0 = performance.now();
  let auditioning = false;

  for (const def of manifest.slots) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.sound = 'none';
    b.title = `${def.tier.toUpperCase()} · ${def.playsWhen}\nClick to audition`;
    b.innerHTML = `${def.tier === 'extra' ? '<span class="x">+</span>' : ''}${def.id}`;
    b.addEventListener('click', () => {
      audio.unlock();
      auditioning = true;
      // Loops toggle on and off; one-shots just play.
      const slot = audio.slots.get(def.id);
      if (def.defaults.loop && slot.voices.some((v) => !v.ended)) audio.stop(def.id, 0.3);
      else audio.play(def.id);
      auditioning = false;
    });
    buttons.set(def.id, b);
    ref('slots').appendChild(b);
  }

  const updateCount = () => {
    ref('count').textContent = `Fired by the game this session: ${fired.size} / ${manifest.slots.length} slots (+ = Extra tier)`;
  };
  updateCount();

  audio.onPlay(({ id, status, cents, time, note: extra }) => {
    const b = buttons.get(id);
    const sounded = status === 'played' || status === 'fade in';
    if (!auditioning && sounded && !fired.has(id)) {
      fired.add(id);
      b?.classList.add('fired');
      updateCount();
    }
    if (b && sounded) {
      b.classList.add('flash');
      setTimeout(() => b.classList.remove('flash'), 120);
    }
    const li = document.createElement('li');
    const secs = ((time - t0) / 1000).toFixed(2).padStart(7, ' ');
    let note = '';
    if (status === 'cooldown') note = '<span class="skip">(cooldown)</span>';
    else if (status === 'empty') note = '<span class="empty">(empty slot)</span>';
    else if (status !== 'played') note = `<span class="skip">(${status}${extra ? `, ${extra}` : ''})</span>`;
    else if (cents) note = `<span class="skip">${cents > 0 ? '+' : ''}${cents}c</span>`;
    li.innerHTML = `<span class="t">${secs}</span><span>${auditioning ? '▶ ' : ''}${id}</span>${note}`;
    const log = ref('log');
    log.prepend(li);
    while (log.children.length > 60) log.lastChild.remove();
  });

  const refreshState = () => {
    ref('state').textContent = audio.ctx ? `ctx: ${audio.ctx.state}` : 'ctx: locked';
    if (!adaptive) return;
    const s = adaptive.settings;
    const level = adaptive.tensionLevel();
    ref('danger').textContent = getDanger?.() ? '· DANGER' : '· safe';
    ref('meter').style.width = `${Math.round(level * 100)}%`;
    const mismatch = adaptive.stemMismatch();
    ref('amInfo').textContent =
      `tension ${Math.round(level * 100)}% · fade in ${s.fadeInSec}s / out ${s.fadeOutSec}s · ${s.bpm} BPM, ${s.beatsPerBar}/bar` +
      (mismatch ? ` · ⚠ stems differ: ${mismatch.base.toFixed(2)}s vs ${mismatch.tension.toFixed(2)}s` : '');
    ref('quantise').checked = s.quantiseToBar;
  };

  const toggle = () => {
    panel.hidden = !panel.hidden;
    refreshState();
  };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote' || e.key === '`') {
      e.preventDefault();
      toggle();
    }
  });
  ref('close').addEventListener('click', toggle);
  ref('clear').addEventListener('click', () => ref('log').replaceChildren());
  ref('unlock').addEventListener('click', () => onUnlockAll?.());
  ref('rescue').addEventListener('click', () => onRescueAll?.());
  ref('quantise').addEventListener('change', (e) => {
    if (adaptive) adaptive.settings.quantiseToBar = e.target.checked;
  });
  setInterval(() => !panel.hidden && refreshState(), 100);

  return { toggle };
}
