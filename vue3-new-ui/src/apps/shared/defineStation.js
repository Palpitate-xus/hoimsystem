import { defineComponent, h } from "vue";
import StationDesk from "./StationDesk.vue";

// Each lazy route owns its API adapters. Only the current station fetches data.
export function defineStation(station) {
  return defineComponent({
    name: "ClinicalStation",
    setup: () => () => h(StationDesk, { station }),
  });
}
