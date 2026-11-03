function printProjectInfo() {
  const { name, version } = require("../package.json");
  console.log(`${name} ${version}`);
}

module.exports = { printProjectInfo };
