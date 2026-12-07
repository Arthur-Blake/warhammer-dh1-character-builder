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
      desc: `Пока оглушён — не действует (включая Реакции). Атаки по нему: Ближний бой и Баллистик ${STUN_ATTACK_BONUS}. Снимается рукопашной с ним или концом боя.`,
      controls: [
        { label: "Оглушить", act: () => stunToggle(true) },
        { label: "Снять (конец боя)", act: () => stunToggle(false) }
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

  function renderMedallions() {
    const lvl = state.fearLevel;
    $("spm-fear-label").textContent = lvl > 0 ? FEAR_ROMAN[lvl] : "—";
    $("spm-medal-fear").classList.toggle("fear-active", lvl > 0);
    const diff = $("spm-fear-diff");
    if (lvl > 0) {
      const tier = FEAR_TIERS[lvl - 1];
      diff.hidden = false;
      diff.textContent = tier.mod === 0 ? "0" : `−${Math.abs(tier.mod)}`;
      diff.title = `${tier.name}: ${tier.mod === 0 ? "без штрафа" : `${tier.mod} к проверкам Силы Воли`}`;
    } else {
      diff.hidden = true;
      diff.textContent = "";
      diff.removeAttribute("title");
    }
    const fireImg = $("spm-fire-img");
    fireImg.src = state.onFire ? "icons/fire_active.png" : "icons/fire_inactive.png";
    fireImg.alt = state.onFire ? "Медальон огня: персонаж охвачен огнём" : "Медальон огня: огня нет";
    $("spm-fire-toggle").setAttribute("aria-pressed", String(state.onFire));
    $("spm-medal-fire").classList.toggle("fire-on", state.onFire);
    $("spm-fire-label").textContent = state.onFire ? "горит" : "—";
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

  $("sp-reset").addEventListener("click", reset);
  renderCards();
  renderAll();
})();
