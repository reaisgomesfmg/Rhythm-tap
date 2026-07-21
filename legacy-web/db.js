/* IndexedDB — comunidade local + packs v2 (capa, bg, holds, hitsound) */
window.RhythmDB = (() => {
  const DB_NAME = "rhythm-tap-db";
  const DB_VER = 2;
  const STORE = "songs";

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: "id" });
          os.createIndex("createdAt", "createdAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function listSongs() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getSong(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveSong(song) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(song);
      tx.oncomplete = () => resolve(song);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteSong(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function uid() {
    return "c_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  async function blobToBase64(blob) {
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBlob(b64, mime) {
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime || "application/octet-stream" });
  }

  async function ensureBase64(song) {
    const out = { ...song };
    if (!out.audioBase64 && out.audioBlob) out.audioBase64 = await blobToBase64(out.audioBlob);
    if (!out.coverBase64 && out.coverBlob) out.coverBase64 = await blobToBase64(out.coverBlob);
    if (!out.bgImageBase64 && out.bgImageBlob) out.bgImageBase64 = await blobToBase64(out.bgImageBlob);
    if (!out.bgVideoBase64 && out.bgVideoBlob) {
      // vídeos grandes: só exporta se < 12MB
      if (out.bgVideoBlob.size < 12 * 1024 * 1024) {
        out.bgVideoBase64 = await blobToBase64(out.bgVideoBlob);
      }
    }
    if (!out.hitSoundBase64 && out.hitSoundBlob) {
      out.hitSoundBase64 = await blobToBase64(out.hitSoundBlob);
    }
    return out;
  }

  async function exportPack(song) {
    const s = await ensureBase64(song);
    return {
      format: "rhythm-tap-pack",
      version: 2,
      id: s.id,
      title: s.title,
      artist: s.artist,
      bpm: s.bpm || 120,
      duration: s.duration,
      notes: (s.notes || []).map((n) => ({
        time: n.time,
        lane: n.lane,
        type: n.type || "tap",
        endTime: n.endTime,
      })),
      mime: s.mime || "audio/mpeg",
      audioBase64: s.audioBase64,
      coverBase64: s.coverBase64 || null,
      coverMime: s.coverMime || "image/png",
      bgImageBase64: s.bgImageBase64 || null,
      bgImageMime: s.bgImageMime || "image/jpeg",
      bgVideoBase64: s.bgVideoBase64 || null,
      bgVideoMime: s.bgVideoMime || "video/mp4",
      hitSoundBase64: s.hitSoundBase64 || null,
      hitSoundMime: s.hitSoundMime || "audio/wav",
      createdAt: s.createdAt,
    };
  }

  async function importPack(obj) {
    if (!obj || (obj.format !== "rhythm-tap-pack" && !obj.notes)) {
      throw new Error("Arquivo .rtp inválido");
    }
    if (!obj.audioBase64 || !Array.isArray(obj.notes)) {
      throw new Error("Pack incompleto (falta áudio ou notas)");
    }
    const song = {
      id: uid(),
      title: obj.title || "Sem título",
      artist: obj.artist || "Comunidade",
      bpm: obj.bpm || 120,
      duration: obj.duration || 0,
      notes: obj.notes.map((n) => ({
        time: n.time,
        lane: n.lane,
        type: n.type === "hold" ? "hold" : "tap",
        endTime: n.endTime,
      })),
      mime: obj.mime || "audio/mpeg",
      audioBlob: base64ToBlob(obj.audioBase64, obj.mime || "audio/mpeg"),
      audioBase64: obj.audioBase64,
      coverBlob: obj.coverBase64 ? base64ToBlob(obj.coverBase64, obj.coverMime) : null,
      coverBase64: obj.coverBase64 || null,
      coverMime: obj.coverMime || null,
      bgImageBlob: obj.bgImageBase64 ? base64ToBlob(obj.bgImageBase64, obj.bgImageMime) : null,
      bgImageBase64: obj.bgImageBase64 || null,
      bgImageMime: obj.bgImageMime || null,
      bgVideoBlob: obj.bgVideoBase64 ? base64ToBlob(obj.bgVideoBase64, obj.bgVideoMime) : null,
      bgVideoBase64: obj.bgVideoBase64 || null,
      bgVideoMime: obj.bgVideoMime || null,
      hitSoundBlob: obj.hitSoundBase64 ? base64ToBlob(obj.hitSoundBase64, obj.hitSoundMime) : null,
      hitSoundBase64: obj.hitSoundBase64 || null,
      hitSoundMime: obj.hitSoundMime || null,
      createdAt: Date.now(),
      source: "import",
    };
    await saveSong(song);
    return song;
  }

  function coverURL(song) {
    if (!song) return null;
    if (song.coverBlob) return URL.createObjectURL(song.coverBlob);
    if (song.coverBase64) {
      return URL.createObjectURL(base64ToBlob(song.coverBase64, song.coverMime || "image/png"));
    }
    return null;
  }

  return {
    listSongs,
    getSong,
    saveSong,
    deleteSong,
    uid,
    exportPack,
    importPack,
    blobToBase64,
    base64ToBlob,
    coverURL,
    ensureBase64,
  };
})();
