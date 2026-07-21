/* Persistência de opções do jogador */
window.RhythmSettings = (() => {
  const KEY = "rhythm-tap-settings-v2";

  const DEFAULTS = {
    keys: ["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight"],
    noteStyle: "circles",
    scrollSpeed: 1.3,
    musicVol: 0.88,
    sfxVol: 0.28,
    hitVol: 0.55,
    offsetMs: 0,
    bgDim: 0.55,
    showFps: false,
    laneFlash: true,
    particles: true,
    hitSoundBase64: null,
    hitSoundMime: null,
    hitIconBase64: null,
    difficulty: "normal",
  };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { ...DEFAULTS, keys: [...DEFAULTS.keys] };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULTS,
        ...parsed,
        keys: Array.isArray(parsed.keys) && parsed.keys.length === 4
          ? parsed.keys
          : [...DEFAULTS.keys],
      };
    } catch {
      return { ...DEFAULTS, keys: [...DEFAULTS.keys] };
    }
  }

  function save(s) {
    const out = { ...DEFAULTS, ...s, keys: [...(s.keys || DEFAULTS.keys)] };
    localStorage.setItem(KEY, JSON.stringify(out));
    return out;
  }

  function reset() {
    localStorage.removeItem(KEY);
    return { ...DEFAULTS, keys: [...DEFAULTS.keys] };
  }

  function codeLabel(code) {
    if (!code) return "?";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    const map = {
      ArrowLeft: "←",
      ArrowRight: "→",
      ArrowUp: "↑",
      ArrowDown: "↓",
      Space: "Space",
      ShiftLeft: "LShift",
      ShiftRight: "RShift",
      ControlLeft: "LCtrl",
      ControlRight: "RCtrl",
      AltLeft: "LAlt",
      AltRight: "RAlt",
      Semicolon: ";",
      Quote: "'",
      Comma: ",",
      Period: ".",
      Slash: "/",
      BracketLeft: "[",
      BracketRight: "]",
      Backslash: "\\",
      Minus: "-",
      Equal: "=",
    };
    return map[code] || code;
  }

  async function fileToBase64(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToObjectURL(b64, mime) {
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime || "application/octet-stream" }));
  }

  return { DEFAULTS, load, save, reset, codeLabel, fileToBase64, base64ToObjectURL };
})();
