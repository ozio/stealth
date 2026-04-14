import http from 'node:http'

export interface TestServer {
  origin: string
  close(): Promise<void>
}

export async function startTestServer(): Promise<TestServer> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (url.pathname === '/headers') {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*'
      })
      res.end(
        JSON.stringify({
          method: req.method,
          headers: req.headers
        })
      )
      return
    }

    if (url.pathname === '/accept-ch') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'accept-ch':
          'Sec-CH-UA, Sec-CH-UA-Platform, Sec-CH-UA-Mobile, Sec-CH-UA-Full-Version',
        'critical-ch':
          'Sec-CH-UA, Sec-CH-UA-Platform, Sec-CH-UA-Mobile, Sec-CH-UA-Full-Version'
      })
      res.end(`<!doctype html>
<html>
  <body>
    <h1>accept-ch</h1>
  </body>
</html>`)
      return
    }

    if (url.pathname === '/service-worker') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(`<!doctype html>
<html>
  <body>
    <div id="status">booting</div>
    <script>
      (async () => {
        const status = document.getElementById('status');
        try {
          const registration = await navigator.serviceWorker.register('/sw.js');
          await navigator.serviceWorker.ready;
          status.textContent = registration.active ? 'ready' : 'registered';
        } catch (error) {
          status.textContent = 'error:' + error.message;
        }
      })();
    </script>
  </body>
</html>`)
      return
    }

    if (url.pathname === '/sw.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(`
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
      `.trim())
      return
    }

    if (url.pathname === '/probe-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(buildProbeWorkerScript('worker'))
      return
    }

    if (url.pathname === '/probe-shared-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(buildProbeWorkerScript('shared-worker'))
      return
    }

    if (url.pathname === '/probe-sw.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(`
${buildProbeSnapshotHelper()}
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('message', event => {
  void probeSnapshot().then(snapshot => {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(snapshot);
      return;
    }
    event.source?.postMessage(snapshot);
  });
});
      `.trim())
      return
    }

    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(`<!doctype html><html><body>ok</body></html>`)
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Unable to determine test server address')
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    close() {
      return new Promise<void>((resolve, reject) => {
        server.close(error => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        })
      })
    }
  }
}

function buildProbeWorkerScript(kind: 'worker' | 'shared-worker') {
  const handshake =
    kind === 'shared-worker'
      ? `
self.onconnect = event => {
  const port = event.ports[0];
  port.start();
  port.onmessage = () => {
    void probeSnapshot().then(snapshot => port.postMessage(snapshot));
  };
};
      `.trim()
      : `
self.onmessage = () => {
  void probeSnapshot().then(snapshot => self.postMessage(snapshot));
};
      `.trim()

  return `
${buildProbeSnapshotHelper()}
${handshake}
  `.trim()
}

function buildProbeSnapshotHelper() {
  return `
async function probeSnapshot() {
  const uaData = navigator.userAgentData
    ? await navigator.userAgentData.getHighEntropyValues([
        'architecture',
        'bitness',
        'brands',
        'fullVersionList',
        'mobile',
        'model',
        'platform',
        'platformVersion',
        'uaFullVersion',
        'wow64'
      ])
    : null;

  let webgl = null;
  try {
    const canvas = new OffscreenCanvas(32, 32);
    const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
    if (gl) {
      webgl = {
        vendor: gl.getParameter(37445),
        renderer: gl.getParameter(37446)
      };
    }
  } catch {}

  return {
    userAgent: navigator.userAgent,
    appVersion: navigator.appVersion,
    platform: navigator.platform,
    vendor: navigator.vendor,
    webdriver: navigator.webdriver,
    language: navigator.language,
    languages: navigator.languages,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    userAgentData: uaData,
    webgl
  };
}
  `.trim()
}
