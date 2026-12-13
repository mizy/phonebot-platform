(() => {
  "use strict";
  const nav = document.querySelector(".workflow-nav");
  const links = [...nav.querySelectorAll("[data-view]")];
  const panels = new Map(links.map(a => [a.dataset.view, document.getElementById(a.dataset.view)]));
  let current;

  function route() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); }
    catch { id = ""; }
    const target = document.getElementById(id);
    const panel = target?.closest(".workflow-panel") ?? panels.get("overview");
    if (current && current !== panel && current.id === "camera-loop") {
      current.querySelectorAll("video").forEach(video => video.pause());
    }
    if (current && current !== panel && current.id === "replay") {
      current.dispatchEvent(new Event("workflow:leave"));
    }
    panels.forEach(el => { el.hidden = el !== panel; });
    for (const a of links) {
      if (a.dataset.view === panel.id) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
    current = panel;
    return { target, panel };
  }

  function navigate(focus) {
    const { target, panel } = route();
    requestAnimationFrame(() => {
      if (current !== panel) return;
      if (target && target !== panel) target.scrollIntoView({block: "start"});
      else window.scrollTo(0, 0);
      if (focus) {
        const heading = panel.querySelector("h1,h2");
        heading?.setAttribute("tabindex", "-1");
        heading?.focus({preventScroll: true});
      }
    });
  }

  document.addEventListener("click", event => {
    const a = event.target.closest("a[href^='#']");
    if (!a || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!panels.has(a.hash.slice(1)) && !document.getElementById(a.hash.slice(1))?.closest(".workflow-panel")) return;
    event.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, "", a.hash);
    navigate(!nav.contains(a));
  });
  window.addEventListener("popstate", () => navigate(false));
  window.addEventListener("hashchange", () => navigate(false));
  navigate(false);
})();
