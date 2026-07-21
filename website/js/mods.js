(() => {
  const grid = document.getElementById("mod-grid");
  const status = document.getElementById("mod-status");
  let catalog = null;
  let tab = "charts";

  // paths relative to website/ when served from website folder
  // and from repo root website/
  const CATALOG_URLS = [
    "https://raw.githubusercontent.com/reaisgomesfmg/Rhythm-tap/main/mods/catalog.json",
    "../mods/catalog.json",
    "../../mods/catalog.json",
  ];

  async function loadCatalog() {
    for (const url of CATALOG_URLS) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        return await res.json();
      } catch (_) {}
    }
    // fallback inline
    return {
      charts: [
        {
          id: "tutorial-pack",
          title: "Tutorial Beat",
          artist: "rhythm tap",
          bpm: 100,
          difficulty: "Easy",
          tags: ["tutorial"],
          file: "charts/tutorial_info.json",
          description: "Chart tutorial oficial.",
        },
      ],
      skins: [
        {
          id: "osu-pink",
          title: "osu Pink",
          author: "rhythm tap",
          file: "skins/osu-pink.json",
          description: "Paleta rosa/roxa.",
        },
      ],
      textures: [
        {
          id: "hit-sparkle",
          title: "Hit Sparkle",
          author: "community",
          file: "skins/hit-sparkle.json",
          description: "Pack de textura de acerto.",
        },
      ],
    };
  }

  function fileUrl(rel) {
    return `https://raw.githubusercontent.com/reaisgomesfmg/Rhythm-tap/main/mods/${rel}`;
  }

  function render() {
    if (!catalog) return;
    const list = catalog[tab] || [];
    const user = RTAuth.current();
    status.textContent = `${list.length} item(s) · ${tab}`;
    grid.innerHTML = "";
    for (const m of list) {
      const fav = user && (user.favorites || []).includes(m.id);
      const dl = user && (user.downloaded || []).includes(m.id);
      const card = document.createElement("article");
      card.className = "card mod-card";
      card.innerHTML = `
        <div>${(m.tags || [tab]).map((t) => `<span class="chip">${t}</span>`).join("")}</div>
        <h3>${escapeHtml(m.title)}</h3>
        <p class="meta">${escapeHtml(m.artist || m.author || "—")}
          ${m.bpm ? " · " + m.bpm + " bpm" : ""}
          ${m.difficulty ? " · " + m.difficulty : ""}
          ${dl ? " · baixado" : ""}
        </p>
        <p class="desc">${escapeHtml(m.description || "")}</p>
        <div class="mod-actions">
          <a class="btn sm primary" href="${fileUrl(m.file)}" download target="_blank" rel="noopener" data-id="${m.id}">baixar</a>
          <button class="btn sm ghost" data-fav="${m.id}">${fav ? "★ fav" : "☆ fav"}</button>
        </div>`;
      card.querySelector("[data-fav]").addEventListener("click", () => {
        if (!RTAuth.current()) {
          alert("Crie uma conta pra favoritar.");
          location.href = "account.html";
          return;
        }
        RTAuth.toggleFavorite(m.id);
        render();
      });
      card.querySelector("a[data-id]").addEventListener("click", () => {
        if (RTAuth.current()) RTAuth.markDownloaded(m.id);
      });
      grid.appendChild(card);
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  document.getElementById("mod-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab");
    if (!btn) return;
    tab = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === btn));
    render();
  });

  loadCatalog().then((c) => {
    catalog = c;
    render();
  });
})();
