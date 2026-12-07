/* Превью-песочница состояний Dark Heresy (1 изд.).
   Автономная страница: не обращается к API/localStorage и не меняет лист персонажа. */
(function () {
  "use strict";

  const TB = 3;              // Бонус Выносливости тестового персонажа
  const MAX_WOUNDS = 12;
  const UNCONSCIOUS_MIN = Math.max(0, 10 - TB); // минут при потере сознания от усталости

  const STUN_ATTACK_BONUS = "+20";
  const BLOOD_ROLL_DEATH = 8; // d10 >= 8 => смерть? Правило: выпавшая 8.
  const FIRE_WOUNDS_DIE = 10; // 1d10 ран за раунд

  const state = {
    wounds: MAX_WOUNDS,
    fatigue: 0,
    stunned: false,
    bleeding: false,
    onFire: false,
    fearLevel: 0,        // 0..4 — последний выбранный уровень страха
    shock: null,         // строка — активный эффект шока
    unconscious: false,
    dead: false,
    log: []
  };

  const $ = (id) => document.getElementById(id);
  const die = (n) => 1 + Math.floor(Math.random() * n);

  function log(msg, cls) {
    const time = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    state.log.unshift({ time, msg, cls });
    if (state.log.length > 60) state.log.pop();
    renderLog();
  }

  function renderLog() {
    const box = $("sp-log");
    box.innerHTML = state.log.map((e) =>
      `<div class="${e.cls || ""}"><small>${e.time}</small> — ${e.msg}</div>`
    ).join("") || "<small>Пока тихо. Добавь состояние или брось кубик.</small>";
  }

  function renderStatus() {
    $("sp-wounds").textContent = state.wounds;
    $("sp-fatigue").textContent = state.fatigue;

    const active = [];
    if (state.dead) active.push({ name: "Погиб", note: "Персонаж удалён из сцены. Сбрось песочницу." });
    if (state.unconscious) active.push({ name: "Без сознания", note: `Отключка на ${UNCONSCIOUS_MIN} мин (10 − БВ). Долгий отдых снимает.` });
    if (state.onFire) active.push({ name: "Охвачен огнём", note: "Каждый раунд: 1d10 ран + 1 уровень усталости; броня не учитывается." });
    if (state.bleeding) active.push({ name: "Кровотечение", note: "В начале каждого твоего хода: бросок d10; при 8 — смерть." });
    if (state.stunned) active.push({ name: "Оглушение", note: "Не может действовать (даже Реакции). Атаки по нему +20." });
    if (state.shock) active.push({ name: "Шок", note: state.shock });
    if (state.fatigue > 0) active.push({ name: `Усталость ${state.fatigue}`, note: `−${state.fatigue * 10} ко всем тестам. Лимит: ${TB} (БВ).` });

    const box = $("sp-active");
    box.innerHTML = active.length
      ? active.map((a) => `<div class="sp-state-card active"><div class="sp-state-head"><b>${a.name}</b></div><p>${a.note}</p></div>`).join("")
      : "<div class='sp-state-card'><p>Состояний нет. Персонаж в порядке.</p></div>";
    box.classList.toggle("sp-dead", state.dead);
  }

  function hurt(n) {
    state.wounds = Math.max(0, state.wounds - n);
    if (state.wounds === 0 && !state.dead) {
      state.dead = true;
      log("Раны упали до 0 — персонаж погиб.", "bad");
    }
  }

  // ---------- Усталость ----------
  function fatigueAdd(n) {
    if (state.dead) return;
    state.fatigue += n;
    log(`Усталость: +${n} уровень(ей) → ${state.fatigue}. Штраф ко всем тестам: −${state.fatigue * 10}.`);
    if (state.fatigue > TB && !state.unconscious) {
      state.unconscious = true;
      log(`Лимит БВ (${TB}) превышен — потеря сознания на ${UNCONSCIOUS_MIN} мин.`, "bad");
    }
    renderAll();
  }
  function fatigueRest(hours) {
    if (state.dead || state.fatigue === 0) return;
    const before = state.fatigue;
    state.fatigue = Math.max(0, state.fatigue - hours);
    if (state.fatigue <= TB && state.unconscious) {
      state.unconscious = false;
      log("Пришёл в себя.", "good");
    }
    log(`Отдых ${hours} ч: усталость ${before} → ${state.fatigue}.`);
    renderAll();
  }

  // ---------- Оглушение ----------
  function stunToggle(on) {
    if (state.dead) return;
    state.stunned = on;
    log(on ? `Оглушение: персонаж не действует, атаки по нему ${STUN_ATTACK_BONUS}.` : "Оглушение снято.", on ? "bad" : "good");
    renderAll();
  }

  // ---------- Кровотечение ----------
  function bleedingRoll() {
    if (state.dead || !state.bleeding) return;
    const d = die(10);
    log(`Бросок d10 в начале хода: <b>${d}</b>. ${d === BLOOD_ROLL_DEATH ? "Выпала 8 — персонаж погибает." : "Смерти нет."}`, d === BLOOD_ROLL_DEATH ? "bad" : "");
    if (d === BLOOD_ROLL_DEATH) { state.dead = true; }
    renderAll();
  }
  function bleedingStop(success) {
    if (!state.bleeding) return;
    if (success) { state.bleeding = false; log("Тест Медики пройден — кровотечение остановлено.", "good"); }
    else log("Тест Медики провален — кровь не остановлена, попробуй в следующий ход.", "bad");
    renderAll();
  }

  // ---------- Огонь ----------
  function fireRoll(ignite) {
    if (state.dead) return;
    if (ignite) {
      const d = die(20);
      // Тест Ловкости против загорания: успех = не загорелся
      const agiTarget = 34; // условная Ловкость тестового персонажа
      const ok = d <= agiTarget;
      log(`Тест Ловкости (${agiTarget}−): бросок ${d} — ${ok ? "успех, не загорелся" : "провал, охвачен огнём"}.`, ok ? "good" : "bad");
      if (!ok) {
        state.onFire = true;
        fireRound(true);
      }
    } else {
      const d = die(20);
      const target = 34 - 20; // Полное действие: кататься по земле, Тяжёлый (−20)
      const ok = d <= target;
      log(`Попытка потушить (Ловкость −20): бросок ${d} против ${target} — ${ok ? "пламя сбито" : "огонь бушует дальше"}.`, ok ? "good" : "bad");
      if (ok) state.onFire = false;
      else fireRound();
    }
    renderAll();
  }
  function fireRound(first) {
    if (!state.onFire || state.dead) return;
    const w = die(FIRE_WOUNDS_DIE);
    hurt(w);
    if (!state.dead) {
      state.fatigue += 1;
      if (state.fatigue > TB) { state.unconscious = true; log(`Сверх лимита БВ (${TB}) — теряет сознание (${UNCONSCIOUS_MIN} мин).`, "bad"); }
    }
    log(`${first ? "Загорелся." : "Раунд в огне:"} 1d10=${w} ран + 1 уровень усталости (броня не учитывается).`);
  }

  // ---------- Страх / Шок ----------
  const FEAR_TIERS = [
    { lvl: 1, name: "Испуг", mod: 0 },
    { lvl: 2, name: "Страх", mod: -10 },
    { lvl: 3, name: "Ужас", mod: -20 },
    { lvl: 4, name: "Кошмар", mod: -30 }
  ];

  const SHOCK_TABLE = [
    { min: 1, max: 20, text: "Сильно потрясён: в следующий ход только одно Частичное действие.", overcome: false },
    { min: 21, max: 40, text: "Дрожь: −10 ко всем тестам до конца сцены, пока не превозможет.", overcome: true },
    { min: 41, max: 60, text: "Отступает от источника страха; −10 до конца сцены. +1 Очко Безумия.", overcome: false },
    { min: 61, max: 80, text: "Застыл в ужасе: не действует, пока не превозможет. Затем −10 до конца сцены. +1d5 ОБ.", overcome: true },
    { min: 81, max: 100, text: "Паника: бежит от источника; Частичные действия с −20. +1d5 ОБ.", overcome: true },
    { min: 101, max: 120, text: "Потеря сознания от ужаса: 1d5 раундов. +1d5 ОБ.", overcome: false },
    { min: 121, max: 130, text: "Вопит и блюёт 1d5 раундов, беспомощен. Потом одно Частичное действие за ход. +1d5 ОБ.", overcome: false },
    { min: 131, max: 140, text: "Истерический смех и атака случайных целей, пока не превозможет. +1d5 ОБ.", overcome: true },
    { min: 141, max: 160, text: "1d5+1 раундов рыдает и терзает себя; после −20 до конца сцены. +1d5+1 ОБ.", overcome: false },
    { min: 161, max: 170, text: "Кататония на 1d5 часов. +1d10 ОБ.", overcome: false },
    { min: 171, max: 999, text: "Галлюцинации 2d10 раундов, затем −20 до конца сцены. +2d10 ОБ, −1d10 Силы Воли.", overcome: false }
  ];

  const WP_BASE = 38; // условная Сила Воли тестового персонажа

  function fearRoll(tier) {
    if (state.dead) return;
    state.fearLevel = tier;
    const t = FEAR_TIERS[tier - 1];
    const target = WP_BASE + t.mod;
    const d100 = die(100);
    const ok = d100 <= target;
    log(`Тест Силы Воли на Страх (${t.name}, цель ${target}): ${d100} — ${ok ? "успех" : "провал"}.`, ok ? "good" : "bad");
    if (!ok) {
      const failStep = Math.ceil((d100 - target) / 10);
      const roll = die(100) + 10 * failStep;
      const row = SHOCK_TABLE.find((r) => roll >= r.min && roll <= r.max) || SHOCK_TABLE[SHOCK_TABLE.length - 1];
      state.shock = row.text;
      state.shockOvercome = row.overcome;
      log(`Шок: d100+${10 * failStep}=${roll} — «${row.text}»`, "bad");
    } else {
      state.shock = null;
    }
    renderAll();
  }
  function shockOvercome() {
    if (!state.shock) return;
    const d100 = die(100);
    const ok = d100 <= WP_BASE;
    log(`Превозмочь (Сила Воли ${WP_BASE}−): ${d100} — ${ok ? "успех, контроль восстановлен" : "провал, попробуй в следующий ход"}.`, ok ? "good" : "bad");
    if (ok) state.shock = null;
    renderAll();
  }

  // ---------- Определения карточек ----------
  const CARDS = [
    {
      id: "fatigue", title: "Усталость", src: "стр. 404",
      desc: `Каждый уровень: −10 ко всем тестам. Максимум уровней — БВ (${TB}); при превышении — потеря сознания на ${UNCONSCIOUS_MIN} мин.`,
      controls: [
        { label: "+1 уровень", act: () => fatigueAdd(1) },
        { label: "Отдых 1 час (−1)", act: () => fatigueRest(1) },
        { label: "Длинный отдых (−8)", act: () => fatigueRest(8) }
      ]
    },
    {
      id: "stun", title: "Оглушение", src: "стр. 404",
      desc: `Оглушённый не может выполнять действия, включая Реакции. Атаки ближнего боя и стрельба по нему получают ${STUN_ATTACK_BONUS}. Длительность и снятие состояния уточняются у Мастера.`,
      controls: [
        { label: "Оглушить", act: () => stunToggle(true) },
        { label: "Снять оглушение", act: () => stunToggle(false) }
      ]
    },
    {
      id: "bleeding", title: "Кровотечение", src: "стр. 415",
      desc: `В начале каждого твоего хода — бросок d10. Выпала ${BLOOD_ROLL_DEATH} — смерть. Остановить: тест Медики (Трудный −10, если неподвижен).`,
      controls: [
        { label: "Начать кровотечение", act: () => { if (!state.dead) { state.bleeding = true; log("Открылось кровотечение."); renderAll(); } } },
        { label: "Бросок d10 (ход)", act: bleedingRoll },
        { label: "Медики: успех", act: () => bleedingStop(true) },
        { label: "Медики: провал", act: () => bleedingStop(false) }
      ]
    },
    {
      id: "fire", title: "Огонь", src: "стр. 414",
      desc: `Загорелся → каждый раунд 1d10 ран + 1 уровень усталости; броня не учитывается. Действовать как обычно — тест Силы Воли. Потушить: Полное действие, Ловкость −20.`,
      controls: [
        { label: "Тест Ловкости (загореться?)", act: () => fireRoll(true) },
        { label: "Полное действие: кататься по земле", act: () => fireRoll(false) }
      ]
    },
    {
      id: "fear", title: "Страх и Шок", src: "стр. 436–438",
      desc: "Тест Силы Воли, сложность зависит от уровня Страха. Провал в бою: бросок по таблице Шока (+10 за каждую ступень провала).",
      controls: [
        { label: "Уровень Страха:", select: "fear-tier", options: FEAR_TIERS.map((t) => ({ v: t.lvl, label: `${t.lvl} — ${t.name} (${t.mod >= 0 ? "+" : ""}${t.mod})` })) },
        { label: "Тест Силы Воли", act: () => fearRoll(Number($("sp-fear-tier").value)) },
        { label: "Превозмочь (Сила Воли)", act: shockOvercome, when: () => state.shock && state.shockOvercome }
      ]
    }
  ];

  function renderCards() {
    const box = $("sp-state-cards");
    box.innerHTML = CARDS.map((c) => {
      const controls = c.controls.map((ctl) => {
        if (ctl.select) {
          return `<select id="sp-${ctl.select}" class="btn" style="width:auto;padding:6px 9px;font-size:10px">` +
            ctl.options.map((o) => `<option value="${o.v}">${o.label}</option>`).join("") + `</select>`;
        }
        if (ctl.when && !ctl.when()) return "";
        return `<button class="btn" type="button" data-card="${c.id}" data-act="${ctl.label}">${ctl.label}</button>`;
      }).join("");
      return `<div class="sp-state-card" data-card-wrap="${c.id}">
        <div class="sp-state-head"><b>${c.title}</b><span class="sp-src">${c.src}</span></div>
        <p>${c.desc}</p>
        <div class="sp-state-controls">${controls}</div>
      </div>`;
    }).join("");

    box.querySelectorAll("button[data-act]").forEach((btn) => {
      const card = CARDS.find((c) => c.id === btn.dataset.card);
      const ctl = card.controls.find((x) => x.label === btn.dataset.act);
      if (ctl && ctl.act) btn.addEventListener("click", () => { ctl.act(); renderCards(); });
    });
  }

  function reset() {
    state.wounds = MAX_WOUNDS; state.fatigue = 0; state.stunned = false; state.bleeding = false;
    state.onFire = false; state.fearLevel = 0; state.shock = null; state.unconscious = false; state.dead = false;
    state.log = [];
    log("Песочница сброшена.");
    renderAll();
  }

  function renderAll() {
    renderStatus();
    renderMedallions();
    renderLog();
  }

  // ---------- Макет медальонов под силуэтом (только демо) ----------
  const FEAR_ROMAN = ["", "I", "II", "III", "IV"];
  const AGILITY_BASE = 34;
  const MEDICAE_BASE = 34;

  function renderMedallions() {
    const lvl = state.fearLevel;
    const tier = lvl > 0 ? FEAR_TIERS[lvl - 1] : null;
    const fearImg = $("spm-fear-img");
    fearImg.src = `icons/fear/fear_${lvl}_4.png`;
    fearImg.alt = lvl > 0 ? `Ужас ${FEAR_ROMAN[lvl]}` : "Страх";
    $("spm-fear-value").textContent = Math.max(0, WP_BASE + (tier ? tier.mod : 0));
    $("spm-fear-title").textContent = lvl > 0 ? `Ужас ${FEAR_ROMAN[lvl]}` : "Страх";
    $("spm-fear-note").textContent = "Тест Силы Воли для сопротивления этому уровню.";
    $("spm-fear-state").textContent = tier
      ? `Модификатор к тесту: ${tier.mod < 0 ? `−${Math.abs(tier.mod)}` : "+0"}.`
      : "Выбери уровень кнопками + / −.";
    $("spm-medal-fear").classList.toggle("fear-active", lvl > 0);

    $("spm-fatigue-value").textContent = state.fatigue;
    $("spm-fatigue-state").textContent = `Предел: ${TB} уровня.`;

    const fireImg = $("spm-fire-img");
    fireImg.src = state.onFire ? "icons/fire_active.png" : "icons/fire_inactive.png";
    fireImg.alt = state.onFire ? "Персонаж в огне" : "Огонь не активен";
    $("spm-fire-value").textContent = state.onFire ? Math.max(0, AGILITY_BASE - 20) : AGILITY_BASE;
    $("spm-fire-note").textContent = state.onFire
      ? "СВ чтобы действовать нормально. d10 и 1 усталость каждый раунд."
      : "Тест Ловкости, чтобы не загореться.";
    $("spm-fire-state").textContent = state.onFire
      ? "Полное действие: тест Ловкости для тушения (−20)."
      : "Нажми на медальон, чтобы переключить состояние.";
    $("spm-fire-toggle").setAttribute("aria-pressed", String(state.onFire));
    $("spm-medal-fire").classList.toggle("fire-on", state.onFire);
    $("spm-fire-extinguish").hidden = !state.onFire;

    const bleedingImg = $("spm-bleeding-img");
    bleedingImg.src = state.bleeding ? "icons/bleeding_active.png" : "icons/bleeding_inactive.png";
    bleedingImg.alt = state.bleeding ? "Кровотечение" : "Кровотечения нет";
    $("spm-bleeding-value").textContent = state.bleeding ? BLOOD_ROLL_DEATH : Math.max(0, MEDICAE_BASE - 10);
    $("spm-bleeding-title").textContent = state.bleeding ? "Кровотечение" : "Остановить кровь";
    $("spm-bleeding-note").textContent = state.bleeding
      ? "Бросок d10 в начале каждого хода."
      : "Тест Медики: Трудный (−10), если раненый неподвижен.";
    $("spm-bleeding-state").textContent = state.bleeding
      ? "Нажми на медальон, чтобы показать остановленное кровотечение."
      : "При нагрузке сложность Очень Тяжёлая (−30).";
    $("spm-bleeding-toggle").setAttribute("aria-pressed", String(state.bleeding));
    $("spm-medal-bleeding").classList.toggle("active", state.bleeding);

    const stunImg = $("spm-stun-img");
    stunImg.src = state.stunned ? "icons/stun_active.png" : "icons/stun_inactive.png";
    stunImg.alt = state.stunned ? "Оглушение" : "Оглушения нет";
    $("spm-stun-value").textContent = state.stunned ? STUN_ATTACK_BONUS : "—";
    $("spm-stun-title").textContent = state.stunned ? "Оглушение" : "Оглушения нет";
    $("spm-stun-note").textContent = state.stunned
      ? "Персонаж не может действовать, включая реакции."
      : "Неактивное состояние.";
    $("spm-stun-state").textContent = state.stunned ? "Атаки ближнего боя и стрельба по нему получают бонус." : "Нажми на медальон, чтобы переключить.";
    $("spm-stun-toggle").setAttribute("aria-pressed", String(state.stunned));
    $("spm-medal-stun").classList.toggle("active", state.stunned);
  }

  $("spm-fear-inc").addEventListener("click", () => {
    if (state.fearLevel < 4) {
      state.fearLevel += 1;
      log(`Уровень страха: ${FEAR_ROMAN[state.fearLevel]} — ${FEAR_TIERS[state.fearLevel - 1].name}.`);
      renderAll();
      renderCards();
    }
  });
  $("spm-fear-dec").addEventListener("click", () => {
    if (state.fearLevel > 0) {
      state.fearLevel -= 1;
      log(state.fearLevel === 0 ? "Страх снят." : `Уровень страха: ${FEAR_ROMAN[state.fearLevel]} — ${FEAR_TIERS[state.fearLevel - 1].name}.`);
      renderAll();
      renderCards();
    }
  });
  $("spm-fire-toggle").addEventListener("click", () => {
    state.onFire = !state.onFire;
    log(state.onFire ? "Персонаж охвачен огнём." : "Огонь потушен.", state.onFire ? "bad" : "good");
    renderAll();
    renderCards();
  });
  $("spm-fire-extinguish").addEventListener("click", () => {
    state.onFire = false;
    log("Огонь потушен.", "good");
    renderAll();
    renderCards();
  });
  $("spm-bleeding-toggle").addEventListener("click", () => {
    state.bleeding = !state.bleeding;
    renderAll();
    renderCards();
  });
  $("spm-stun-toggle").addEventListener("click", () => {
    state.stunned = !state.stunned;
    renderAll();
    renderCards();
  });

  $("sp-reset").addEventListener("click", reset);
  renderCards();
  renderAll();
})();
