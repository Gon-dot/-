(() => {
  "use strict";

  //(() => {
  "use strict";

  // ===== Helpers =====
  const $id = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad2 = (n) => String(n).padStart(2, "0");
  const oid = (n) => `o${pad2(n)}`;

  // ===== DOM =====
  const boardShell = $id("boardShell");
  const boardImg = $id("boardImg");
  const hotspots = $id("hotspots");

  const tokenMale = $id("tokenMale");
  const tokenFemale = $id("tokenFemale");

  const turnText = $id("turnText");
  const rollText = $id("rollText");
  const skipMale = $id("skipMale");
  const skipFemale = $id("skipFemale");

  const rollBtn = $id("rollBtn");
  const diceCube = $id("diceCube");
  const diceAudio = $id("diceAudio");

  const resetBtn = $id("resetBtn");
  const settingsBtn = $id("settingsBtn");

  // start modal
  const startModal = $id("startModal");
  const startMaleBtn = $id("startMaleBtn");
  const startFemaleBtn = $id("startFemaleBtn");

  // tile modal
  const tileModal = $id("tileModal");
  const tileTitle = $id("tileTitle");
  const tileBody = $id("tileBody");
  const closeTileBtn = $id("closeTileBtn");
  const replaceBtn = $id("replaceBtn");
  const skipBtn = $id("skipBtn");
  const doneBtn = $id("doneBtn");
  const jumpBtn = $id("jumpBtn");

  // settings modal
  const settingsModal = $id("settingsModal");
  const closeSettingsBtn = $id("closeSettingsBtn");
  const debugToggle = $id("debugToggle");

  // ===== Data =====
  const TILES = Array.isArray(window.TILES) ? window.TILES : null;
  if (!TILES) {
    alert("未加载 TILES：请确认已引入 tiles-data.js 且 window.TILES 有数据");
    return;
  }

  const tileById = new Map(TILES.map((t) => [t.id, t]));

  // 外圈顺时针：o01 -> ... -> o48 -> o01
  const OUTER = Array.from({ length: 48 }, (_, i) => oid(i + 1));

  // 飞跃点
  const JUMP_MAP = {
    o22: "o34",
    o46: "o10",
  };

  // 分支（你确认的固定规则）
  const MALE_ENTRY = "o40";
  const MALE_BRANCH = ["o54", "o55", "o56", "o57", "o58", "finish"];

  const FEMALE_ENTRY = "o16";
  const FEMALE_BRANCH = ["o49", "o50", "o51", "o52", "o53", "finish"];

  const START_POS = { male: "o01", female: "o25" };

  // required ids check
  const required = new Set([...OUTER, ...MALE_BRANCH, ...FEMALE_BRANCH, "finish"]);
  const missing = [...required].filter((id) => !tileById.has(id));
  if (missing.length) {
    alert("缺少格子: " + missing.join(", "));
    return;
  }

  // ===== Text overrides (localStorage) =====
  const LS_KEY = "couple_board_text_overrides_v1";
  const loadOverrides = () => {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    } catch {
      return {};
    }
  };
  const saveOverrides = (obj) => localStorage.setItem(LS_KEY, JSON.stringify(obj));

  const overrides = loadOverrides();
  for (const t of TILES) {
    if (typeof overrides[t.id] === "string") t.text = overrides[t.id];
  }

  // ===== State =====
  const state = {
    started: false,
    current: "male",
    lastRoll: "-",
    rolling: false,
    gameOver: false,
    players: {
      male: { pos: START_POS.male, mode: "outer", skip: 0 },
      female: { pos: START_POS.female, mode: "outer", skip: 0 },
    },
    // tile modal context
    modal: {
      mode: "turn", // "turn" or "inspect"
      tileId: null,
      player: null,
      jumpTo: null,
      resolve: null,
    },
  };

  // ===== Make boardShell aspect-ratio match real image =====
  // 这样不会出现 contain 留白，热点就不会偏
  boardImg.addEventListener("load", () => {
    if (boardImg.naturalWidth && boardImg.naturalHeight) {
      boardShell.style.aspectRatio = `${boardImg.naturalWidth} / ${boardImg.naturalHeight}`;
    }
  });

  // ===== Render hotspots =====
  function renderHotspots() {
    hotspots.innerHTML = "";
    for (const t of TILES) {
      if (!t || typeof t.x !== "number") continue;

      const btn = document.createElement("button");
      btn.className = "tile";
      btn.type = "button";
      btn.dataset.id = t.id;

      btn.style.left = `${t.x}%`;
      btn.style.top = `${t.y}%`;
      btn.style.width = `${t.w}%`;
      btn.style.height = `${t.h}%`;

      const label = document.createElement("span");
      label.className = "label";
      label.textContent = t.id;
      btn.appendChild(label);

      // 点击格子：查看（不改变游戏状态）
      btn.addEventListener("click", () => openTileModal({ tileId: t.id, mode: "inspect" }));

      hotspots.appendChild(btn);
    }
  }

  // ===== Token positioning =====
  function setTokenTo(which) {
    const p = state.players[which];
    const tile = tileById.get(p.pos);
    if (!tile) return;

    const cx = tile.x + tile.w / 2;
    const cy = tile.y + tile.h / 2;

    const el = which === "male" ? tokenMale : tokenFemale;
    el.style.left = `${cx}%`;
    el.style.top = `${cy}%`;
  }

  function updateHUD() {
    turnText.textContent = state.current === "male" ? "男方" : "女方";
    rollText.textContent = state.lastRoll;

    skipMale.textContent = String(state.players.male.skip);
    skipFemale.textContent = String(state.players.female.skip);

    setTokenTo("male");
    setTokenTo("female");
  }

  // ===== Dice visual =====
  function cubeTo(n) {
    // 让 n 朝前（f1 是正面）
    // f1: translateZ(16)
    // 映射到正面：用 rotate 让对应面到前
    switch (n) {
      case 1: return "rotateX(0deg) rotateY(0deg)";
      case 6: return "rotateY(180deg)";
      case 2: return "rotateY(-90deg)";
      case 5: return "rotateY(90deg)";
      case 3: return "rotateX(-90deg)";
      case 4: return "rotateX(90deg)";
      default: return "rotateX(-20deg) rotateY(25deg)";
    }
  }

  async function animateRoll(result) {
    diceCube.classList.add("rolling");
    try { diceAudio.currentTime = 0; diceAudio.play().catch(() => {}); } catch {}
    await sleep(650);
    diceCube.classList.remove("rolling");
    diceCube.style.transform = cubeTo(result);
    await sleep(120);
  }

  // ===== Movement =====
  function pathListFor(player) {
    const mode = state.players[player].mode;
    if (mode === "maleBranch") return MALE_BRANCH;
    if (mode === "femaleBranch") return FEMALE_BRANCH;
    return OUTER;
  }

  function indexInPath(player, id) {
    const list = pathListFor(player);
    return list.indexOf(id);
  }

  function stepForward(player) {
    const p = state.players[player];
    const list = pathListFor(player);

    const idx = list.indexOf(p.pos);
    if (idx < 0) {
      // fallback
      p.mode = "outer";
      p.pos = START_POS[player];
      return;
    }

    if (p.mode === "outer") {
      p.pos = list[(idx + 1) % list.length];
    } else {
      // branch: clamp to finish
      p.pos = list[Math.min(idx + 1, list.length - 1)];
    }
  }

  function stepBackward(player) {
    const p = state.players[player];
    const list = pathListFor(player);
    const idx = list.indexOf(p.pos);
    if (idx < 0) return;

    if (p.mode === "outer") {
      p.pos = list[(idx - 1 + list.length) % list.length];
    } else {
      p.pos = list[Math.max(idx - 1, 0)];
    }
  }

  async function moveSteps(player, steps) {
    for (let i = 0; i < steps; i++) {
      stepForward(player);
      updateHUD();
      await sleep(120);
      if (state.players[player].pos === "finish") break;
    }
  }

  async function moveBack(player, steps) {
    for (let i = 0; i < steps; i++) {
      stepBackward(player);
      updateHUD();
      await sleep(120);
    }
  }

  // ===== Modals =====
  function showModal(el) { el.classList.remove("hidden"); }
  function hideModal(el) { el.classList.add("hidden"); }

  function tileEffectText(tile) {
    const e = tile.effect?.type || "none";
    if (e === "skipNext") return "效果：下一轮跳过";
    if (e === "back") return `效果：后退 ${tile.effect?.value ?? 1} 格`;
    if (e === "home") return "效果：回到起点";
    if (e === "reroll") return "效果：再掷一次";
    return "效果：无";
  }

  function openTileModal({ tileId, mode, player = null, jumpTo = null }) {
    return new Promise((resolve) => {
      state.modal.mode = mode;
      state.modal.tileId = tileId;
      state.modal.player = player;
      state.modal.jumpTo = jumpTo;
      state.modal.resolve = resolve;

      const tile = tileById.get(tileId);
      const who = player ? (player === "male" ? "男方" : "女方") : "查看";
      tileTitle.textContent = `${who} · ${tileId}`;

      const text = (tile?.text || "").trim();
      const eff = tile ? tileEffectText(tile) : "";

      tileBody.innerHTML = `
        <div class="mono">${text ? text : "（此格无内容）"}</div>
        <div style="margin-top:10px;color:rgba(255,255,255,.65)">${eff}</div>
        ${
          jumpTo
            ? `<div style="margin-top:10px;color:rgba(255,255,255,.8)">可选择飞跃到：<b>${jumpTo}</b></div>`
            : ``
        }
      `;

      if (jumpTo) jumpBtn.classList.remove("hidden");
      else jumpBtn.classList.add("hidden");

      showModal(tileModal);
    });
  }

  function closeTileModal(result) {
    hideModal(tileModal);
    if (typeof state.modal.resolve === "function") {
      state.modal.resolve(result);
    }
    state.modal.resolve = null;
    state.modal.tileId = null;
    state.modal.player = null;
    state.modal.jumpTo = null;
  }

  closeTileBtn.addEventListener("click", () => closeTileModal({ action: "close" }));
  skipBtn.addEventListener("click", () => closeTileModal({ action: "skip" }));
  doneBtn.addEventListener("click", () => closeTileModal({ action: "done" }));

  jumpBtn.addEventListener("click", () => {
    const jumpTo = state.modal.jumpTo;
    closeTileModal({ action: "jump", jumpTo });
  });

  replaceBtn.addEventListener("click", () => {
    const id = state.modal.tileId;
    if (!id) return;
    const tile = tileById.get(id);
    const cur = tile?.text || "";
    const next = prompt(`替换 ${id} 的内容：`, cur);
    if (next === null) return;

    if (tile) tile.text = next;
    overrides[id] = next;
    saveOverrides(overrides);

    // 刷新弹窗内容
    const jumpTo = state.modal.jumpTo;
    const mode = state.modal.mode;
    const player = state.modal.player;
    // 重新打开（不改 resolve）
    const resolver = state.modal.resolve;
    openTileModal({ tileId: id, mode, player, jumpTo }).then(resolver);
    // 关闭旧的
    hideModal(tileModal);
  });

  // ===== Rules resolution =====
  async function resolveLanding(player) {
    const visited = new Set();

    while (true) {
      const p = state.players[player];

      // win
      if (p.pos === "finish") {
        state.gameOver = true;
        alert(`${player === "male" ? "男方" : "女方"} 到达终点！`);
        return { reroll: false };
      }

      if (visited.has(p.pos)) return { reroll: false };
      visited.add(p.pos);

      // entry to branches (auto)
      if (player === "male" && p.mode === "outer" && p.pos === MALE_ENTRY) {
        p.mode = "maleBranch";
        p.pos = MALE_BRANCH[0];
        updateHUD();
        await sleep(180);
        continue;
      }

      if (player === "female" && p.mode === "outer" && p.pos === FEMALE_ENTRY) {
        p.mode = "femaleBranch";
        p.pos = FEMALE_BRANCH[0];
        updateHUD();
        await sleep(180);
        continue;
      }

      // optional jumps
      const jumpTo = JUMP_MAP[p.pos] || null;

      // open modal for current tile (turn mode)
      const res = await openTileModal({ tileId: p.pos, mode: "turn", player, jumpTo });

      // close / skip / done: continue applying effect
      if (res?.action === "jump" && res.jumpTo) {
        // jump to destination
        p.mode = "outer";
        p.pos = res.jumpTo;
        updateHUD();
        await sleep(180);
        continue;
      }

      const tile = tileById.get(p.pos);
      const effect = tile?.effect?.type || "none";

      if (effect === "back") {
        const v = Number(tile.effect?.value ?? 1);
        await moveBack(player, Math.max(1, v));
        continue;
      }

      if (effect === "home") {
        p.mode = "outer";
        p.pos = START_POS[player];
        updateHUD();
        await sleep(180);
        continue;
      }

      if (effect === "skipNext") {
        p.skip += 1;
      }

      if (effect === "reroll") {
        return { reroll: true };
      }

      return { reroll: false };
    }
  }

  function advanceTurn(reroll) {
    if (reroll) return; // same player again

    state.current = state.current === "male" ? "female" : "male";

    // apply skipNext logic
    let guard = 0;
    while (guard < 4 && state.players[state.current].skip > 0) {
      state.players[state.current].skip -= 1;
      state.current = state.current === "male" ? "female" : "male";
      guard++;
    }
  }

  // ===== Game flow =====
  function openStart() {
    showModal(startModal);
  }
  function closeStart() {
    hideModal(startModal);
  }

  startMaleBtn.addEventListener("click", () => {
    state.started = true;
    state.current = "male";
    closeStart();
    updateHUD();
  });

  startFemaleBtn.addEventListener("click", () => {
    state.started = true;
    state.current = "female";
    closeStart();
    updateHUD();
  });

  async function doRoll() {
    if (state.gameOver) return;

    if (!state.started) {
      openStart();
      return;
    }
    if (state.rolling) return;

    const player = state.current;
    if (state.players[player].skip > 0) {
      // 理论上 advanceTurn 已处理，这里兜底
      state.players[player].skip -= 1;
      advanceTurn(false);
      updateHUD();
      return;
    }

    state.rolling = true;

    const result = 1 + Math.floor(Math.random() * 6);
    state.lastRoll = result;
    updateHUD();

    await animateRoll(result);

    await moveSteps(player, result);
    const out = await resolveLanding(player);

    // next turn
    advanceTurn(out.reroll);
    updateHUD();

    state.rolling = false;
  }

  // ===== Settings =====
  function openSettings() { showModal(settingsModal); }
  function closeSettings() { hideModal(settingsModal); }

  settingsBtn.addEventListener("click", openSettings);
  closeSettingsBtn.addEventListener("click", closeSettings);

  debugToggle.addEventListener("change", () => {
    document.body.classList.toggle("debug", debugToggle.checked);
  });

  // ===== Reset =====
  function resetGame() {
    state.started = false;
    state.gameOver = false;
    state.rolling = false;
    state.lastRoll = "-";
    state.current = "male";

    state.players.male = { pos: START_POS.male, mode: "outer", skip: 0 };
    state.players.female = { pos: START_POS.female, mode: "outer", skip: 0 };

    updateHUD();
    openStart();
  }

  resetBtn.addEventListener("click", resetGame);

  // ===== Controls =====
  rollBtn.addEventListener("click", doRoll);
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      doRoll();
    }
  });

  // ===== Init =====
  renderHotspots();
  updateHUD();
  openStart();
})();

  const tokenMale = $id("tokenMale");
  const tokenFemale = $id("tokenFemale");

  const turnText = $id("turnText");
  const rollText = $id("rollText");
  const skipMale = $id("skipMale");
  const skipFemale = $id("skipFemale");

  const rollBtn = $id("rollBtn");
  const diceCube = $id("diceCube");
  const diceAudio = $id("diceAudio");

  const resetBtn = $id("resetBtn");
  const settingsBtn = $id("settingsBtn");

  // start modal
  const startModal = $id("startModal");
  const startMaleBtn = $id("startMaleBtn");
  c
