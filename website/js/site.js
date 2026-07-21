(() => {
  const nav = document.getElementById("nav-account");
  if (!nav || !window.RTAuth) return;
  const u = RTAuth.current();
  if (u) {
    nav.textContent = u.displayName || u.username;
    nav.classList.add("active");
  }
})();
