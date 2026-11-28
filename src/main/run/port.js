// Message port for a runner host, whether Electron started it (utilityProcess) or Node did (child_process.fork, in tests).
module.exports = process.parentPort
  ? { on: (fn) => process.parentPort.on('message', (e) => fn(e.data)), send: (m) => process.parentPort.postMessage(m) }
  : { on: (fn) => process.on('message', fn), send: (m) => process.send(m) };
