const themes = require.context("@/styles/themes", true, /\.scss$/);
themes.keys().forEach((file) => themes(file));

const layoutComponents = require.context("./components", true, /\.vue$/);

export function registerLayoutComponents(app) {
  for (const file of layoutComponents.keys()) {
    const module = layoutComponents(file);
    const component = module.default || module;
    if (component.name) app.component(component.name, component);
  }
}
