/* eslint-env node */
// node scripts/displayExecution/run.js [--smoke]
const path = require('node:path');
const { main } = require('../workerExecution/run');

main(path.join(__dirname, process.argv.includes('--timing') ? 'timing.js' : 'browser.js'), {
  timeoutMs: 900000, fragment: process.argv.includes('--smoke') ? 'smoke' : '',
  args: ['--window-size=1440,1000', '--force-device-scale-factor=1',
    ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])]
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
