// Run files concurrently, but keep each fixture server with its own serial test file.
const base = require("./playwright.config.js");
const suite = process.env.E2E_SUITE || "all";
const liveFiles = [
  "**/antibiotic.spec.js",
  "**/blood.spec.js",
  "**/data-import-export.spec.js",
  "**/department-stats.spec.js",
  "**/diagnosis-icd.spec.js",
  "**/doctor-lab-order.spec.js",
  "**/drug-damage.spec.js",
  "**/equipment.spec.js",
  "**/imaging.spec.js",
  "**/infection.spec.js",
  "**/infusion.spec.js",
  "**/insurance.spec.js",
  "**/login.spec.js",
  "**/medical-record.spec.js",
  "**/navigation-route.spec.js",
  "**/patient-card.spec.js",
  "**/perioperative.spec.js",
  "**/prescription-template.spec.js",
  "**/queue-progress.spec.js",
  "**/rbac-matrix.spec.js",
  "**/referral-approval.spec.js",
  "**/sample-tracking.spec.js",
  "**/schedule-view.spec.js",
  "**/scheduler.spec.js",
  "**/xss-sanitization.spec.js",
];

if (!["live", "isolated", "all"].includes(suite)) {
  throw new Error("E2E_SUITE must be live, isolated or all");
}

module.exports = {
  ...base,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 120000,
  workers: 2,
  reporter: "line",
  ...(suite === "live" ? { testMatch: liveFiles } : {}),
  ...(suite === "isolated" ? { testIgnore: liveFiles } : {}),
};
