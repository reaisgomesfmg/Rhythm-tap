(() => {
  const logged = document.getElementById("auth-logged");
  const forms = document.getElementById("auth-forms");

  function refresh() {
    const u = RTAuth.current();
    if (u) {
      logged.classList.remove("hidden");
      forms.classList.add("hidden");
      document.getElementById("who").textContent = u.displayName || u.username;
      document.getElementById("since").textContent = new Date(u.createdAt).toLocaleDateString("pt-BR");
      document.getElementById("fav-count").textContent = (u.favorites || []).length;
      document.getElementById("dl-count").textContent = (u.downloaded || []).length;
      document.getElementById("display-name").value = u.displayName || u.username;
    } else {
      logged.classList.add("hidden");
      forms.classList.remove("hidden");
    }
  }

  document.getElementById("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = document.getElementById("login-err");
    err.textContent = "";
    try {
      await RTAuth.login(fd.get("user"), fd.get("pass"));
      refresh();
      location.href = "mods.html";
    } catch (ex) {
      err.textContent = ex.message;
    }
  });

  document.getElementById("form-register").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = document.getElementById("reg-err");
    err.textContent = "";
    try {
      await RTAuth.register(fd.get("user"), fd.get("pass"), fd.get("email"));
      refresh();
      location.href = "mods.html";
    } catch (ex) {
      err.textContent = ex.message;
    }
  });

  document.getElementById("btn-logout").addEventListener("click", () => {
    RTAuth.logout();
    refresh();
  });

  document.getElementById("btn-save-profile").addEventListener("click", () => {
    const name = document.getElementById("display-name").value.trim();
    RTAuth.updateUser((u) => {
      u.displayName = name || u.username;
    });
    document.getElementById("profile-msg").textContent = "perfil salvo!";
    refresh();
  });

  refresh();
})();
