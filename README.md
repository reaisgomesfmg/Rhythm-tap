# rhythm tap

**Jogo de ritmo desktop nativo** (Python + pygame) — não é app Electron nem site embrulhado.

- 4 lanes estilo FNF / osu  
- Holds, keybinds, scroll speed, estilos de nota  
- **10 misses → a música desacelera e você falha**  
- Mods `.rtp` / charts na pasta `mods`  
- Site community: conta, download, mods e skins  

**Repo:** https://github.com/reaisgomesfmg/Rhythm-tap  

**Site (GitHub Pages):** veja [como ativar](#como-ativar-o-site-github-pages)  
→ `https://reaisgomesfmg.github.io/Rhythm-tap/`

**Releases (.exe):** rode o workflow **Build & Release** ou crie uma tag `v1.0.0`

---

## Jogar (Windows)

1. Instale [Python 3.10+](https://www.python.org/downloads/) (marque *Add to PATH*)
2. Abra a pasta `game`
3. Dê dois cliques em **`run.bat`**

Ou:

```bash
cd game
py -m pip install -r requirements.txt
py main.py
```

Coloque `thunderstruck.mp3` em `game/assets/` se quiser a faixa oficial.

### Controles

| Ação | Tecla |
|------|--------|
| Menu / song select | ↑↓ Enter Esc |
| Jogar | Setas (rebind em options: teclas 1–4) |
| Pausar | Esc |
| Fail screen | Enter = retry |

---

## Site community

Pasta `website/`:

- **Home** — landing  
- **Download** — ZIP / git / PyInstaller  
- **Mods** — charts, skins, textures  
- **Conta** — criar conta, favoritos, downloads (localStorage)

```bash
cd website
py -m http.server 5500
```

---

## Mods

Charts → `game/mods/` ou `game/charts/`  
Skins → `game/skins/`  

Catálogo: `mods/catalog.json`

---

## Build .exe (opcional)

```bash
cd game
py -m pip install pyinstaller
pyinstaller --noconfirm --onefile --windowed --name RhythmTap main.py
```

Copie `assets/` para junto do `.exe`.

---

## Estrutura

```
game/           # cliente desktop (oficial)
website/        # site hub
mods/           # catálogo community
legacy-web/     # protótipo browser antigo
```

## Licença

Open source / community. Áudio de terceiros é responsabilidade de quem adicionar os arquivos.

---

## Como ativar o site (GitHub Pages)

1. Abra o repo: https://github.com/reaisgomesfmg/Rhythm-tap
2. Clique em **Settings** (Configurações)
3. No menu esquerdo: **Pages**
4. Em **Build and deployment**:
   - **Source:** Deploy from a branch
   - **Branch:** `main`
   - **Folder:** `/website`  ← importante (não é `/root`)
5. Clique em **Save**
6. Espere 1–2 minutos e abra:
   **https://reaisgomesfmg.github.io/Rhythm-tap/**

Se der 404: confira se a pasta é mesmo `/website` e se existe `website/index.html` no branch `main`.

### Criar release com .exe (automático)

**Opção A — pela interface**
1. Repo → **Actions**
2. Workflow **Build & Release**
3. **Run workflow** → versão `v1.0.0` → Run
4. Depois vá em **Releases** e baixe `RhythmTap-Windows.zip`

**Opção B — por tag (git)**
```bash
git tag v1.0.0
git push origin v1.0.0
```
