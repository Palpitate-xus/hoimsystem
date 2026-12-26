import { mount } from "../platform";

// Runtime chunks and clinical contracts are shared across the site roots.
__webpack_public_path__ = "/";

async function openSite() {
  const registry = document.getElementById("hoim-schema-data");
  if (registry?.dataset.path) {
    const response = await fetch(registry.dataset.path, { mode: "same-origin", redirect: "error" });
    if (!response.ok) throw new Error("Station contracts unavailable");
    registry.textContent = await response.text();
  }
  mount(require("./StationApp.vue").default);
}

openSite().catch(() => {
  const retry = document.createElement("button");
  retry.textContent = "工作站加载失败，重新加载";
  retry.onclick = () => location.reload();
  document.getElementById("hoim").replaceChildren(retry);
});
