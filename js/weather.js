const Weather = {
  solarCtx: null,
  windCtx: null,
  visible: false,

  init() {
    this.solarCtx = document.getElementById('solar-chart').getContext('2d');
    this.windCtx = document.getElementById('wind-chart').getContext('2d');
    document.getElementById('btn-weather').addEventListener('click', () => {
      this.visible = !this.visible;
      document.getElementById('weather-panel').classList.toggle('hidden', !this.visible);
      document.getElementById('btn-weather').classList.toggle('active', this.visible);
    });
  },

  update() {
    if (!this.visible) return;
    this.drawChart(this.solarCtx, STATE.solarHistory, '#f1c40f', 'Solar Output', 0, 1);
    this.drawChart(this.windCtx, STATE.windHistory, '#33ccff', 'Wind Speed', CONFIG.WIND_MIN, CONFIG.WIND_MAX);
    this.updateStats();
  },

  drawChart(ctx, history, color, label, minBound, maxBound) {
    const canvas = ctx.canvas;
    const w = canvas.width;
    const h = canvas.height;
    const pad = { top: 10, right: 10, bottom: 20, left: 35 };

    ctx.fillStyle = '#0a1a0a';
    ctx.fillRect(0, 0, w, h);

    if (history.length < 2) {
      ctx.fillStyle = '#1a4a1a';
      ctx.font = '10px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText('Collecting data...', w / 2, h / 2);
      ctx.textAlign = 'left';
      return;
    }

    const chartW = w - pad.left - pad.right;
    const chartH = h - pad.top - pad.bottom;
    const range = maxBound - minBound || 1;

    // Grid lines and Y labels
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
      const val = maxBound - (range / 4) * i;
      ctx.fillText(`${Math.floor(val * 100)}%`, pad.left - 3, y + 3);
    }

    // Data line
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < history.length; i++) {
      const x = pad.left + (i / (STATE.weatherHistoryLength - 1)) * chartW;
      const y = pad.top + chartH - ((history[i] - minBound) / range) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Fill area under curve
    const lastX = pad.left + ((history.length - 1) / (STATE.weatherHistoryLength - 1)) * chartW;
    const lastDataY = pad.top + chartH - ((history[history.length - 1] - minBound) / range) * chartH;
    ctx.lineTo(lastX, pad.top + chartH);
    ctx.lineTo(pad.left, pad.top + chartH);
    ctx.closePath();
    ctx.fillStyle = color.replace(')', ', 0.1)').replace('rgb', 'rgba').replace('#', '');
    // Use hex-to-rgba manually
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1.0;

    // Current value dot
    ctx.beginPath();
    ctx.arc(lastX, lastDataY, 3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    // Label
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.font = '9px Courier New';
    const currentVal = history[history.length - 1];
    ctx.fillText(`${Math.floor(currentVal * 100)}%`, lastX + 6, lastDataY + 3);
    ctx.textAlign = 'left';
  },

  updateStats() {
    const el = document.getElementById('weather-stats');
    const solarAvg = STATE.solarHistory.length > 0
      ? STATE.solarHistory.reduce((a, b) => a + b, 0) / STATE.solarHistory.length : 0;
    const windAvg = STATE.windHistory.length > 0
      ? STATE.windHistory.reduce((a, b) => a + b, 0) / STATE.windHistory.length : 0;
    const windMin = STATE.windHistory.length > 0 ? Math.min(...STATE.windHistory) : 0;
    const windMax = STATE.windHistory.length > 0 ? Math.max(...STATE.windHistory) : 0;

    el.innerHTML = `
      <div class="condition-row">
        <span>Solar Avg:</span>
        <span style="color:#f1c40f">${Math.floor(solarAvg * 100)}%</span>
      </div>
      <div class="condition-row">
        <span>Wind Avg:</span>
        <span style="color:#33ccff">${Math.floor(windAvg * 100)}%</span>
      </div>
      <div class="condition-row">
        <span>Wind Range:</span>
        <span style="color:#33ccff">${Math.floor(windMin * 100)}% – ${Math.floor(windMax * 100)}%</span>
      </div>
      <div class="condition-row">
        <span>Day Phase:</span>
        <span style="color:${STATE.isDaytime ? '#f1c40f' : '#6666aa'}">${STATE.isDaytime ? 'DAY' : 'NIGHT'} (t${STATE.timeOfDay}/${CONFIG.DAY_LENGTH})</span>
      </div>
    `;
  }
};
