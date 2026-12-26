// Some clinical modules validate the registry as soon as they are imported.
// Keep their initialization behind the station document's data load.
export function mount(root) {
  require("./bootstrap").mount(root);
}
