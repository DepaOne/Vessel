/* eslint-env node */
// Run from the project root with Node 22. CHROME_BIN may point to a local
// Chrome executable. Only the benchmark entry and its webpack chunks are served.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

async function bundle(directory, entry) {
  Object.assign(process.env, {
    NODE_ENV: 'production', BABEL_ENV: 'production', PUBLIC_URL: '/',
    DISABLE_ESLINT_PLUGIN: 'true', GENERATE_SOURCEMAP: 'false'
  });
  const config = require('react-scripts/config/webpack.config')('production');
  config.entry = entry;
  config.cache = false;
  config.output.path = directory;
  const webpack = require('webpack');
  const compiler = webpack(config);
  const stats = await new Promise((resolve, reject) => compiler.run((error, result) => {
    compiler.close(() => error ? reject(error) : resolve(result));
  }));
  if (stats.hasErrors()) throw new Error(stats.toString({ all: false, errors: true }));
  const files = new Map();
  for (const { name } of stats.compilation.getAssets()) {
    if (name === 'index.html' || /\.(js|css|wasm|otf)$/.test(name)) {
      files.set(encodeURI('/' + name), await fs.readFile(path.join(directory, name)));
    }
  }
  return files;
}

async function run(directory, entry, { timeoutMs = 180000, args = [], fragment = '' }) {
  const assets = await bundle(path.join(directory, 'build'), entry);
  let browser, timer;
  let errors = '';
  const server = http.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const report = await new Promise((resolve, reject) => {
      server.on('request', (req, res) => {
        if (req.method === 'POST' && req.url === '/report' && req.headers.origin === origin) {
          let body = '';
          req.setEncoding('utf8');
          req.on('data', chunk => { body += chunk; });
          req.on('end', () => {
            res.end();
            try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
          });
          return;
        }
        const url = req.url === '/' ? '/index.html' : req.url;
        if (req.method !== 'GET' || !assets.has(url)) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader('Content-Type', url.endsWith('.js') ? 'text/javascript' :
          url.endsWith('.wasm') ? 'application/wasm' : url.endsWith('.css') ? 'text/css' :
            url.endsWith('.otf') ? 'font/otf' : 'text/html');
        res.end(assets.get(url));
      });
      const executable = process.env.CHROME_BIN || (process.platform === 'darwin'
        ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
      browser = spawn(executable, ['--headless', '--no-first-run', '--disable-background-networking',
        '--disable-sync', '--enable-precise-memory-info', '--js-flags=--expose-gc',
        ...args, '--user-data-dir=' + path.join(directory, 'profile'),
        origin + (fragment ? '/#' + fragment : '')], { stdio: ['ignore', 'ignore', 'pipe'] });
      browser.stderr.on('data', chunk => { errors = (errors + chunk).slice(-1500); });
      browser.once('error', reject);
      browser.once('exit', code => reject(new Error('Chrome exited ' + code + ' ' + errors)));
      timer = setTimeout(() => reject(new Error('Browser timed out ' + errors)), timeoutMs);
    });
    if (report.error) throw new Error(report.error);
    const chunks = Object.fromEntries([...assets].map(([name, value]) => [name, value.length]));
    console.log(JSON.stringify({ chunks, ...report }, null, 2));
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
      browser.kill();
      await once(browser, 'exit');
    }
    // On macOS a detached Chrome service can inherit the stderr pipe.
    browser?.stderr.destroy();
  }
}

async function main(entry = path.join(__dirname, 'browser.js'), options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ware-worker-'));
  try {
    await run(directory, entry, options);
  } finally {
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { main };
if (require.main === module) main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
