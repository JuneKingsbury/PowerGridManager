function init() {
  initTowns();
  Renderer.init();
  UI.init();
  Market.init();
  Weather.init();
  Research.init();
  startGameLoop();
}

function startGameLoop() {
  let lastSimTime = 0;
  let simAccumulator = 0;

  function loop(timestamp) {
    if (!lastSimTime) lastSimTime = timestamp;
    const dt = timestamp - lastSimTime;
    lastSimTime = timestamp;

    if (!STATE.paused && STATE.speed > 0) {
      simAccumulator += dt * STATE.speed;
      while (simAccumulator >= CONFIG.TICK_MS) {
        simAccumulator -= CONFIG.TICK_MS;
        simulatePowerFlow();
        STATE.tick++;
      }
    }

    Renderer.render();
    UI.updateHUD();
    Market.update();
    Weather.update();
    Research.update();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

window.addEventListener('DOMContentLoaded', init);
