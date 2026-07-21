/* Contas locais (localStorage) — community hub */
window.RTAuth = (() => {
  const USERS_KEY = "rt_users_v1";
  const SESSION_KEY = "rt_session_v1";

  async function hash(str) {
    const data = new TextEncoder().encode("rt$" + str);
    if (crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", data);
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    // fallback fraco
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return "x" + Math.abs(h);
  }

  function allUsers() {
    try {
      return JSON.parse(localStorage.getItem(USERS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveUsers(u) {
    localStorage.setItem(USERS_KEY, JSON.stringify(u));
  }

  function session() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    } catch {
      return null;
    }
  }

  function setSession(s) {
    if (!s) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  }

  async function register(username, password, email) {
    username = String(username || "").trim().toLowerCase();
    if (username.length < 3) throw new Error("usuário muito curto");
    if (!/^[a-z0-9_]+$/.test(username)) throw new Error("use só letras, números e _");
    if (String(password).length < 4) throw new Error("senha muito curta");
    const users = allUsers();
    if (users[username]) throw new Error("usuário já existe");
    users[username] = {
      username,
      email: email || "",
      pass: await hash(password),
      createdAt: Date.now(),
      displayName: username,
      favorites: [],
      downloaded: [],
    };
    saveUsers(users);
    setSession({ username, at: Date.now() });
    return users[username];
  }

  async function login(username, password) {
    username = String(username || "").trim().toLowerCase();
    const users = allUsers();
    const u = users[username];
    if (!u) throw new Error("usuário não encontrado");
    if (u.pass !== (await hash(password))) throw new Error("senha incorreta");
    setSession({ username, at: Date.now() });
    return u;
  }

  function logout() {
    setSession(null);
  }

  function current() {
    const s = session();
    if (!s) return null;
    return allUsers()[s.username] || null;
  }

  function updateUser(mutator) {
    const s = session();
    if (!s) return null;
    const users = allUsers();
    const u = users[s.username];
    if (!u) return null;
    mutator(u);
    users[s.username] = u;
    saveUsers(users);
    return u;
  }

  function toggleFavorite(modId) {
    return updateUser((u) => {
      u.favorites = u.favorites || [];
      const i = u.favorites.indexOf(modId);
      if (i >= 0) u.favorites.splice(i, 1);
      else u.favorites.push(modId);
    });
  }

  function markDownloaded(modId) {
    return updateUser((u) => {
      u.downloaded = u.downloaded || [];
      if (!u.downloaded.includes(modId)) u.downloaded.push(modId);
    });
  }

  return { register, login, logout, current, updateUser, toggleFavorite, markDownloaded, session };
})();
