import defaultSettings from "@/config";
import { THEME_STORAGE_KEY, parseThemeSettings, readThemeSettings } from "@/utils/themeSettings";

const { tabsBar, logo, layout, header, themeBar } = defaultSettings;

function preferences(saved) {
  return {
    name: saved.name ?? "default",
    material: saved.material ?? "glass",
    preferredLayout: saved.layout ?? layout,
    header: saved.header ?? header,
    tabsBar: saved.tabsBar ?? tabsBar,
  };
}

const state = () => {
  const theme = preferences(readThemeSettings());
  return {
    ...theme,
    preview: null,
    logo,
    collapse: false,
    layout: theme.preferredLayout,
    device: "desktop",
    themeBar,
  };
};
const getters = {
  collapse: (state) => state.collapse,
  device: (state) => state.device,
  savedTheme: (state) => ({
    name: state.name,
    material: state.material,
    layout: state.preferredLayout,
    header: state.header,
    tabsBar: state.tabsBar,
  }),
  currentTheme: (state, getters) => state.preview ?? getters.savedTheme,
  header: (state) => state.preview?.header ?? state.header,
  preferredLayout: (state) => state.preferredLayout,
  layout: (state) => state.layout,
  logo: (state) => state.logo,
  tabsBar: (state) => state.preview?.tabsBar ?? state.tabsBar,
  themeBar: (state) => state.themeBar,
};
const mutations = {
  previewTheme(state, theme) {
    // A layout switch remounts the drawer, so wait for Save to change it.
    state.preview = theme ? { ...theme } : null;
  },
  replaceTheme(state, theme) {
    Object.assign(state, preferences(theme));
    state.preview = null;
    state.layout = state.device === "mobile" ? "vertical" : state.preferredLayout;
  },
  changeLayout: (state, layout) => {
    if (layout) state.layout = layout;
  },
  changeHeader: (state, header) => {
    if (header) state.header = header;
  },
  changeTabsBar: (state, tabsBar) => {
    if (typeof tabsBar === "boolean") state.tabsBar = tabsBar;
    else if (tabsBar === "true" || tabsBar === "false") state.tabsBar = tabsBar === "true";
  },
  changeCollapse: (state) => {
    state.collapse = !state.collapse;
  },
  foldSideBar: (state) => {
    state.collapse = true;
  },
  openSideBar: (state) => {
    state.collapse = false;
  },
  toggleDevice: (state, device) => {
    state.device = device;
  },
};
const actions = {
  saveTheme({ commit }, theme) {
    const saved = parseThemeSettings(JSON.stringify(theme));
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Keep the choice for this session if browser storage is unavailable.
    }
    commit("replaceTheme", saved);
  },
  changeLayout({ commit }, layout) {
    commit("changeLayout", layout);
  },
  changeHeader({ commit }, header) {
    commit("changeHeader", header);
  },
  changeTabsBar({ commit }, tabsBar) {
    commit("changeTabsBar", tabsBar);
  },
  changeCollapse({ commit }) {
    commit("changeCollapse");
  },
  foldSideBar({ commit }) {
    commit("foldSideBar");
  },
  openSideBar({ commit }) {
    commit("openSideBar");
  },
  toggleDevice({ commit }, device) {
    commit("toggleDevice", device);
  },
};
export default { state, getters, mutations, actions };
