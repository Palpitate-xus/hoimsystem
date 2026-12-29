export const THEME_STORAGE_KEY = "hoim-theme";

/** Read persisted appearance settings without accepting unrelated fields. */
export function parseThemeSettings(raw) {
  if (typeof raw !== "string") return {};
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const settings = {};
  const allowed = {
    name: ["default", "green", "glory"],
    material: ["glass", "solid"],
    layout: ["vertical", "horizontal"],
    header: ["fixed", "noFixed"],
  };
  for (const [key, values] of Object.entries(allowed)) {
    if (Object.hasOwn(value, key) && values.includes(value[key])) settings[key] = value[key];
  }
  if (Object.hasOwn(value, "tabsBar")) {
    if (typeof value.tabsBar === "boolean") settings.tabsBar = value.tabsBar;
    else if (typeof value.tabsBar === "string" && ["true", "false"].includes(value.tabsBar.trim()))
      settings.tabsBar = value.tabsBar.trim() === "true";
  }
  return settings;
}

export function readThemeSettings() {
  try {
    return parseThemeSettings(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function applyThemeAppearance({ name, material }) {
  const classes = document.body.classList;
  const active = "hoim-theme-" + name;
  for (const current of [...classes]) {
    if (current !== active && current.startsWith("hoim-theme-")) classes.remove(current);
  }
  classes.add(active);
  classes.toggle("hoim-material-solid", material === "solid");
}
