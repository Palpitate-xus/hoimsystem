// Local navigation artwork. All glyphs share a 24px grid and rounded strokes.
import { defineComponent, h } from "vue";

function glyph(name, d) {
  return defineComponent({
    name,
    inheritAttrs: false,
    setup(_props, { attrs }) {
      return () =>
        h(
          "svg",
          {
            xmlns: "http://www.w3.org/2000/svg",
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": 1.75,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            ...attrs,
            "data-icon-name": name,
          },
          [h("path", { d })]
        );
    },
  });
}

export const HoimHome = /*#__PURE__*/ glyph("HoimHome", "M3 10l9-7 9 7 M5 9v12h5v-7h4v7h5V9");
export const HoimGuide = /*#__PURE__*/ glyph(
  "HoimGuide",
  "M5 3v4M3 5h4 M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M18 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M8 12h8a3.5 3.5 0 0 1 0 7H8 M15 3h6v7h-6Z M17 6.5h2"
);
export const HoimHealth = /*#__PURE__*/ glyph(
  "HoimHealth",
  "M12 21l-8-8C-2 6 7-1 12 6c5-7 14 0 8 7l-8 8Z M4 12h4l2-4 4 8 2-4h4"
);
export const HoimStethoscope = /*#__PURE__*/ glyph(
  "HoimStethoscope",
  "M6 3v2M12 3v2 M4 5v4a5 5 0 0 0 10 0V5 M9 14v2a5 5 0 0 0 10 0v-1 M19 11a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"
);
export const HoimReception = /*#__PURE__*/ glyph(
  "HoimReception",
  "M3 3h18v18H3Z M3 15h18 M7 15v-2a3 3 0 0 1 6 0v2 M10 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M16 7h2M16 10h2 M7 18h10"
);
export const HoimEmergency = /*#__PURE__*/ glyph("HoimEmergency", "M2 12h5l2-8 4 16 3-8h6");
export const HoimHospital = /*#__PURE__*/ glyph(
  "HoimHospital",
  "M3 6v15M3 17h18v4M3 11h16a2 2 0 0 1 2 2v4 M5 7h4v4H5Z M14 3v5M11.5 5.5h5"
);
export const HoimNursing = /*#__PURE__*/ glyph(
  "HoimNursing",
  "M10 3h4v3h3v4h-3v3h-4v-3H7V6h3Z M3 15l3-2 5 3h4a2 2 0 0 1 0 4H9 M3 15v5l6 2h7l5-5a2 2 0 0 0-3-2l-2 2"
);
export const HoimLab = /*#__PURE__*/ glyph(
  "HoimLab",
  "M14 4l-4-2-5 9 4 2 5-9Z M6 9l4 2 M14 9a6 6 0 0 1-2 12 M5 21h14 M8 16h8 M13 3l3 1.5"
);
export const HoimPharmacy = /*#__PURE__*/ glyph(
  "HoimPharmacy",
  "M9 4a5.7 5.7 0 0 1 8 8l-5 5a5.7 5.7 0 0 1-8-8l5-5Z M6.5 6.5l8 8"
);
export const HoimWallet = /*#__PURE__*/ glyph(
  "HoimWallet",
  "M20 8V4H5a2 2 0 0 0 0 4h15v12H5a2 2 0 0 1-2-2V6 M20 12h-6v5h6 M16.5 14.5h.01"
);
export const HoimRecords = /*#__PURE__*/ glyph(
  "HoimRecords",
  "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11H3V6Z M10 10h4v3h3v4h-3v3h-4v-3H7v-4h3Z"
);
export const HoimShield = /*#__PURE__*/ glyph(
  "HoimShield",
  "M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5l8-3Z M8 12l3 3 5-6"
);
export const HoimChart = /*#__PURE__*/ glyph(
  "HoimChart",
  "M3 3v18h18 M7 17v-4M12 17v-7M17 17v-5 M6 8l5-3 5 2 5-4"
);
export const HoimResources = /*#__PURE__*/ glyph(
  "HoimResources",
  "M7 21V3h10v18 M3 21V9h4M17 9h4v12M2 21h20 M10 6h4M12 4v4 M10 11h1M13 11h1M10 14h1M13 14h1 M10 21v-4h4v4"
);
export const HoimSettings = /*#__PURE__*/ glyph(
  "HoimSettings",
  "M4 6h16M4 18h16M4 12h16 M8 3v6M16 9v6M10 15v6"
);
export const HoimAssistant = /*#__PURE__*/ glyph(
  "HoimAssistant",
  "M7 5h10a3 3 0 0 1 3 3v9H4V8a3 3 0 0 1 3-3Z M12 2v3M8 10h.01M16 10h.01M8 14h8 M1 9v5M23 9v5M8 17v4M16 17v4"
);
export const HoimMessage = /*#__PURE__*/ glyph(
  "HoimMessage",
  "M5 3h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9l-6 3V5a2 2 0 0 1 2-2Z M7 8h10M7 12h7"
);
export const HoimCalendar = /*#__PURE__*/ glyph(
  "HoimCalendar",
  "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M7 2v4M17 2v4M3 9h18 M8 15l3 3 5-6"
);
export const HoimRegistration = /*#__PURE__*/ glyph(
  "HoimRegistration",
  "M3 4h18v5a3 3 0 0 0 0 6v5H3v-5a3 3 0 0 0 0-6V4Z M9 4v2M9 18v2 M14 9v6M11 12h6"
);
export const HoimPrescription = /*#__PURE__*/ glyph(
  "HoimPrescription",
  "M5 2h10l4 4v16H5V2Z M15 2v5h4 M8 10v7M8 10h3a2 2 0 0 1 0 4H8 M10 14l6 6M12 20l4-5"
);
export const HoimDocument = /*#__PURE__*/ glyph(
  "HoimDocument",
  "M5 2h10l4 4v16H5V2Z M15 2v5h4 M8 11h8M8 15h8M8 19h5"
);
export const HoimQueue = /*#__PURE__*/ glyph(
  "HoimQueue",
  "M8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M2 20v-3a6 6 0 0 1 6-6h2 M17 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z M17 13v3l2 1"
);
export const HoimUser = /*#__PURE__*/ glyph(
  "HoimUser",
  "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M4 21v-3a8 8 0 0 1 16 0v3"
);
export const HoimUsers = /*#__PURE__*/ glyph(
  "HoimUsers",
  "M9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M2 21v-3a7 7 0 0 1 14 0v3 M16 3a3 3 0 0 1 0 6 M18 12a6 6 0 0 1 4 6v3"
);
export const HoimCard = /*#__PURE__*/ glyph(
  "HoimCard",
  "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M5 16a3 3 0 0 1 6 0 M15 9h4M15 13h4M15 16h2"
);
export const HoimInvoice = /*#__PURE__*/ glyph(
  "HoimInvoice",
  "M5 2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2V2Z M8 8h8M8 12h8M8 16h4"
);
export const HoimTransfer = /*#__PURE__*/ glyph(
  "HoimTransfer",
  "M3 7h17M16 3l4 4-4 4 M21 17H4M8 13l-4 4 4 4"
);
export const HoimSurgery = /*#__PURE__*/ glyph(
  "HoimSurgery",
  "M6 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M6 14a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M9 8l12 13M9 16L21 3"
);
export const HoimInfusion = /*#__PURE__*/ glyph(
  "HoimInfusion",
  "M10 2h4M12 2v3 M7 5h10v9l-3 4h-4l-3-4V5Z M12 8v5M9.5 10.5h5 M12 18v3h7V7"
);
export const HoimSyringe = /*#__PURE__*/ glyph(
  "HoimSyringe",
  "M15 3l6 6 M18 6l-3 3 M11 7l6 6 M12 8l-8 8 4 4 8-8 M5 19l-3 3 M8 12l2 2M11 9l2 2"
);
export const HoimThermometer = /*#__PURE__*/ glyph(
  "HoimThermometer",
  "M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z M12 8v10 M18 5h3M18 9h2"
);
export const HoimBlood = /*#__PURE__*/ glyph(
  "HoimBlood",
  "M12 2S4 11 4 15a8 8 0 0 0 16 0c0-4-8-13-8-13Z M8 15a4 4 0 0 0 4 4"
);
export const HoimImaging = /*#__PURE__*/ glyph(
  "HoimImaging",
  "M5 2h14v20H5V2Z M12 6v12M8 7l4 2 4-2M8 11l4 2 4-2M8 15l4 2 4-2"
);
export const HoimClipboard = /*#__PURE__*/ glyph(
  "HoimClipboard",
  "M8 4H5v18h14V4h-3 M8 2h8v5H8V2Z M8 11h8M8 15h8M8 19h5"
);
export const HoimCheckIn = /*#__PURE__*/ glyph(
  "HoimCheckIn",
  "M21 11v1a9 9 0 1 1-5-8 M8 11l4 4 9-11"
);
export const HoimPackage = /*#__PURE__*/ glyph(
  "HoimPackage",
  "M3 6l9-4 9 4v12l-9 4-9-4V6Z M3 6l9 4 9-4M12 10v12 M7 4l10 4v5"
);
export const HoimDatabase = /*#__PURE__*/ glyph(
  "HoimDatabase",
  "M3 6a9 4 0 1 0 18 0 9 4 0 0 0-18 0Z M3 6v12a9 4 0 0 0 18 0V6 M3 12a9 4 0 0 0 18 0"
);
export const HoimMonitor = /*#__PURE__*/ glyph(
  "HoimMonitor",
  "M3 3h18v14H3V3Z M8 21h8M12 17v4 M5 10h3l2-4 4 8 2-4h3"
);
export const HoimNetwork = /*#__PURE__*/ glyph(
  "HoimNetwork",
  "M9 2h6v6H9V2Z M2 16h6v6H2v-6Z M16 16h6v6h-6v-6Z M12 8v4M5 16v-4h14v4"
);
export const HoimKey = /*#__PURE__*/ glyph(
  "HoimKey",
  "M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3Z M12 12l9 9M16 16l3-3M19 19l3-3 M7 7h.01"
);
export const HoimEquipment = /*#__PURE__*/ glyph(
  "HoimEquipment",
  "M5 2h14v14H5V2Z M8 21h8M12 16v5 M7 9h3l2-4 2 7 2-3h1 M3 21h18"
);
export const HoimPhone = /*#__PURE__*/ glyph(
  "HoimPhone",
  "M4 2l5 4-2 4a14 14 0 0 0 7 7l4-2 4 5-3 2C10 22 2 14 2 5l2-3Z"
);
export const HoimAlert = /*#__PURE__*/ glyph("HoimAlert", "M12 2l10 19H2L12 2Z M12 9v5M12 17h.01");
export const HoimStar = /*#__PURE__*/ glyph(
  "HoimStar",
  "M12 2l3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1 3-6Z"
);
