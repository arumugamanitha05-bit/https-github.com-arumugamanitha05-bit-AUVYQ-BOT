// AUVYQ Background Trade Bot Worker Heartbeat
let timerId = null;

self.onmessage = function (e) {
  if (e.data && e.data.command === 'start') {
    const intervalMs = e.data.intervalMs || 4000;
    if (timerId) clearInterval(timerId);
    timerId = setInterval(() => {
      self.postMessage({ type: 'tick', timestamp: Date.now() });
    }, intervalMs);
  } else if (e.data && e.data.command === 'stop') {
    if (timerId) clearInterval(timerId);
    timerId = null;
  }
};
