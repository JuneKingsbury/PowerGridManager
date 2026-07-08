const Market = {
  chartCtx: null,
  visible: false,

  init() {
    this.chartCtx = document.getElementById('market-chart').getContext('2d');
    document.getElementById('btn-market').addEventListener('click', () => {
      this.visible = !this.visible;
      document.getElementById('market-panel').classList.toggle('hidden', !this.visible);
      document.getElementById('btn-market').classList.toggle('active', this.visible);
    });
  },

  update() {
    if (!this.visible) return;

    this.updatePrices();
    this.updateConditions();
    this.updateChart();
    this.updateEventLog();
  },

  updatePrices() {
    const el = document.getElementById('market-prices');
    let html = '';
    for (const [fuel, cfg] of Object.entries(CONFIG.FUELS)) {
      const price = STATE.fuelPrices[fuel];
      const diff = price - cfg.basePrice;
      const diffClass = diff > 0 ? 'price-up' : diff < 0 ? 'price-down' : '';
      const arrow = diff > 0 ? '&#9650;' : diff < 0 ? '&#9660;' : '&#9644;';
      html += `<div class="market-row">
        <span class="fuel-label" style="color:${cfg.color}">${cfg.label}</span>
        <span class="fuel-price">$${price.toFixed(2)}/tick</span>
        <span class="fuel-diff ${diffClass}">${arrow} ${Math.abs(diff).toFixed(2)}</span>
      </div>`;
    }
    el.innerHTML = html;
  },

  updateConditions() {
    const el = document.getElementById('market-conditions');
    const timeProgress = STATE.timeOfDay / CONFIG.DAY_LENGTH;
    const dayPct = Math.floor(timeProgress * 100);

    const timeBar = `<div class="condition-row">
      <span>Day Cycle:</span>
      <div class="day-bar">
        <div class="day-fill" style="width:${dayPct}%"></div>
        <div class="day-marker sunrise" style="left:${(CONFIG.SUNRISE / CONFIG.DAY_LENGTH) * 100}%"></div>
        <div class="day-marker sunset" style="left:${(CONFIG.SUNSET / CONFIG.DAY_LENGTH) * 100}%"></div>
      </div>
      <span>${STATE.isDaytime ? 'DAY' : 'NIGHT'}</span>
    </div>`;

    const solarPct = Math.floor(STATE.solarOutput * 100);
    const windPct = Math.floor(STATE.windFactor * 100);

    el.innerHTML = `
      ${timeBar}
      <div class="condition-row">
        <span>Solar Output:</span>
        <div class="bar"><div class="bar-fill solar" style="width:${solarPct}%"></div></div>
        <span>${solarPct}%</span>
      </div>
      <div class="condition-row">
        <span>Wind Speed:</span>
        <div class="bar"><div class="bar-fill wind" style="width:${Math.min(100, windPct)}%"></div></div>
        <span>${windPct}%</span>
      </div>
    `;
  },

  updateChart() {
    const ctx = this.chartCtx;
    const canvas = ctx.canvas;
    const w = canvas.width;
    const h = canvas.height;
    const pad = { top: 10, right: 10, bottom: 20, left: 35 };

    ctx.fillStyle = '#0a1a0a';
    ctx.fillRect(0, 0, w, h);

    const allPrices = [];
    for (const fuel of Object.keys(CONFIG.FUELS)) {
      allPrices.push(...STATE.fuelHistory[fuel]);
    }
    if (allPrices.length === 0) return;

    const minP = Math.min(...allPrices) * 0.9;
    const maxP = Math.max(...allPrices) * 1.1;
    const range = maxP - minP || 1;

    const chartW = w - pad.left - pad.right;
    const chartH = h - pad.top - pad.bottom;

    // Grid lines
    ctx.strokeStyle = '#143314';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = '#1a8a1a';
      ctx.font = '8px Courier New';
      ctx.textAlign = 'right';
      const val = maxP - (range / 4) * i;
      ctx.fillText(`$${val.toFixed(1)}`, pad.left - 3, y + 3);
    }

    // Price lines
    for (const [fuel, cfg] of Object.entries(CONFIG.FUELS)) {
      const history = STATE.fuelHistory[fuel];
      if (history.length < 2) continue;

      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();

      for (let i = 0; i < history.length; i++) {
        const x = pad.left + (i / (STATE.marketHistoryLength - 1)) * chartW;
        const y = pad.top + chartH - ((history[i] - minP) / range) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Current price dot
      const lastX = pad.left + ((history.length - 1) / (STATE.marketHistoryLength - 1)) * chartW;
      const lastY = pad.top + chartH - ((history[history.length - 1] - minP) / range) * chartH;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
      ctx.fillStyle = cfg.color;
      ctx.fill();
    }

    // Legend
    ctx.textAlign = 'left';
    let legendX = pad.left;
    for (const [fuel, cfg] of Object.entries(CONFIG.FUELS)) {
      ctx.fillStyle = cfg.color;
      ctx.fillRect(legendX, h - 12, 10, 8);
      ctx.fillStyle = '#33ff33';
      ctx.font = '8px Courier New';
      ctx.fillText(cfg.label, legendX + 13, h - 5);
      legendX += 60;
    }
  },

  updateEventLog() {
    const el = document.getElementById('event-log');
    if (STATE.eventLog.length === 0) {
      el.innerHTML = '<div class="event-empty">No events yet</div>';
      return;
    }
    el.innerHTML = STATE.eventLog.slice(0, 8).map(e =>
      `<div class="event-row"><span class="event-tick">t${e.tick}</span> ${e.msg}</div>`
    ).join('');
  }
};
