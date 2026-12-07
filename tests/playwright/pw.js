const path = require("path");

function loadPlaywrightTest() {
  for (const candidate of ["@playwright/test", "playwright/test"]) {
    try {
      return require(candidate);
    } catch (_) {
      // fall through to global playwright installation
    }
  }
  const globalPath = path.resolve(
    path.dirname(process.execPath),
    "../lib/node_modules/playwright/test"
  );
  return require(globalPath);
}

module.exports = loadPlaywrightTest();
