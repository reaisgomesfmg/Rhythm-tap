/* rhythm tap — osu menu, settings, holds, media, editor play-like */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const LANE_COLORS = ["#ff66aa", "#66ccff", "#b3ff66", "#ffcc22"];
  const ARROW_DIRS = ["left", "down", "up", "right"];
  const WINDOWS = { perfect: 50, great: 95, good: 145, miss: 185 };
  const DIFF = {
    easy:   { density: 0.55, minGap: 0.16, jumps: 0.12 },
    normal: { density: 0.88, minGap: 0.08, jumps: 0.3 },
    hard:   { density: 1.2, minGap: 0.05, jumps: 0.42 },
    insane: { density: 1.5, minGap: 0.035, jumps: 0.58 },
  };

  let settings = RhythmSettings.load();

  const screens = {
    main: $("screen-main"),
    songs: $("screen-songs"),
    settings: $("screen-settings"),
    create: $("screen-create"),
    editor: $("screen-editor"),
    community: $("screen-community"),
    loading: $("screen-loading"),
    game: $("screen-game"),
    pause: $("screen-pause"),
    result: $("screen-result"),
  };

  function showScreen(name, keepGame) {
    Object.entries(screens).forEach(([k, el]) => {
      if (!el) return;
      if (keepGame && k === "game") return;
      el.classList.remove("active");
    });
    screens[name].classList.add("active");
    if (keepGame) screens.game.classList.add("active");
    bgFxRunning = name === "main" || name === "songs" || name === "settings" || name === "create" || name === "community" || name === "result";
  }

  // ---------- audio ----------
  let audioCtx = null, musicGain = null, sfxGain = null, hitGain = null;
  let customHitBuffer = null;
  let customHitIconImg = null;

  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      musicGain = audioCtx.createGain();
      sfxGain = audioCtx.createGain();
      hitGain = audioCtx.createGain();
      musicGain.connect(audioCtx.destination);
      sfxGain.connect(audioCtx.destination);
      hitGain.connect(audioCtx.destination);
    }
    applyVolumes();
    return audioCtx;
  }

  function applyVolumes() {
    if (!audioCtx) return;
    musicGain.gain.value = settings.musicVol;
    sfxGain.gain.value = settings.sfxVol;
    hitGain.gain.value = settings.hitVol;
  }

  async function loadCustomHitFromSettings() {
    customHitBuffer = null;
    if (!settings.hitSoundBase64) return;
    try {
      ensureAudio();
      const blob = RhythmDB.base64ToBlob(settings.hitSoundBase64, settings.hitSoundMime || "audio/wav");
      const ab = await blob.arrayBuffer();
      customHitBuffer = await audioCtx.decodeAudioData(ab.slice(0));
    } catch (e) {
      console.warn("hit sound", e);
    }
  }

  function loadCustomHitIcon() {
    customHitIconImg = null;
    if (!settings.hitIconBase64) {
      $("hit-icon-preview").textContent = "sem ícone";
      $("hit-icon-preview").innerHTML = "sem ícone";
      return;
    }
    const url = RhythmSettings.base64ToObjectURL(settings.hitIconBase64, "image/png");
    const img = new Image();
    img.onload = () => {
      customHitIconImg = img;
      $("hit-icon-preview").innerHTML = "";
      const p = document.createElement("img");
      p.src = url;
      $("hit-icon-preview").appendChild(p);
    };
    img.src = url;
  }

  // ---------- utils ----------
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function fmtTime(s) {
    s = Math.max(0, s || 0);
    return `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;
  }
  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }
  function shade(hex, amt) {
    const n = hex.replace("#", "");
    const num = parseInt(n.length === 3 ? n.split("").map((c) => c + c).join("") : n, 16);
    return `rgb(${clamp((num >> 16) + amt, 0, 255)},${clamp(((num >> 8) & 0xff) + amt, 0, 255)},${clamp((num & 0xff) + amt, 0, 255)})`;
  }
  function setLoad(pct, status, title) {
    if (title) $("load-title").textContent = title;
    if (status) $("load-status").textContent = status;
    $("load-fill").style.width = clamp(pct, 0, 100) + "%";
  }
  function keyLabel(code) {
    return RhythmSettings.codeLabel(code);
  }
  function getKeyMap() {
    return settings.keys;
  }
  function laneFromCode(code) {
    return getKeyMap().indexOf(code);
  }

  // ---------- bg fx (osu menu particles) ----------
  const bgCanvas = $("bg-fx");
  const bgCtx = bgCanvas.getContext("2d");
  let bgFxRunning = true;
  const menuOrbs = Array.from({ length: 28 }, () => ({
    x: Math.random(), y: Math.random(),
    r: 8 + Math.random() * 40,
    sp: 0.02 + Math.random() * 0.06,
    a: Math.random() * Math.PI * 2,
    col: Math.random() < 0.5 ? "#ff66aa" : "#6b5ce7",
  }));

  function resizeBg() {
    const d = Math.min(devicePixelRatio || 1, 2);
    bgCanvas.width = innerWidth * d;
    bgCanvas.height = innerHeight * d;
    bgCanvas.style.width = innerWidth + "px";
    bgCanvas.style.height = innerHeight + "px";
    bgCtx.setTransform(d, 0, 0, d, 0, 0);
  }

  function drawBgFx() {
    requestAnimationFrame(drawBgFx);
    if (!bgFxRunning) return;
    const W = innerWidth, H = innerHeight;
    const g = bgCtx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#241c32");
    g.addColorStop(0.5, "#1a1528");
    g.addColorStop(1, "#120e1c");
    bgCtx.fillStyle = g;
    bgCtx.fillRect(0, 0, W, H);

    for (const o of menuOrbs) {
      o.a += o.sp * 0.02;
      o.y -= 0.00015 * o.r;
      if (o.y < -0.1) { o.y = 1.1; o.x = Math.random(); }
      const x = o.x * W + Math.sin(o.a) * 20;
      const y = o.y * H;
      bgCtx.beginPath();
      bgCtx.arc(x, y, o.r, 0, Math.PI * 2);
      bgCtx.fillStyle = o.col + "18";
      bgCtx.fill();
      bgCtx.strokeStyle = o.col + "44";
      bgCtx.lineWidth = 2;
      bgCtx.stroke();
    }
  }
  resizeBg();
  drawBgFx();
  window.addEventListener("resize", () => { resizeBg(); resizeGame(); if (state === "editing") resizeEditor(); });

  // ---------- state ----------
  let state = "menu";
  let W = 0, H = 0, dpr = 1;
  let selectedSongId = null;
  let communityCache = [];
  let thunderBuffer = null, thunderAnalysis = null, tutorialBuffer = null;
  let playNotes = [], playBuffer = null;
  let playMeta = { title: "", artist: "", bpm: 120, duration: 0 };
  let playHitBuffer = null; // chart-specific
  let musicSource = null, playStartedAt = 0, musicOffset = 0, pauseAt = 0;
  let chartEnd = 0, beatPeriod = 0.45, animId = 0, lastPlayedSongId = null;
  let playBgUrls = { image: null, video: null };

  const stats = {
    score: 0, combo: 0, maxCombo: 0, health: 100,
    perfect: 0, great: 0, good: 0, miss: 0, total: 0,
  };
  const laneFlash = [0, 0, 0, 0];
  const lanePress = [false, false, false, false];
  const activeHolds = {}; // lane -> note
  const particles = [];
  const hitIcons = []; // floating custom icons
  let fpsFrames = 0, fpsLast = performance.now(), fpsVal = 0;

  const gameCanvas = $("game");
  const gctx = gameCanvas.getContext("2d");
  const previewCanvas = $("preview-canvas");
  const pctx = previewCanvas.getContext("2d");
  const editorCanvas = $("editor-canvas");
  const ectx = editorCanvas.getContext("2d");

  // editor state
  let editorTool = "tap";
  let editorBuffer = null, editorBlob = null, editorMime = "audio/mpeg";
  let editorNotes = []; // {time,lane,type,endTime?}
  let editorTime = 0, editorPlaying = false, editorSource = null;
  let editorPlayStartCtx = 0, editorPlayOffset = 0, editorDuration = 0;
  let editorAnim = 0;
  let editorCoverBlob = null, editorCoverMime = null, editorCoverURL = null;
  let editorBgImageBlob = null, editorBgImageMime = null, editorBgImageURL = null;
  let editorBgVideoBlob = null, editorBgVideoMime = null, editorBgVideoURL = null;
  let editorHitBlob = null, editorHitMime = null, editorHitBuffer = null;
  let holdDrag = null; // {lane, startTime}

  // ---------- navigation ----------
  document.querySelectorAll("[data-go]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.getAttribute("data-go")));
  });

  async function navigate(name) {
    stopMusic();
    stopEditorAudio();
    clearPlayBg();
    if (name === "songs") {
      syncPlaySettingsFromStore();
      await refreshSongList();
      showScreen("songs");
    } else if (name === "community") {
      await refreshCommunity();
      showScreen("community");
    } else if (name === "settings") {
      renderSettingsUI();
      showScreen("settings");
    } else if (name === "create") {
      showScreen("create");
    } else {
      state = "menu";
      showScreen("main");
    }
  }

  function syncPlaySettingsFromStore() {
    settings = RhythmSettings.load();
    $("difficulty").value = settings.difficulty || "normal";
    $("noteStyle").value = settings.noteStyle || "circles";
    $("scrollSpeed").value = settings.scrollSpeed || 1.3;
    $("scrollSpeedVal").textContent = parseFloat($("scrollSpeed").value).toFixed(1) + "x";
    drawStylePreview();
    applyVolumes();
  }

  // ---------- tutorial + analysis (same core as before) ----------
  function buildTutorialBuffer() {
    ensureAudio();
    const sr = audioCtx.sampleRate, bpm = 100, beat = 60 / bpm, bars = 16;
    const duration = beat * 4 * bars + 1;
    const buffer = audioCtx.createBuffer(1, Math.floor(sr * duration), sr);
    const data = buffer.getChannelData(0);
    const kick = (t, amp) => {
      const n = Math.floor(0.15 * sr), start = Math.floor(t * sr);
      for (let i = 0; i < n && start + i < data.length; i++) {
        const env = Math.exp(-i / (0.04 * sr));
        const f = 120 * Math.exp(-i / (0.03 * sr));
        data[start + i] += amp * env * Math.sin(2 * Math.PI * f * (i / sr));
      }
    };
    const hat = (t) => {
      const n = Math.floor(0.04 * sr), start = Math.floor(t * sr);
      for (let i = 0; i < n && start + i < data.length; i++) {
        data[start + i] += 0.1 * Math.exp(-i / (0.012 * sr)) * (Math.random() * 2 - 1);
      }
    };
    for (let bar = 0; bar < bars; bar++) {
      for (let b = 0; b < 4; b++) {
        const t0 = (bar * 4 + b) * beat;
        kick(t0, 0.55); hat(t0 + beat * 0.5);
      }
    }
    return buffer;
  }

  function buildTutorialChart() {
    const beat = 0.6, start = beat * 4, notes = [];
    for (let bar = 0; bar < 15; bar++) {
      const base = start + bar * beat * 4;
      if (bar < 4) {
        for (let b = 0; b < 4; b++) notes.push({ time: base + b * beat, lane: b % 4, type: "tap" });
      } else if (bar < 8) {
        for (let b = 0; b < 4; b++) notes.push({ time: base + b * beat, lane: (3 - b) % 4, type: "tap" });
      } else if (bar < 11) {
        notes.push({ time: base, lane: 0, type: "hold", endTime: base + beat * 1.5 });
        notes.push({ time: base + beat * 2, lane: 3, type: "hold", endTime: base + beat * 3.5 });
        notes.push({ time: base + beat, lane: 1, type: "tap" });
        notes.push({ time: base + beat * 3, lane: 2, type: "tap" });
      } else {
        for (let b = 0; b < 8; b++) notes.push({ time: base + b * (beat / 2), lane: b % 4, type: "tap" });
      }
    }
    return notes;
  }

  function analyzeBuffer(buffer) {
    const sr = buffer.sampleRate;
    let data = buffer.getChannelData(0);
    if (buffer.numberOfChannels > 1) {
      const ch1 = buffer.getChannelData(1);
      const mix = new Float32Array(data.length);
      for (let i = 0; i < data.length; i++) mix[i] = (data[i] + ch1[i]) * 0.5;
      data = mix;
    }
    const hop = Math.floor(sr * 0.01), frame = Math.floor(sr * 0.035);
    const nFrames = Math.floor((data.length - frame) / hop);
    const energy = new Float32Array(nFrames), flux = new Float32Array(nFrames);
    let prev = 0;
    for (let i = 0; i < nFrames; i++) {
      const start = i * hop;
      let e = 0, hi = 0;
      for (let j = 0; j < frame; j++) {
        const s = data[start + j];
        e += s * s;
        if (j > 0) { const d = s - data[start + j - 1]; hi += d * d; }
      }
      energy[i] = Math.sqrt(e / frame);
      const band = Math.sqrt(hi / frame);
      flux[i] = Math.max(0, band - prev);
      prev = band * 0.8 + prev * 0.2;
    }
    const smooth = new Float32Array(nFrames);
    for (let i = 0; i < nFrames; i++) {
      let s = 0, c = 0;
      for (let k = -3; k <= 3; k++) {
        const j = i + k;
        if (j >= 0 && j < nFrames) { s += energy[j]; c++; }
      }
      smooth[i] = s / c;
    }
    const onset = new Float32Array(nFrames);
    for (let i = 1; i < nFrames; i++) {
      onset[i] = flux[i] * 1.6 + Math.max(0, smooth[i] - smooth[i - 1]) * 2.5;
    }
    const peaks = [];
    for (let i = 5; i < nFrames - 5; i++) {
      let isMax = true;
      for (let k = 1; k <= 5; k++) {
        if (onset[i] < onset[i - k] || onset[i] < onset[i + k]) { isMax = false; break; }
      }
      if (!isMax) continue;
      let mean = 0, c = 0;
      for (let k = -30; k <= 30; k++) {
        const j = i + k;
        if (j >= 0 && j < nFrames) { mean += onset[j]; c++; }
      }
      mean /= c;
      if (onset[i] > mean * 1.15 + 0.0012) {
        peaks.push({ t: (i * hop) / sr, strength: onset[i] });
      }
    }
    let maxS = 0;
    for (const p of peaks) maxS = Math.max(maxS, p.strength);
    if (maxS > 0) for (const p of peaks) p.strength /= maxS;
    const bpm = estimateBpm(onset, hop, sr) || 133;
    return { bpm, duration: buffer.duration, onsets: peaks };
  }

  function estimateBpm(onset, hop, sr) {
    const step = 2, env = [];
    for (let i = 0; i < onset.length; i += step) {
      let m = 0;
      for (let k = 0; k < step && i + k < onset.length; k++) m = Math.max(m, onset[i + k]);
      env.push(m);
    }
    const frameSec = (hop * step) / sr;
    let bestLag = 10, best = -1;
    const minLag = Math.floor((60 / 180) / frameSec);
    const maxLag = Math.floor((60 / 70) / frameSec);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      for (let i = 0; i < env.length - lag; i++) s += env[i] * env[i + lag];
      const bpm = 60 / (lag * frameSec);
      s *= 1 - Math.min(1, Math.abs(bpm - 133) / 90) * 0.12;
      if (s > best) { best = s; bestLag = lag; }
    }
    let bpm = 60 / (bestLag * frameSec);
    while (bpm < 90) bpm *= 2;
    while (bpm > 180) bpm /= 2;
    return Math.round(bpm * 10) / 10;
  }

  function buildChartFromAnalysis(analysis, diffKey) {
    const d = DIFF[diffKey] || DIFF.normal;
    const { onsets, duration, bpm } = analysis;
    const beat = 60 / bpm;
    const sorted = onsets.slice().sort((a, b) => b.strength - a.strength);
    const target = Math.max(40, Math.floor(onsets.length * Math.min(1, d.density)));
    const chosen = [], used = [];
    const tooClose = (t) => used.some((u) => Math.abs(u - t) < d.minGap);
    for (const p of sorted) {
      if (chosen.length >= target) break;
      if (p.t < 0.35 || p.t > duration - 0.5) continue;
      if (tooClose(p.t)) continue;
      chosen.push(p); used.push(p.t);
    }
    if (d.density >= 0.8) {
      const gridStep = d.density >= 1.2 ? beat / 2 : beat;
      const first = chosen[0]?.t || 1;
      for (let t = Math.ceil(first / gridStep) * gridStep; t < duration - 0.6; t += gridStep) {
        if (tooClose(t)) continue;
        const near = onsets.some((o) => Math.abs(o.t - t) < gridStep * 0.45 && o.strength > 0.12);
        if (near || d.density >= 1.1) {
          if (Math.random() < (d.density >= 1.2 ? 0.85 : 0.55)) {
            chosen.push({ t, strength: 0.35 }); used.push(t);
          }
        }
      }
    }
    chosen.sort((a, b) => a.t - b.t);
    const notesOut = [];
    let lastLane = 0, pattern = 0, step = 0;
    for (let i = 0; i < chosen.length; i++) {
      const p = chosen[i];
      if (i % 10 === 0) pattern = (pattern + 1) % 7;
      step++;
      const strong = p.strength > 0.5;
      let lanes = [];
      if (strong && Math.random() < d.jumps) {
        const a = Math.floor(Math.random() * 4);
        lanes = [a, (a + 1 + Math.floor(Math.random() * 2)) % 4];
      } else if (pattern === 0) lanes = [step % 4];
      else if (pattern === 1) lanes = [step % 2 === 0 ? 0 : 3];
      else if (pattern === 2) lanes = [step % 2 === 0 ? 1 : 2];
      else if (pattern === 3) lanes = [(lastLane + 1) % 4];
      else if (pattern === 4) lanes = [(lastLane + 2) % 4];
      else lanes = [Math.floor(Math.random() * 4)];

      // occasional holds on strong notes
      const makeHold = strong && Math.random() < (d.density > 1 ? 0.18 : 0.1);
      for (const lane of [...new Set(lanes)]) {
        if (makeHold && lanes.length === 1) {
          const end = Math.min(duration - 0.3, p.t + beat * (1 + Math.floor(Math.random() * 2)));
          notesOut.push({ time: p.t, lane, type: "hold", endTime: end });
        } else {
          notesOut.push({ time: p.t, lane, type: "tap" });
        }
        lastLane = lane;
      }
    }
    notesOut.sort((a, b) => a.time - b.time || a.lane - b.lane);
    const clean = [], seen = new Set();
    for (const n of notesOut) {
      const k = n.time.toFixed(3) + ":" + n.lane;
      if (seen.has(k)) continue;
      seen.add(k);
      clean.push(n);
    }
    return clean;
  }

  // ---------- catalog UI ----------
  function officialSongs() {
    return [
      {
        id: "official_tutorial",
        kind: "tutorial",
        title: "Tutorial Beat",
        artist: "rhythm tap",
        badge: "tutorial",
        badgeLabel: "tutorial",
        desc: "Aprenda taps e holds com batida simples.",
        bpm: 100,
        cover: null,
        getDuration: () => tutorialBuffer?.duration || 40,
      },
      {
        id: "official_thunderstruck",
        kind: "official",
        title: "Thunderstruck",
        artist: "AC/DC",
        badge: "official",
        badgeLabel: "official",
        desc: "Chart denso gerado no ritmo da faixa.",
        bpm: thunderAnalysis?.bpm || 133,
        cover: null,
        getDuration: () => thunderBuffer?.duration || 0,
        noteHint: thunderAnalysis ? `${thunderAnalysis.onsets.length} onsets` : "…",
      },
    ];
  }

  async function refreshSongList() {
    communityCache = await RhythmDB.listSongs();
    const list = $("song-list");
    list.innerHTML = "";
    const all = [
      ...officialSongs(),
      ...communityCache.map((s) => ({
        id: s.id,
        kind: "community",
        title: s.title,
        artist: s.artist,
        badge: "community",
        badgeLabel: "community",
        desc: "chart da comunidade",
        bpm: s.bpm,
        cover: RhythmDB.coverURL(s),
        getDuration: () => s.duration,
        noteCount: (s.notes || []).length,
        song: s,
      })),
    ];
    $("song-count-hint").textContent = `${all.length} maps`;

    for (const song of all) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "song-card" + (selectedSongId === song.id ? " selected" : "");
      const thumb = song.cover
        ? `<div class="cover-thumb"><img src="${song.cover}" alt=""></div>`
        : `<div class="cover-thumb">${escapeHtml(song.title.slice(0, 1).toUpperCase())}</div>`;
      btn.innerHTML = `
        ${thumb}
        <div>
          <h3><span class="badge ${song.badge}">${song.badgeLabel}</span>${escapeHtml(song.title)}</h3>
          <p>${escapeHtml(song.artist)}</p>
        </div>
        <div class="meta">
          ${song.bpm ? song.bpm + " bpm" : ""}<br/>
          ${fmtTime(song.getDuration())}
          ${song.noteCount != null ? "<br/>" + song.noteCount + " notes" : ""}
        </div>`;
      btn.addEventListener("click", () => selectSong(song.id));
      list.appendChild(btn);
    }
    if (!selectedSongId && all[0]) selectSong(all[0].id);
    else if (selectedSongId) selectSong(selectedSongId);
  }

  function selectSong(id) {
    selectedSongId = id;
    [...$("song-list").children].forEach((el) => el.classList.remove("selected"));
    const all = [
      ...officialSongs().map((s) => s.id),
      ...communityCache.map((s) => s.id),
    ];
    const idx = all.indexOf(id);
    if (idx >= 0 && $("song-list").children[idx]) {
      $("song-list").children[idx].classList.add("selected");
    }

    const official = officialSongs().find((s) => s.id === id);
    const community = communityCache.find((s) => s.id === id);
    const detail = $("song-detail");
    const hero = $("cover-hero");
    const playBtn = $("btn-play-song");

    const setCover = (url, letter) => {
      if (url) hero.innerHTML = `<img src="${url}" alt="">`;
      else hero.innerHTML = `<div class="cover-placeholder">${letter || "?"}</div>`;
    };

    if (official) {
      setCover(null, official.title[0]);
      detail.innerHTML = `
        <h3>${escapeHtml(official.title)}</h3>
        <p class="muted">${escapeHtml(official.artist)}</p>
        <p class="muted" style="margin-top:0.45rem">${escapeHtml(official.desc)}</p>
        <div class="chips">
          <span class="chip">${official.badgeLabel}</span>
          <span class="chip">${official.bpm} bpm</span>
          <span class="chip">${fmtTime(official.getDuration())}</span>
          ${official.noteHint ? `<span class="chip">${escapeHtml(official.noteHint)}</span>` : ""}
        </div>`;
      playBtn.disabled = official.id === "official_thunderstruck" && !thunderBuffer;
    } else if (community) {
      const url = RhythmDB.coverURL(community);
      setCover(url, community.title[0]);
      const holds = (community.notes || []).filter((n) => n.type === "hold").length;
      detail.innerHTML = `
        <h3>${escapeHtml(community.title)}</h3>
        <p class="muted">${escapeHtml(community.artist || "community")}</p>
        <div class="chips">
          <span class="chip">community</span>
          <span class="chip">${community.bpm || "?"} bpm</span>
          <span class="chip">${(community.notes || []).length} notes</span>
          <span class="chip">${holds} holds</span>
          ${community.bgImageBlob || community.bgImageBase64 ? '<span class="chip">bg img</span>' : ""}
          ${community.bgVideoBlob || community.bgVideoBase64 ? '<span class="chip">bg video</span>' : ""}
          ${community.hitSoundBlob || community.hitSoundBase64 ? '<span class="chip">hitsound</span>' : ""}
        </div>`;
      playBtn.disabled = false;
    } else {
      setCover(null, "?");
      detail.innerHTML = `<p class="muted">selecione uma música</p>`;
      playBtn.disabled = true;
    }
  }

  // ---------- settings UI ----------
  let rebindingLane = -1;

  function renderSettingsUI() {
    settings = RhythmSettings.load();
    const grid = $("keybind-grid");
    grid.innerHTML = "";
    const names = ["lane 1 (left)", "lane 2 (down)", "lane 3 (up)", "lane 4 (right)"];
    settings.keys.forEach((code, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "keybind-btn" + (rebindingLane === i ? " listening" : "");
      btn.innerHTML = `
        <span class="lane-dot" style="background:${LANE_COLORS[i]}"></span>
        <span class="key-code">${escapeHtml(keyLabel(code))}</span>
        <small>${names[i]}</small>`;
      btn.addEventListener("click", () => {
        rebindingLane = i;
        renderSettingsUI();
      });
      grid.appendChild(btn);
    });

    $("set-music-vol").value = settings.musicVol;
    $("set-sfx-vol").value = settings.sfxVol;
    $("set-hit-vol").value = settings.hitVol;
    $("set-offset").value = settings.offsetMs;
    $("set-bg-dim").value = settings.bgDim;
    $("set-note-style").value = settings.noteStyle;
    $("set-show-fps").checked = !!settings.showFps;
    $("set-flash").checked = settings.laneFlash !== false;
    $("set-particles").checked = settings.particles !== false;
    updateSettingLabels();
    $("hit-sound-status").textContent = settings.hitSoundBase64 ? "som personalizado carregado" : "padrão do jogo";
    loadCustomHitIcon();
  }

  function updateSettingLabels() {
    $("set-music-vol-val").textContent = Math.round(settings.musicVol * 100) + "%";
    $("set-sfx-vol-val").textContent = Math.round(settings.sfxVol * 100) + "%";
    $("set-hit-vol-val").textContent = Math.round(settings.hitVol * 100) + "%";
    $("set-offset-val").textContent = settings.offsetMs + " ms";
    $("set-bg-dim-val").textContent = Math.round(settings.bgDim * 100) + "%";
  }

  function persistSettings() {
    settings = RhythmSettings.save(settings);
    applyVolumes();
  }

  ["set-music-vol", "set-sfx-vol", "set-hit-vol", "set-offset", "set-bg-dim"].forEach((id) => {
    $(id).addEventListener("input", () => {
      settings.musicVol = parseFloat($("set-music-vol").value);
      settings.sfxVol = parseFloat($("set-sfx-vol").value);
      settings.hitVol = parseFloat($("set-hit-vol").value);
      settings.offsetMs = parseInt($("set-offset").value, 10);
      settings.bgDim = parseFloat($("set-bg-dim").value);
      updateSettingLabels();
      persistSettings();
    });
  });
  $("set-note-style").addEventListener("change", () => {
    settings.noteStyle = $("set-note-style").value;
    persistSettings();
  });
  $("set-show-fps").addEventListener("change", () => {
    settings.showFps = $("set-show-fps").checked;
    persistSettings();
  });
  $("set-flash").addEventListener("change", () => {
    settings.laneFlash = $("set-flash").checked;
    persistSettings();
  });
  $("set-particles").addEventListener("change", () => {
    settings.particles = $("set-particles").checked;
    persistSettings();
  });

  $("set-hit-sound").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    settings.hitSoundBase64 = await RhythmSettings.fileToBase64(f);
    settings.hitSoundMime = f.type || "audio/wav";
    persistSettings();
    await loadCustomHitFromSettings();
    $("hit-sound-status").textContent = f.name;
  });
  $("btn-clear-hit").addEventListener("click", () => {
    settings.hitSoundBase64 = null;
    settings.hitSoundMime = null;
    customHitBuffer = null;
    persistSettings();
    $("hit-sound-status").textContent = "padrão do jogo";
  });
  $("btn-test-hit").addEventListener("click", async () => {
    ensureAudio();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    playHitSound(null);
  });
  $("set-hit-icon").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    settings.hitIconBase64 = await RhythmSettings.fileToBase64(f);
    persistSettings();
    loadCustomHitIcon();
  });
  $("btn-clear-icon").addEventListener("click", () => {
    settings.hitIconBase64 = null;
    customHitIconImg = null;
    persistSettings();
    $("hit-icon-preview").textContent = "sem ícone";
  });
  $("btn-reset-settings").addEventListener("click", () => {
    if (!confirm("Resetar todas as opções?")) return;
    settings = RhythmSettings.reset();
    customHitBuffer = null;
    customHitIconImg = null;
    renderSettingsUI();
  });

  // ---------- community ----------
  async function refreshCommunity() {
    communityCache = await RhythmDB.listSongs();
    const list = $("community-list");
    const empty = $("community-empty");
    list.innerHTML = "";
    if (!communityCache.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    for (const s of communityCache) {
      const row = document.createElement("div");
      row.className = "song-card";
      row.style.cursor = "default";
      const url = RhythmDB.coverURL(s);
      const thumb = url
        ? `<div class="cover-thumb"><img src="${url}" alt=""></div>`
        : `<div class="cover-thumb">${escapeHtml((s.title || "?")[0])}</div>`;
      row.innerHTML = `
        ${thumb}
        <div>
          <h3><span class="badge community">community</span>${escapeHtml(s.title)}</h3>
          <p>${escapeHtml(s.artist || "—")} · ${(s.notes || []).length} notes · ${fmtTime(s.duration)}</p>
        </div>
        <div class="row-actions">
          <button class="btn primary sm" data-act="play">play</button>
          <button class="btn sm" data-act="export">export</button>
          <button class="btn ghost sm" data-act="del">del</button>
        </div>`;
      row.querySelector('[data-act="play"]').onclick = () => {
        selectedSongId = s.id;
        navigate("songs").then(() => { selectSong(s.id); startPlaySelected(); });
      };
      row.querySelector('[data-act="export"]').onclick = () => exportSongFile(s);
      row.querySelector('[data-act="del"]').onclick = async () => {
        if (!confirm(`Apagar "${s.title}"?`)) return;
        await RhythmDB.deleteSong(s.id);
        await refreshCommunity();
      };
      list.appendChild(row);
    }
  }

  async function exportSongFile(song) {
    try {
      const pack = await RhythmDB.exportPack(song);
      const blob = new Blob([JSON.stringify(pack)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(song.title || "chart").replace(/[^\w\-]+/g, "_")}.rtp`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      alert("Erro: " + e.message);
    }
  }

  $("import-pack").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const song = await RhythmDB.importPack(JSON.parse(await file.text()));
      alert(`Importado: ${song.title}`);
      await refreshCommunity();
    } catch (err) {
      alert("Falha: " + err.message);
    }
  });

  // ---------- bootstrap ----------
  async function bootstrap() {
    showScreen("main");
    screens.loading.classList.add("active");
    setLoad(5, "áudio…", "loading");
    try {
      ensureAudio();
      await loadCustomHitFromSettings();
      loadCustomHitIcon();
      setLoad(20, "tutorial…");
      tutorialBuffer = buildTutorialBuffer();
      setLoad(35, "thunderstruck…");
      try {
        const res = await fetch("thunderstruck.mp3");
        if (!res.ok) throw new Error("HTTP " + res.status);
        const ab = await res.arrayBuffer();
        setLoad(55, "decode…");
        thunderBuffer = await audioCtx.decodeAudioData(ab.slice(0));
        setLoad(75, "beat detect…");
        await new Promise((r) => setTimeout(r, 20));
        thunderAnalysis = analyzeBuffer(thunderBuffer);
        setLoad(100, `${thunderAnalysis.bpm} bpm · ${thunderAnalysis.onsets.length} onsets`);
      } catch (err) {
        console.error(err);
        setLoad(100, "thunderstruck offline — use start.bat", "aviso");
      }
      setTimeout(() => screens.loading.classList.remove("active"), 350);
    } catch (e) {
      $("load-status").textContent = e.message;
    }
    // apply saved note style to song select
    $("noteStyle").value = settings.noteStyle || "circles";
    $("scrollSpeed").value = settings.scrollSpeed || 1.3;
    $("scrollSpeedVal").textContent = parseFloat($("scrollSpeed").value).toFixed(1) + "x";
    drawStylePreview();
  }

  // ---------- play ----------
  $("btn-play-song").addEventListener("click", () => startPlaySelected());
  $("scrollSpeed").addEventListener("input", (e) => {
    $("scrollSpeedVal").textContent = parseFloat(e.target.value).toFixed(1) + "x";
    settings.scrollSpeed = parseFloat(e.target.value);
    persistSettings();
  });
  $("noteStyle").addEventListener("change", () => {
    settings.noteStyle = $("noteStyle").value;
    persistSettings();
    drawStylePreview();
  });
  $("difficulty").addEventListener("change", () => {
    settings.difficulty = $("difficulty").value;
    persistSettings();
  });

  async function startPlaySelected() {
    if (!selectedSongId) return;
    settings = RhythmSettings.load();
    settings.difficulty = $("difficulty").value;
    settings.noteStyle = $("noteStyle").value;
    settings.scrollSpeed = parseFloat($("scrollSpeed").value);
    persistSettings();

    ensureAudio();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    lastPlayedSongId = selectedSongId;
    screens.loading.classList.add("active");
    setLoad(30, "chart…", "loading");
    playHitBuffer = null;
    clearPlayBg();

    try {
      if (selectedSongId === "official_tutorial") {
        playBuffer = tutorialBuffer;
        playMeta = { title: "Tutorial Beat", artist: "rhythm tap", bpm: 100, duration: tutorialBuffer.duration };
        playNotes = prepNotes(buildTutorialChart());
      } else if (selectedSongId === "official_thunderstruck") {
        if (!thunderBuffer || !thunderAnalysis) throw new Error("Thunderstruck não carregou");
        playBuffer = thunderBuffer;
        playMeta = { title: "Thunderstruck", artist: "AC/DC", bpm: thunderAnalysis.bpm, duration: thunderBuffer.duration };
        playNotes = prepNotes(buildChartFromAnalysis(thunderAnalysis, settings.difficulty));
      } else {
        const song = await RhythmDB.getSong(selectedSongId);
        if (!song) throw new Error("não encontrado");
        const ab = await (song.audioBlob || RhythmDB.base64ToBlob(song.audioBase64, song.mime)).arrayBuffer();
        playBuffer = await audioCtx.decodeAudioData(ab.slice(0));
        playMeta = {
          title: song.title,
          artist: song.artist || "community",
          bpm: song.bpm || 120,
          duration: song.duration || playBuffer.duration,
        };
        let notes = (song.notes || []).map((n) => ({
          time: n.time, lane: n.lane, type: n.type || "tap", endTime: n.endTime,
        }));
        notes = filterCommunityByDiff(notes, settings.difficulty);
        playNotes = prepNotes(notes);
        await applySongMedia(song);
      }

      chartEnd = playMeta.duration;
      beatPeriod = 60 / (playMeta.bpm || 120);
      stats.total = playNotes.length;
      setLoad(100, `${playNotes.length} notes`);
      screens.loading.classList.remove("active");
      beginGameplay();
    } catch (e) {
      alert(e.message);
      screens.loading.classList.remove("active");
    }
  }

  function prepNotes(notes) {
    return notes
      .map((n) => ({
        time: n.time,
        lane: n.lane,
        type: n.type === "hold" ? "hold" : "tap",
        endTime: n.endTime,
        hit: false,
        missed: false,
        judged: false,
        holdActive: false,
        holdDone: false,
      }))
      .sort((a, b) => a.time - b.time || a.lane - b.lane);
  }

  function filterCommunityByDiff(notes, diff) {
    if (diff === "insane" || diff === "hard") return notes;
    if (diff === "normal") return notes.filter((_, i) => i % 5 !== 4);
    const out = [];
    let last = -999;
    for (const n of notes) {
      if (n.time - last < 0.2) continue;
      out.push(n);
      last = n.time;
    }
    return out;
  }

  async function applySongMedia(song) {
    // bg image
    const imgBlob = song.bgImageBlob || (song.bgImageBase64 ? RhythmDB.base64ToBlob(song.bgImageBase64, song.bgImageMime) : null);
    if (imgBlob) {
      if (playBgUrls.image) URL.revokeObjectURL(playBgUrls.image);
      playBgUrls.image = URL.createObjectURL(imgBlob);
      const el = $("play-bg-image");
      el.style.backgroundImage = `url(${playBgUrls.image})`;
      el.classList.add("active");
    }
    // bg video
    const vidBlob = song.bgVideoBlob || (song.bgVideoBase64 ? RhythmDB.base64ToBlob(song.bgVideoBase64, song.bgVideoMime) : null);
    if (vidBlob) {
      if (playBgUrls.video) URL.revokeObjectURL(playBgUrls.video);
      playBgUrls.video = URL.createObjectURL(vidBlob);
      const v = $("play-bg-video");
      v.src = playBgUrls.video;
      v.classList.add("active");
      try { await v.play(); } catch (_) {}
    }
    // chart hitsound
    const hs = song.hitSoundBlob || (song.hitSoundBase64 ? RhythmDB.base64ToBlob(song.hitSoundBase64, song.hitSoundMime) : null);
    if (hs) {
      try {
        playHitBuffer = await audioCtx.decodeAudioData((await hs.arrayBuffer()).slice(0));
      } catch (_) {}
    }
  }

  function clearPlayBg() {
    $("play-bg-image").classList.remove("active");
    $("play-bg-image").style.backgroundImage = "";
    const v = $("play-bg-video");
    v.classList.remove("active");
    v.pause();
    v.removeAttribute("src");
    v.load();
    if (playBgUrls.image) { URL.revokeObjectURL(playBgUrls.image); playBgUrls.image = null; }
    if (playBgUrls.video) { URL.revokeObjectURL(playBgUrls.video); playBgUrls.video = null; }
  }

  function resetStats() {
    Object.assign(stats, { score: 0, combo: 0, maxCombo: 0, health: 100, perfect: 0, great: 0, good: 0, miss: 0 });
    particles.length = 0;
    hitIcons.length = 0;
    for (let i = 0; i < 4; i++) { laneFlash[i] = 0; lanePress[i] = false; delete activeHolds[i]; }
    updateHUD();
  }

  function stopMusic() {
    if (musicSource) {
      try { musicSource.stop(); } catch (_) {}
      try { musicSource.disconnect(); } catch (_) {}
      musicSource = null;
    }
  }

  function playMusicFrom(offsetSec) {
    stopMusic();
    if (!playBuffer) return;
    const src = audioCtx.createBufferSource();
    src.buffer = playBuffer;
    src.connect(musicGain);
    const off = clamp(offsetSec, 0, playBuffer.duration - 0.05);
    src.start(0, off);
    musicSource = src;
    playStartedAt = audioCtx.currentTime;
    musicOffset = off;
    // sync bg video
    const v = $("play-bg-video");
    if (v.classList.contains("active")) {
      try { v.currentTime = off; v.play(); } catch (_) {}
    }
  }

  function getRawSongTime() {
    if (state === "paused") return pauseAt;
    if (!audioCtx) return 0;
    return musicOffset + (audioCtx.currentTime - playStartedAt);
  }

  function getSongTime() {
    // offset: positivo atrasa as notas (música “adiantada” nos fones)
    return getRawSongTime() + (settings.offsetMs || 0) / 1000;
  }

  function beginGameplay() {
    resetStats();
    $("song-title").textContent = `${playMeta.artist} — ${playMeta.title}`;
    $("play-dim").style.opacity = String(settings.bgDim ?? 0.55);
    $("fps-meter").classList.toggle("hidden", !settings.showFps);
    showScreen("game");
    setupTouch();
    playMusicFrom(0);
    state = "playing";
    cancelAnimationFrame(animId);
    lastFrame = performance.now();
    loop();
  }

  function setupTouch() {
    const touch = $("touch-keys");
    const labels = getKeyMap().map(keyLabel);
    [...touch.children].forEach((btn, i) => { btn.textContent = labels[i]; });
    if (matchMedia("(pointer: coarse)").matches || W < 700) touch.classList.remove("hidden");
    else touch.classList.add("hidden");
  }

  function pauseGame() {
    if (state !== "playing") return;
    pauseAt = getRawSongTime();
    state = "paused";
    stopMusic();
    $("play-bg-video").pause();
    showScreen("pause", true);
  }

  async function resumeGame() {
    if (state !== "paused") return;
    if (audioCtx.state === "suspended") await audioCtx.resume();
    playMusicFrom(pauseAt);
    state = "playing";
    showScreen("game");
    cancelAnimationFrame(animId);
    lastFrame = performance.now();
    loop();
  }

  function endGame(failed) {
    state = "result";
    stopMusic();
    $("play-bg-video").pause();
    const acc = accuracy();
    $("result-rank").textContent = failed ? "F" : rankFrom(acc, stats.miss);
    $("result-rank").className = "rank" + (failed ? " fail" : "");
    $("result-title").textContent = failed ? "failed…" : "clear!";
    $("result-song-name").textContent = `${playMeta.artist} — ${playMeta.title}`;
    $("res-score").textContent = Math.floor(stats.score).toLocaleString("pt-BR");
    $("res-acc").textContent = acc.toFixed(2) + "%";
    $("res-combo").textContent = stats.maxCombo;
    $("res-perfect").textContent = stats.perfect;
    $("res-great").textContent = stats.great;
    $("res-good").textContent = stats.good;
    $("res-miss").textContent = stats.miss;
    $("res-notes").textContent = stats.total;
    showScreen("result");
  }

  function rankFrom(acc, misses) {
    if (misses === 0 && acc >= 99.5) return "SS";
    if (acc >= 97) return "S";
    if (acc >= 90) return "A";
    if (acc >= 80) return "B";
    if (acc >= 70) return "C";
    return "D";
  }
  function accuracy() {
    const j = stats.perfect + stats.great + stats.good + stats.miss;
    if (!j) return 100;
    return (stats.perfect * 100 + stats.great * 75 + stats.good * 40) / j;
  }
  function updateHUD() {
    $("hud-score").textContent = Math.floor(stats.score).toLocaleString("pt-BR");
    $("hud-combo").textContent = stats.combo;
    $("hud-acc").textContent = accuracy().toFixed(1) + "%";
    $("health-fill").style.width = clamp(stats.health, 0, 100) + "%";
  }
  function showJudgment(text, cls) {
    const el = $("judgment");
    el.textContent = text;
    el.className = cls + " show";
    clearTimeout(showJudgment._t);
    showJudgment._t = setTimeout(() => el.classList.remove("show"), 350);
  }

  function playHitSound(chartBuffer) {
    if (!audioCtx) return;
    const buf = chartBuffer || playHitBuffer || customHitBuffer;
    const t = audioCtx.currentTime;
    if (buf) {
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(hitGain);
      src.start(t);
      return;
    }
    // default blip
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.05);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g); g.connect(hitGain);
    o.start(t); o.stop(t + 0.11);
  }

  function playMissSfx() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(100, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g); g.connect(sfxGain);
    o.start(t); o.stop(t + 0.15);
  }

  function scoreHit(quality, lane) {
    let points, heal;
    if (quality === "perfect") { points = 350; heal = 1.2; stats.perfect++; }
    else if (quality === "great") { points = 200; heal = 0.5; stats.great++; }
    else { points = 100; heal = 0; stats.good++; }
    stats.combo++;
    stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
    stats.score += points * (1 + Math.min(stats.combo, 50) * 0.02);
    stats.health = clamp(stats.health + heal, 0, 100);
    playHitSound();
    showJudgment(quality.toUpperCase(), quality);
    if (settings.particles !== false) spawnHitParticles(lane, quality);
    if (customHitIconImg) spawnHitIcon(lane);
    updateHUD();
  }

  function registerMiss(note) {
    if (note.judged && note.hit && note.type !== "hold") return;
    if (note.type === "hold" && note.holdDone) return;
    note.judged = true;
    note.missed = true;
    note.hit = false;
    note.holdDone = true;
    if (activeHolds[note.lane] === note) delete activeHolds[note.lane];
    stats.miss++;
    stats.combo = 0;
    stats.health = clamp(stats.health - 7, 0, 100);
    playMissSfx();
    showJudgment("MISS", "miss");
    updateHUD();
    if (stats.health <= 0) endGame(true);
  }

  function tryHit(lane) {
    if (state !== "playing") return;
    lanePress[lane] = true;
    if (settings.laneFlash !== false) laneFlash[lane] = 1;

    const t = getSongTime();
    let best = null, bestDt = Infinity;
    for (const n of playNotes) {
      if (n.lane !== lane || n.judged) continue;
      if (n.type === "hold" && n.holdActive) continue;
      const dtMs = Math.abs((n.time - t) * 1000);
      if (dtMs <= WINDOWS.miss && dtMs < bestDt) { bestDt = dtMs; best = n; }
      if (n.time - t > 0.35) break;
    }
    if (!best) return;

    if (bestDt > WINDOWS.good) {
      // still in miss window edge
      if (bestDt <= WINDOWS.miss) { registerMiss(best); }
      return;
    }

    let quality = bestDt <= WINDOWS.perfect ? "perfect" : bestDt <= WINDOWS.great ? "great" : "good";

    if (best.type === "hold") {
      best.holdActive = true;
      best.hit = true;
      best.headQuality = quality;
      activeHolds[lane] = best;
      scoreHit(quality, lane);
    } else {
      best.judged = true;
      best.hit = true;
      scoreHit(quality, lane);
    }
  }

  function releaseLane(lane) {
    lanePress[lane] = false;
    if (state !== "playing") return;
    const hold = activeHolds[lane];
    if (!hold) return;
    const t = getSongTime();
    const end = hold.endTime || hold.time;
    // released too early?
    if (t < end - 0.12) {
      registerMiss(hold);
      return;
    }
    // complete hold
    hold.judged = true;
    hold.holdDone = true;
    hold.hit = true;
    delete activeHolds[lane];
    // bonus for finishing hold
    stats.score += 150 * (1 + Math.min(stats.combo, 30) * 0.02);
    stats.combo++;
    stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
    playHitSound();
    showJudgment("HOLD", "perfect");
    updateHUD();
  }

  // auto-complete holds if held past end
  function updateHolds(t) {
    for (let lane = 0; lane < 4; lane++) {
      const hold = activeHolds[lane];
      if (!hold) continue;
      const end = hold.endTime || hold.time;
      if (t >= end) {
        if (lanePress[lane]) {
          hold.judged = true;
          hold.holdDone = true;
          hold.hit = true;
          delete activeHolds[lane];
          stats.score += 150 * (1 + Math.min(stats.combo, 30) * 0.02);
          stats.combo++;
          stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
          playHitSound();
          showJudgment("HOLD", "perfect");
          updateHUD();
        }
      }
    }
  }

  // ---------- input ----------
  window.addEventListener("keydown", (e) => {
    if (rebindingLane >= 0 && screens.settings.classList.contains("active")) {
      e.preventDefault();
      if (e.code === "Escape") { rebindingLane = -1; renderSettingsUI(); return; }
      // avoid modifier-only
      if (["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight"].includes(e.code) && e.location !== undefined) {
        // still allow if user wants
      }
      settings.keys[rebindingLane] = e.code;
      // resolve duplicates
      for (let i = 0; i < 4; i++) {
        if (i !== rebindingLane && settings.keys[i] === e.code) {
          settings.keys[i] = ["KeyZ", "KeyX", "KeyC", "KeyV"][i];
        }
      }
      rebindingLane = -1;
      persistSettings();
      renderSettingsUI();
      return;
    }

    if (state === "editing") return handleEditorKey(e);
    if (e.repeat) return;
    if (e.code === "Escape") {
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
      return;
    }
    if (e.code === "Space" && state === "paused") {
      e.preventDefault();
      resumeGame();
      return;
    }
    const lane = laneFromCode(e.code);
    if (lane >= 0 && state === "playing") {
      e.preventDefault();
      tryHit(lane);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (state === "editing") return;
    const lane = laneFromCode(e.code);
    if (lane >= 0) releaseLane(lane);
  });

  $("touch-keys").addEventListener("pointerdown", (e) => {
    const btn = e.target.closest(".touch-key");
    if (!btn || state !== "playing") return;
    e.preventDefault();
    btn.classList.add("pressed");
    tryHit(+btn.dataset.lane);
  });
  const relT = (e) => {
    const btn = e.target.closest(".touch-key");
    if (!btn) return;
    btn.classList.remove("pressed");
    releaseLane(+btn.dataset.lane);
  };
  $("touch-keys").addEventListener("pointerup", relT);
  $("touch-keys").addEventListener("pointercancel", relT);

  $("btn-resume").onclick = resumeGame;
  $("btn-restart").onclick = () => {
    stopMusic();
    if (lastPlayedSongId) { selectedSongId = lastPlayedSongId; startPlaySelected(); }
  };
  $("btn-quit").onclick = async () => { stopMusic(); clearPlayBg(); state = "menu"; await navigate("songs"); };
  $("btn-again").onclick = () => {
    if (lastPlayedSongId) { selectedSongId = lastPlayedSongId; startPlaySelected(); }
  };
  $("btn-menu").onclick = async () => { clearPlayBg(); state = "menu"; await navigate("songs"); };

  // ---------- drawing helpers ----------
  function resizeGame() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    gameCanvas.width = Math.floor(W * dpr);
    gameCanvas.height = Math.floor(H * dpr);
    gameCanvas.style.width = W + "px";
    gameCanvas.style.height = H + "px";
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getLayout(cw, ch) {
    const laneW = Math.min(96, cw * 0.15);
    const gap = Math.min(14, cw * 0.016);
    const totalW = laneW * 4 + gap * 3;
    const left = (cw - totalW) / 2;
    const hitY = ch * 0.82;
    const topY = ch * 0.1;
    const laneX = [0, 1, 2, 3].map((i) => left + i * (laneW + gap) + laneW / 2);
    return { laneW, gap, totalW, left, hitY, topY, laneX, cw, ch };
  }

  function drawArrow(c, dir, s, col) {
    c.save();
    const rot = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[dir];
    c.rotate(rot);
    const w = s * 0.85, h = s;
    c.beginPath();
    c.moveTo(0, -h * 0.55);
    c.lineTo(w * 0.55, 0.05 * h); c.lineTo(w * 0.22, 0.05 * h); c.lineTo(w * 0.22, h * 0.5);
    c.lineTo(-w * 0.22, h * 0.5); c.lineTo(-w * 0.22, 0.05 * h); c.lineTo(-w * 0.55, 0.05 * h);
    c.closePath();
    const g = c.createLinearGradient(0, -h * 0.55, 0, h * 0.5);
    g.addColorStop(0, "#fff"); g.addColorStop(0.35, col); g.addColorStop(1, shade(col, -45));
    c.fillStyle = g; c.fill();
    c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = 2; c.stroke();
    c.restore();
  }

  function drawNoteShape(c, style, lane, x, y, size, col) {
    c.save();
    c.translate(x, y);
    c.shadowColor = col;
    c.shadowBlur = 14;
    if (style === "circles") {
      const r = size * 0.42;
      const g = c.createRadialGradient(0, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, "#fff"); g.addColorStop(0.35, col); g.addColorStop(1, shade(col, -50));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "rgba(255,255,255,0.5)"; c.lineWidth = 2; c.stroke();
    } else if (style === "diamonds") {
      const s = size * 0.4;
      c.beginPath(); c.moveTo(0, -s); c.lineTo(s, 0); c.lineTo(0, s); c.lineTo(-s, 0); c.closePath();
      const g = c.createLinearGradient(0, -s, 0, s);
      g.addColorStop(0, "#fff"); g.addColorStop(0.4, col); g.addColorStop(1, shade(col, -40));
      c.fillStyle = g; c.fill();
    } else if (style === "rings") {
      c.strokeStyle = col; c.lineWidth = 4;
      c.beginPath(); c.arc(0, 0, size * 0.4, 0, Math.PI * 2); c.stroke();
    } else if (style === "arrows") {
      drawArrow(c, ARROW_DIRS[lane], size * 0.48, col);
    } else {
      const w = size * 0.85, h = size * 0.32;
      const g = c.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, "#fff"); g.addColorStop(0.3, col); g.addColorStop(1, shade(col, -40));
      c.fillStyle = g; roundRect(c, -w / 2, -h / 2, w, h, 6); c.fill();
    }
    c.restore();
  }

  function drawReceptor(c, style, lane, x, y, size, col, pressed) {
    c.save();
    c.translate(x, y);
    if (pressed) { c.shadowColor = col; c.shadowBlur = 28; }
    if (style === "circles" || style === "rings") {
      c.strokeStyle = col; c.lineWidth = pressed ? 4 : 2.5; c.globalAlpha = pressed ? 1 : 0.65;
      c.beginPath(); c.arc(0, 0, size * 0.42, 0, Math.PI * 2); c.stroke();
      if (pressed) { c.fillStyle = col; c.globalAlpha = 0.25; c.beginPath(); c.arc(0, 0, size * 0.42, 0, Math.PI * 2); c.fill(); }
    } else if (style === "arrows") {
      c.globalAlpha = pressed ? 1 : 0.4;
      if (pressed) drawArrow(c, ARROW_DIRS[lane], size * 0.48, col);
      else {
        c.strokeStyle = col; c.lineWidth = 2.5;
        // simple outline circle fallback
        c.beginPath(); c.arc(0, 0, size * 0.38, 0, Math.PI * 2); c.stroke();
      }
    } else if (style === "diamonds") {
      const s = size * 0.4;
      c.strokeStyle = col; c.lineWidth = 2.5; c.globalAlpha = pressed ? 1 : 0.65;
      c.beginPath(); c.moveTo(0, -s); c.lineTo(s, 0); c.lineTo(0, s); c.lineTo(-s, 0); c.closePath(); c.stroke();
    } else {
      const w = size * 0.82, h = 16;
      c.fillStyle = pressed ? col : "rgba(255,255,255,0.12)";
      roundRect(c, -w / 2, -h / 2, w, h, 6); c.fill();
      c.strokeStyle = col; c.globalAlpha = 0.75; c.lineWidth = 2.5;
      roundRect(c, -w / 2, -h / 2, w, h, 6); c.stroke();
    }
    c.restore();
  }

  function drawHoldBody(c, style, lane, x, yHead, yTail, size, col) {
    // yTail is further up (earlier) or down depending on scroll — head at hit, tail toward spawn
    const top = Math.min(yHead, yTail);
    const bot = Math.max(yHead, yTail);
    const w = size * 0.28;
    c.save();
    c.fillStyle = col;
    c.globalAlpha = 0.45;
    roundRect(c, x - w / 2, top, w, Math.max(8, bot - top), 6);
    c.fill();
    c.globalAlpha = 0.85;
    c.strokeStyle = col;
    c.lineWidth = 2;
    roundRect(c, x - w / 2, top, w, Math.max(8, bot - top), 6);
    c.stroke();
    c.restore();
    drawNoteShape(c, style, lane, x, yHead, size, col);
    // tail cap
    c.save();
    c.translate(x, yTail);
    c.fillStyle = col;
    c.globalAlpha = 0.9;
    c.beginPath(); c.arc(0, 0, size * 0.18, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function spawnHitParticles(lane, quality) {
    const layout = getLayout(W, H);
    const n = quality === "perfect" ? 14 : 8;
    for (let i = 0; i < n; i++) {
      const ang = rand(0, Math.PI * 2), sp = rand(80, 280);
      particles.push({
        x: layout.laneX[lane], y: layout.hitY,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 40,
        life: 1, decay: rand(1.8, 3.2), size: rand(2, 5), color: LANE_COLORS[lane],
      });
    }
  }

  function spawnHitIcon(lane) {
    const layout = getLayout(W, H);
    hitIcons.push({ x: layout.laneX[lane], y: layout.hitY, life: 1, lane });
  }

  function noteY(time, songTime, layout, scrollSpeed) {
    const approachSec = 1.55 / scrollSpeed;
    const dt = time - songTime;
    const progress = 1 - dt / approachSec;
    const spawnY = layout.topY + 24;
    return spawnY + (layout.hitY - spawnY) * progress;
  }

  // ---------- game loop ----------
  let lastFrame = performance.now();
  function loop() {
    if (state !== "playing") return;
    animId = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    fpsFrames++;
    if (now - fpsLast > 500) {
      fpsVal = Math.round((fpsFrames * 1000) / (now - fpsLast));
      fpsFrames = 0; fpsLast = now;
      if (settings.showFps) $("fps-meter").textContent = fpsVal + " fps";
    }

    const t = getSongTime();
    const layout = getLayout(W, H);
    const style = settings.noteStyle || "circles";
    const scroll = settings.scrollSpeed || 1.3;

    for (const n of playNotes) {
      if (n.judged) continue;
      if (n.type === "hold" && n.holdActive) continue;
      if (t - n.time > WINDOWS.miss / 1000) registerMiss(n);
    }
    updateHolds(t);

    for (let i = 0; i < 4; i++) laneFlash[i] = Math.max(0, laneFlash[i] - dt * 4);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = hitIcons.length - 1; i >= 0; i--) {
      hitIcons[i].life -= dt * 2.5;
      hitIcons[i].y -= 40 * dt;
      if (hitIcons[i].life <= 0) hitIcons.splice(i, 1);
    }

    // clear transparent — bg video/image shows through
    gctx.clearRect(0, 0, W, H);
    if (!$("play-bg-image").classList.contains("active") && !$("play-bg-video").classList.contains("active")) {
      const g = gctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#241020"); g.addColorStop(1, "#0a0810");
      gctx.fillStyle = g; gctx.fillRect(0, 0, W, H);
    }

    const { left, laneW, gap, hitY, topY, laneX, totalW } = layout;
    gctx.fillStyle = "rgba(10,8,18,0.45)";
    roundRect(gctx, left - 18, topY - 12, totalW + 36, hitY - topY + 78, 18);
    gctx.fill();

    for (let i = 0; i < 4; i++) {
      const x = left + i * (laneW + gap);
      const flash = laneFlash[i];
      gctx.fillStyle = flash > 0 ? `rgba(255,255,255,${0.05 + flash * 0.12})` : "rgba(255,255,255,0.03)";
      roundRect(gctx, x, topY, laneW, hitY - topY + 48, 10); gctx.fill();
      drawReceptor(gctx, style, i, laneX[i], hitY, laneW, LANE_COLORS[i], lanePress[i] || !!activeHolds[i]);
      gctx.fillStyle = "rgba(255,255,255,0.45)";
      gctx.font = `700 ${Math.max(11, laneW * 0.18)}px "Segoe UI",sans-serif`;
      gctx.textAlign = "center"; gctx.textBaseline = "top";
      gctx.fillText(keyLabel(getKeyMap()[i]), laneX[i], hitY + 28);
    }

    const approachSec = 1.55 / scroll;
    for (const n of playNotes) {
      if (n.missed) continue;
      if (n.type === "tap" && n.judged && n.hit) continue;
      if (n.type === "hold" && n.holdDone) continue;

      if (n.type === "hold") {
        const end = n.endTime || n.time;
        // skip if entirely past
        if (t - end > 0.3 && !n.holdActive) continue;
        if (end - t > approachSec + 0.2 && n.time - t > approachSec + 0.2) continue;
        let yHead = noteY(n.time, t, layout, scroll);
        let yTail = noteY(end, t, layout, scroll);
        if (n.holdActive) yHead = hitY;
        // clamp visual
        if (yTail > hitY + 40 && yHead > hitY + 40) continue;
        drawHoldBody(gctx, style, n.lane, laneX[n.lane], yHead, yTail, laneW, LANE_COLORS[n.lane]);
      } else {
        const dtN = n.time - t;
        if (dtN > approachSec + 0.1 || dtN < -0.25) continue;
        const y = noteY(n.time, t, layout, scroll);
        drawNoteShape(gctx, style, n.lane, laneX[n.lane], y, laneW, LANE_COLORS[n.lane]);
      }
    }

    for (const p of particles) {
      gctx.globalAlpha = clamp(p.life, 0, 1);
      gctx.fillStyle = p.color;
      gctx.beginPath(); gctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2); gctx.fill();
    }
    gctx.globalAlpha = 1;
    if (customHitIconImg) {
      for (const hi of hitIcons) {
        gctx.globalAlpha = clamp(hi.life, 0, 1);
        const s = 36 * (0.6 + hi.life * 0.4);
        gctx.drawImage(customHitIconImg, hi.x - s / 2, hi.y - s / 2, s, s);
      }
      gctx.globalAlpha = 1;
    }

    if (stats.combo >= 5) {
      gctx.textAlign = "center"; gctx.textBaseline = "middle";
      gctx.font = `900 ${Math.min(72, W * 0.1)}px "Segoe UI",sans-serif`;
      gctx.fillStyle = "rgba(255,255,255,0.08)";
      gctx.fillText(String(stats.combo), W / 2, H * 0.38);
    }

    const p = clamp(t / (playBuffer?.duration || 1), 0, 1);
    gctx.fillStyle = "rgba(255,255,255,0.08)"; gctx.fillRect(0, 0, W, 3);
    gctx.fillStyle = "#ff66aa"; gctx.fillRect(0, 0, W * p, 3);

    if (playBuffer && t >= playBuffer.duration - 0.05) {
      if (!playNotes.some((n) => !n.judged && !n.holdDone) || t >= playBuffer.duration + 0.5) endGame(false);
    }
  }

  function drawStylePreview() {
    const style = $("noteStyle").value;
    const cw = previewCanvas.width, ch = previewCanvas.height;
    pctx.clearRect(0, 0, cw, ch);
    pctx.fillStyle = "#1a1524"; pctx.fillRect(0, 0, cw, ch);
    const spacing = cw / 5;
    for (let i = 0; i < 4; i++) drawNoteShape(pctx, style, i, spacing * (i + 0.85), ch / 2, 48, LANE_COLORS[i]);
  }

  // ---------- EDITOR ----------
  $("create-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      ensureAudio();
      if (audioCtx.state === "suspended") await audioCtx.resume();
      editorBlob = file;
      editorMime = file.type || "audio/mpeg";
      editorBuffer = await audioCtx.decodeAudioData((await file.arrayBuffer()).slice(0));
      editorDuration = editorBuffer.duration;
      editorNotes = [];
      editorTime = 0;
      clearEditorMedia();
      $("edit-title").value = file.name.replace(/\.[^.]+$/, "");
      $("edit-artist").value = "";
      $("create-file-info").classList.remove("hidden");
      $("create-file-info").textContent = `${file.name} · ${fmtTime(editorDuration)} — abrindo editor…`;
      openEditor();
    } catch (err) {
      alert("Erro no áudio: " + err.message);
    }
  });

  function clearEditorMedia() {
    editorCoverBlob = editorBgImageBlob = editorBgVideoBlob = editorHitBlob = null;
    editorCoverMime = editorBgImageMime = editorBgVideoMime = editorHitMime = null;
    editorHitBuffer = null;
    if (editorCoverURL) URL.revokeObjectURL(editorCoverURL);
    if (editorBgImageURL) URL.revokeObjectURL(editorBgImageURL);
    if (editorBgVideoURL) URL.revokeObjectURL(editorBgVideoURL);
    editorCoverURL = editorBgImageURL = editorBgVideoURL = null;
    $("edit-cover-preview").style.backgroundImage = "";
    $("editor-bg-image").classList.remove("active");
    $("editor-bg-video").classList.remove("active");
    $("editor-bg-video").removeAttribute("src");
    $("edit-media-status").textContent = "sem mídia extra";
  }

  function openEditor() {
    if (!editorBuffer) return;
    state = "editing";
    editorTool = "tap";
    document.querySelectorAll(".tool-btn").forEach((b) => b.classList.toggle("active", b.dataset.tool === "tap"));
    showScreen("editor");
    $("edit-seek").max = Math.floor(editorDuration * 1000);
    $("edit-duration").textContent = fmtTime(editorDuration);
    document.querySelector(".editor-dim").style.opacity = String(settings.bgDim ?? 0.55);
    resizeEditor();
    updateEditorStats();
    cancelAnimationFrame(editorAnim);
    editorLoop();
  }

  document.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      editorTool = btn.dataset.tool;
      document.querySelectorAll(".tool-btn").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  function stopEditorAudio() {
    if (editorSource) {
      try { editorSource.stop(); } catch (_) {}
      try { editorSource.disconnect(); } catch (_) {}
      editorSource = null;
    }
    editorPlaying = false;
    $("editor-bg-video").pause();
  }

  function editorPlayFrom(offset) {
    stopEditorAudio();
    if (!editorBuffer) return;
    const src = audioCtx.createBufferSource();
    src.buffer = editorBuffer;
    src.connect(musicGain);
    const off = clamp(offset, 0, editorDuration - 0.05);
    src.start(0, off);
    editorSource = src;
    editorPlayStartCtx = audioCtx.currentTime;
    editorPlayOffset = off;
    editorPlaying = true;
    const v = $("editor-bg-video");
    if (v.classList.contains("active")) {
      try { v.currentTime = off; v.play(); } catch (_) {}
    }
    src.onended = () => { editorPlaying = false; };
  }

  function getEditorTime() {
    if (!editorPlaying) return editorTime;
    return editorPlayOffset + (audioCtx.currentTime - editorPlayStartCtx);
  }

  $("btn-editor-play").onclick = async () => {
    if (!editorBuffer) return;
    if (audioCtx.state === "suspended") await audioCtx.resume();
    if (editorPlaying) {
      editorTime = getEditorTime();
      stopEditorAudio();
    } else {
      editorPlayFrom(editorTime >= editorDuration - 0.1 ? 0 : editorTime);
    }
  };
  $("btn-editor-stop").onclick = () => {
    stopEditorAudio();
    editorTime = 0;
    $("edit-seek").value = 0;
  };
  $("edit-seek").oninput = (e) => {
    const t = +e.target.value / 1000;
    const was = editorPlaying;
    stopEditorAudio();
    editorTime = t;
    if (was) editorPlayFrom(t);
  };
  $("btn-clear-notes").onclick = () => {
    if (editorNotes.length && confirm("Limpar notas?")) {
      editorNotes = [];
      updateEditorStats();
    }
  };
  $("btn-editor-back").onclick = () => {
    stopEditorAudio();
    state = "menu";
    showScreen("create");
  };

  $("btn-auto-map").onclick = () => {
    if (!editorBuffer) return;
    if (editorNotes.length && !confirm("Substituir notas atuais por auto-map?")) return;
    const analysis = analyzeBuffer(editorBuffer);
    editorNotes = buildChartFromAnalysis(analysis, "normal").map((n) => ({
      time: n.time, lane: n.lane, type: n.type || "tap", endTime: n.endTime,
    }));
    updateEditorStats();
    alert(`Auto-map: ${editorNotes.length} notas · ~${analysis.bpm} bpm`);
  };

  // media uploads
  $("edit-cover").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    editorCoverBlob = f; editorCoverMime = f.type;
    if (editorCoverURL) URL.revokeObjectURL(editorCoverURL);
    editorCoverURL = URL.createObjectURL(f);
    $("edit-cover-preview").style.backgroundImage = `url(${editorCoverURL})`;
    $("edit-media-status").textContent = "capa ok";
  };
  $("edit-bg-image").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    editorBgImageBlob = f; editorBgImageMime = f.type;
    if (editorBgImageURL) URL.revokeObjectURL(editorBgImageURL);
    editorBgImageURL = URL.createObjectURL(f);
    const el = $("editor-bg-image");
    el.style.backgroundImage = `url(${editorBgImageURL})`;
    el.classList.add("active");
    $("edit-media-status").textContent = "fundo imagem ok";
  };
  $("edit-bg-video").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) {
      if (!confirm("Vídeo grande (>40MB). Continuar? Export .rtp pode falhar.")) return;
    }
    editorBgVideoBlob = f; editorBgVideoMime = f.type;
    if (editorBgVideoURL) URL.revokeObjectURL(editorBgVideoURL);
    editorBgVideoURL = URL.createObjectURL(f);
    const v = $("editor-bg-video");
    v.src = editorBgVideoURL;
    v.classList.add("active");
    $("edit-media-status").textContent = "fundo vídeo ok";
  };
  $("edit-hitsound").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    editorHitBlob = f; editorHitMime = f.type;
    try {
      editorHitBuffer = await audioCtx.decodeAudioData((await f.arrayBuffer()).slice(0));
      $("edit-media-status").textContent = "hitsound do chart ok";
    } catch {
      alert("Não deu pra decodificar o hitsound");
    }
  };

  function updateEditorStats() {
    $("edit-note-count").textContent = String(editorNotes.length);
    $("edit-hold-count").textContent = String(editorNotes.filter((n) => n.type === "hold").length);
  }

  function handleEditorKey(e) {
    if (e.repeat) return;
    if (e.code === "Space") {
      e.preventDefault();
      $("btn-editor-play").click();
      return;
    }
    if (e.code === "Backspace" || e.code === "Delete") {
      e.preventDefault();
      if (!editorNotes.length) return;
      const t = getEditorTime();
      let idx = -1;
      for (let i = editorNotes.length - 1; i >= 0; i--) {
        if (editorNotes[i].time <= t + 0.05) { idx = i; break; }
      }
      if (idx < 0) idx = editorNotes.length - 1;
      editorNotes.splice(idx, 1);
      updateEditorStats();
      return;
    }
    if (editorTool !== "record" && !editorPlaying) return;
    // allow recording when tool is record OR always while playing with keys
    if (editorTool !== "record") return;
    const lane = laneFromCode(e.code);
    // also accept default maps if user remapped weirdly — try defaults too
    let l = lane;
    if (l < 0) {
      const defaults = ["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight", "KeyD", "KeyF", "KeyJ", "KeyK", "KeyA", "KeyS", "KeyW", "KeyD"];
      // skip complex — use settings keys only
    }
    if (l < 0) return;
    e.preventDefault();
    const t = getEditorTime();
    const dup = editorNotes.some((n) => n.lane === l && Math.abs(n.time - t) < 0.03);
    if (dup) return;
    if (editorTool === "record") {
      editorNotes.push({ time: t, lane: l, type: "tap" });
      editorNotes.sort((a, b) => a.time - b.time || a.lane - b.lane);
      updateEditorStats();
      // preview hitsound
      if (editorHitBuffer || customHitBuffer) {
        const buf = editorHitBuffer || customHitBuffer;
        const src = audioCtx.createBufferSource();
        src.buffer = buf; src.connect(hitGain); src.start();
      }
    }
  }

  function editorLaneFromY(y, layout) {
    for (let i = 0; i < 4; i++) {
      const x = layout.left + i * (layout.laneW + layout.gap);
      // vertical bands by lane X — wait, lanes are horizontal positions
    }
    // click near hit line, choose lane by X
    return -1;
  }

  editorCanvas.addEventListener("pointerdown", (e) => {
    if (state !== "editing" || !editorBuffer) return;
    const rect = editorCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const layout = getLayout(rect.width, rect.height);
    // which lane by x
    let lane = -1;
    for (let i = 0; i < 4; i++) {
      const lx = layout.left + i * (layout.laneW + layout.gap);
      if (x >= lx && x <= lx + layout.laneW) lane = i;
    }
    if (lane < 0) return;
    const t = getEditorTime();

    if (editorTool === "erase") {
      // remove nearest in lane
      let best = -1, bestD = 0.12;
      editorNotes.forEach((n, i) => {
        if (n.lane !== lane) return;
        const d = Math.abs(n.time - t);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best >= 0) {
        editorNotes.splice(best, 1);
        updateEditorStats();
      }
      return;
    }

    if (editorTool === "hold") {
      holdDrag = { lane, startTime: t, pointerId: e.pointerId };
      editorCanvas.setPointerCapture(e.pointerId);
      return;
    }

    if (editorTool === "tap" || editorTool === "record") {
      // toggle near
      const idx = editorNotes.findIndex((n) => n.lane === lane && Math.abs(n.time - t) < 0.05);
      if (idx >= 0) editorNotes.splice(idx, 1);
      else {
        editorNotes.push({ time: t, lane, type: "tap" });
        editorNotes.sort((a, b) => a.time - b.time || a.lane - b.lane);
      }
      updateEditorStats();
    }
  });

  editorCanvas.addEventListener("pointerup", (e) => {
    if (!holdDrag || holdDrag.pointerId !== e.pointerId) return;
    const endT = getEditorTime();
    const start = Math.min(holdDrag.startTime, endT);
    let end = Math.max(holdDrag.startTime, endT);
    if (end - start < 0.12) end = start + 0.25;
    editorNotes.push({ time: start, lane: holdDrag.lane, type: "hold", endTime: end });
    editorNotes.sort((a, b) => a.time - b.time || a.lane - b.lane);
    holdDrag = null;
    updateEditorStats();
  });

  editorCanvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const was = editorPlaying;
    stopEditorAudio();
    editorTime = clamp(editorTime + (e.deltaY > 0 ? 0.35 : -0.35), 0, editorDuration);
    $("edit-seek").value = Math.floor(editorTime * 1000);
    if (was) editorPlayFrom(editorTime);
  }, { passive: false });

  function resizeEditor() {
    const d = Math.min(devicePixelRatio || 1, 2);
    const w = editorCanvas.clientWidth || innerWidth;
    const h = editorCanvas.clientHeight || innerHeight;
    editorCanvas.width = Math.floor(w * d);
    editorCanvas.height = Math.floor(h * d);
    ectx.setTransform(d, 0, 0, d, 0, 0);
  }

  function editorLoop() {
    if (state !== "editing") return;
    editorAnim = requestAnimationFrame(editorLoop);
    if (editorPlaying) {
      editorTime = clamp(getEditorTime(), 0, editorDuration);
      if (editorTime >= editorDuration - 0.02) stopEditorAudio();
    }
    $("edit-seek").value = Math.floor(editorTime * 1000);
    $("edit-time").textContent = fmtTime(editorTime);
    drawEditorPlayLike();
  }

  function drawEditorPlayLike() {
    const cw = editorCanvas.clientWidth || innerWidth;
    const ch = editorCanvas.clientHeight || innerHeight;
    const layout = getLayout(cw, ch);
    const style = settings.noteStyle || "circles";
    const scroll = settings.scrollSpeed || 1.3;
    const t = editorTime;

    ectx.clearRect(0, 0, cw, ch);
    if (!$("editor-bg-image").classList.contains("active") && !$("editor-bg-video").classList.contains("active")) {
      const g = ectx.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, "#241020"); g.addColorStop(1, "#0a0810");
      ectx.fillStyle = g; ectx.fillRect(0, 0, cw, ch);
    }

    const { left, laneW, gap, hitY, topY, laneX, totalW } = layout;
    ectx.fillStyle = "rgba(10,8,18,0.5)";
    roundRect(ectx, left - 18, topY - 12, totalW + 36, hitY - topY + 78, 18);
    ectx.fill();

    for (let i = 0; i < 4; i++) {
      const x = left + i * (layout.laneW + gap);
      ectx.fillStyle = "rgba(255,255,255,0.03)";
      roundRect(ectx, x, topY, laneW, hitY - topY + 48, 10); ectx.fill();
      drawReceptor(ectx, style, i, laneX[i], hitY, laneW, LANE_COLORS[i], false);
      ectx.fillStyle = "rgba(255,255,255,0.45)";
      ectx.font = `700 ${Math.max(11, laneW * 0.18)}px "Segoe UI",sans-serif`;
      ectx.textAlign = "center"; ectx.textBaseline = "top";
      ectx.fillText(keyLabel(getKeyMap()[i]), laneX[i], hitY + 28);
    }

    // draft hold
    if (holdDrag) {
      const end = getEditorTime();
      const y0 = noteY(holdDrag.startTime, t, layout, scroll);
      const y1 = noteY(end, t, layout, scroll);
      drawHoldBody(ectx, style, holdDrag.lane, laneX[holdDrag.lane], y0, y1, laneW, LANE_COLORS[holdDrag.lane]);
    }

    const approachSec = 1.55 / scroll;
    for (const n of editorNotes) {
      if (n.type === "hold") {
        const end = n.endTime || n.time;
        if (end - t > approachSec + 0.3 && n.time - t > approachSec + 0.3) continue;
        if (t - end > 0.4) continue;
        const yHead = noteY(n.time, t, layout, scroll);
        const yTail = noteY(end, t, layout, scroll);
        drawHoldBody(ectx, style, n.lane, laneX[n.lane], yHead, yTail, laneW, LANE_COLORS[n.lane]);
      } else {
        const dtN = n.time - t;
        if (dtN > approachSec + 0.15 || dtN < -0.3) continue;
        const y = noteY(n.time, t, layout, scroll);
        drawNoteShape(ectx, style, n.lane, laneX[n.lane], y, laneW, LANE_COLORS[n.lane]);
      }
    }

    // playhead line at receptor already is "now"
    if (editorTool === "record" && editorPlaying) {
      ectx.fillStyle = "#ff5566";
      ectx.font = "800 14px Segoe UI,sans-serif";
      ectx.textAlign = "right";
      ectx.fillText("● REC", cw - 220, 70);
    }

    const p = clamp(t / editorDuration, 0, 1);
    ectx.fillStyle = "rgba(255,255,255,0.08)"; ectx.fillRect(0, 0, cw, 3);
    ectx.fillStyle = "#ff66aa"; ectx.fillRect(0, 0, cw * p, 3);
  }

  async function buildSongFromEditor() {
    const title = $("edit-title").value.trim() || "Sem título";
    const artist = $("edit-artist").value.trim() || "Comunidade";
    const times = [...new Set(editorNotes.map((n) => n.time))].sort((a, b) => a - b);
    let bpm = 120;
    if (times.length > 4) {
      const gaps = [];
      for (let i = 1; i < times.length; i++) {
        const g = times[i] - times[i - 1];
        if (g > 0.15 && g < 1.2) gaps.push(g);
      }
      if (gaps.length) {
        gaps.sort((a, b) => a - b);
        bpm = Math.round(60 / gaps[Math.floor(gaps.length / 2)]);
        while (bpm < 80) bpm *= 2;
        while (bpm > 200) bpm = Math.round(bpm / 2);
      }
    }
    const audioBase64 = await RhythmDB.blobToBase64(editorBlob);
    const song = {
      id: RhythmDB.uid(),
      title, artist, bpm,
      duration: editorDuration,
      notes: editorNotes.map((n) => ({
        time: n.time, lane: n.lane, type: n.type || "tap", endTime: n.endTime,
      })),
      mime: editorMime,
      audioBlob: editorBlob,
      audioBase64,
      coverBlob: editorCoverBlob,
      coverBase64: editorCoverBlob ? await RhythmDB.blobToBase64(editorCoverBlob) : null,
      coverMime: editorCoverMime,
      bgImageBlob: editorBgImageBlob,
      bgImageBase64: editorBgImageBlob ? await RhythmDB.blobToBase64(editorBgImageBlob) : null,
      bgImageMime: editorBgImageMime,
      bgVideoBlob: editorBgVideoBlob,
      bgVideoBase64: null, // only on export if small
      bgVideoMime: editorBgVideoMime,
      hitSoundBlob: editorHitBlob,
      hitSoundBase64: editorHitBlob ? await RhythmDB.blobToBase64(editorHitBlob) : null,
      hitSoundMime: editorHitMime,
      createdAt: Date.now(),
      source: "create",
    };
    return song;
  }

  $("btn-save-community").onclick = async () => {
    if (!editorBlob) return alert("Sem áudio");
    if (editorNotes.length < 4) return alert("Coloque mais notas");
    try {
      stopEditorAudio();
      const song = await buildSongFromEditor();
      await RhythmDB.saveSong(song);
      alert(`Salvo: "${song.title}" (${song.notes.length} notas)`);
      state = "menu";
      await navigate("community");
    } catch (e) {
      alert(e.message);
    }
  };

  $("btn-export-pack").onclick = async () => {
    if (!editorBlob || editorNotes.length < 1) return alert("Precisa áudio + notas");
    try {
      const song = await buildSongFromEditor();
      if (editorBgVideoBlob && editorBgVideoBlob.size < 12 * 1024 * 1024) {
        song.bgVideoBase64 = await RhythmDB.blobToBase64(editorBgVideoBlob);
      }
      await exportSongFile(song);
    } catch (e) {
      alert(e.message);
    }
  };

  // ---------- init ----------
  resizeGame();
  bootstrap();
})();
