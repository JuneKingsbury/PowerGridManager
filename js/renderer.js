const Renderer = {
  canvas: null,
  ctx: null,
  hoverCell: null,

  camera: { x: 0, y: 0, zoom: 1 },
  MIN_ZOOM: 0.4,
  MAX_ZOOM: 3,

  init() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
  },

  resizeCanvas() {
    const container = document.getElementById('canvas-container');
    const w = container.clientWidth || 800;
    const h = container.clientHeight || 640;
    this.canvas.width = w;
    this.canvas.height = h;
  },

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.camera.x) / this.camera.zoom,
      y: (sy - this.camera.y) / this.camera.zoom
    };
  },

  worldToScreen(wx, wy) {
    return {
      x: wx * this.camera.zoom + this.camera.x,
      y: wy * this.camera.zoom + this.camera.y
    };
  },

  screenToGrid(sx, sy) {
    const world = this.screenToWorld(sx, sy);
    return {
      col: Math.floor(world.x / CONFIG.CELL_SIZE),
      row: Math.floor(world.y / CONFIG.CELL_SIZE)
    };
  },

  zoomAt(sx, sy, factor) {
    const oldZoom = this.camera.zoom;
    const newZoom = Math.max(this.MIN_ZOOM, Math.min(this.MAX_ZOOM, oldZoom * factor));
    const scale = newZoom / oldZoom;
    this.camera.x = sx - (sx - this.camera.x) * scale;
    this.camera.y = sy - (sy - this.camera.y) * scale;
    this.camera.zoom = newZoom;
  },

  render() {
    const ctx = this.ctx;
    const { GRID_COLS, GRID_ROWS, CELL_SIZE } = CONFIG;

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawBackground(ctx);

    ctx.save();
    ctx.translate(this.camera.x, this.camera.y);
    ctx.scale(this.camera.zoom, this.camera.zoom);

    this.drawGrid(ctx, GRID_COLS, GRID_ROWS, CELL_SIZE);
    this.drawLockedStateCells(ctx, CELL_SIZE);
    this.drawStateBorders(ctx, CELL_SIZE);
    this.drawExclusionZones(ctx, CELL_SIZE);
    this.drawConnections(ctx, CELL_SIZE);
    this.drawParticles(ctx, CELL_SIZE);
    this.drawBuildings(ctx, CELL_SIZE);
    this.drawHover(ctx, CELL_SIZE);

    ctx.restore();
  },

  drawBackground(ctx) {
    if (STATE.isDaytime) {
      const brightness = Math.floor(STATE.solarOutput * 6);
      ctx.fillStyle = `rgb(${10 + brightness}, ${26 + brightness * 2}, ${10 + brightness})`;
    } else {
      ctx.fillStyle = '#080e08';
    }
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  },

  drawGrid(ctx, cols, rows, size) {
    ctx.strokeStyle = '#143314';
    ctx.lineWidth = 0.5 / this.camera.zoom;
    for (let x = 0; x <= cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * size, 0);
      ctx.lineTo(x * size, rows * size);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * size);
      ctx.lineTo(cols * size, y * size);
      ctx.stroke();
    }
  },

  getStateBorderCells(border) {
    if (Array.isArray(border.cells) && border.cells.length) {
      return border.cells;
    }
    if (border.col != null) {
      const cells = [];
      for (let row = 0; row < CONFIG.GRID_ROWS; row++) {
        for (let col = 0; col < border.col; col++) {
          cells.push({ col, row });
        }
      }
      return cells;
    }
    return [];
  },

  drawLockedStateCells(ctx, size) {
    const borders = CONFIG.STATE_BORDERS || [];
    if (!borders.length) return;

    ctx.save();
    colorIterator = 0;
    fillColors = ['rgba(71, 255, 114, 0.16)', 'rgba(255, 179, 71, 0.16)', 'rgba(102, 160, 254, 0.16)', 'rgba(255, 71, 221, 0.16)', 'rgba(151, 71, 255, 0.16)'];
    borderColors = ['rgba(116, 248, 147, 0.16)', 'rgba(247, 193, 118, 0.16)', 'rgba(136, 177, 244, 0.16)', 'rgba(246, 126, 224, 0.16)', 'rgba(178, 126, 246, 0.16)'];
    for (const border of borders) {
      if (STATE.research[border.researchId]) continue;

      const cells = this.getStateBorderCells(border);
      for (const cell of cells) {
        const x = cell.col * size;
        const y = cell.row * size;
        ctx.fillStyle = fillColors[colorIterator % fillColors.length];
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = borderColors[colorIterator % borderColors.length];
        ctx.lineWidth = 0.7 / this.camera.zoom;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + size - 2);
        ctx.lineTo(x + size - 2, y + 2);
        ctx.stroke();
      }
      colorIterator++;
    }
    ctx.restore();
  },

  drawStateBorders(ctx, size) {
    const borders = CONFIG.STATE_BORDERS || [];
    if (!borders.length) return;

    ctx.save();
    for (const border of borders) {
      const unlocked = !!STATE.research[border.researchId];
      const cells = this.getStateBorderCells(border);
      if (!cells.length) continue;

      const cellSet = new Set(cells.map(cell => `${cell.col},${cell.row}`));
      const isCellInRegion = (col, row) => cellSet.has(`${col},${row}`);
      const labelX = Math.min(...cells.map(cell => cell.col)) * size + 6;
      const labelY = Math.min(...cells.map(cell => cell.row)) * size + 16;

      ctx.strokeStyle = unlocked ? '#66ff66' : '#ff4747';
      ctx.lineWidth = 1.2 / this.camera.zoom;
      ctx.setLineDash(unlocked ? [] : [6, 4]);
      ctx.lineCap = 'round';

      for (const cell of cells) {
        const x = cell.col * size;
        const y = cell.row * size;

        if (!isCellInRegion(cell.col, cell.row - 1)) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + size, y);
          ctx.stroke();
        }
        if (!isCellInRegion(cell.col + 1, cell.row)) {
          ctx.beginPath();
          ctx.moveTo(x + size, y);
          ctx.lineTo(x + size, y + size);
          ctx.stroke();
        }
        if (!isCellInRegion(cell.col, cell.row + 1)) {
          ctx.beginPath();
          ctx.moveTo(x + size, y + size);
          ctx.lineTo(x, y + size);
          ctx.stroke();
        }
        if (!isCellInRegion(cell.col - 1, cell.row)) {
          ctx.beginPath();
          ctx.moveTo(x, y + size);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }

      ctx.setLineDash([]);
      ctx.fillStyle = unlocked ? '#88ff88' : '#ffd27a';
      ctx.font = `${Math.max(10, 12 / this.camera.zoom)}px Courier New, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(border.label, labelX, labelY);
    }
    ctx.restore();
  },

  drawExclusionZones(ctx, size) {
    if (STATE.mode !== 'build') return;
    const def = CONFIG.BUILDINGS[STATE.selectedBuildType];
    if (!def || def.type !== 'generator') return;

    const radius = STATE.research.NOISE_REDUCTION
      ? CONFIG.TOWN_EXCLUSION_RADIUS_REDUCED
      : CONFIG.TOWN_EXCLUSION_RADIUS;

    const towns = STATE.buildings.filter(b => b.type === 'town');
    const blocked = new Set();

    for (const town of towns) {
      const minCol = Math.max(0, Math.floor(town.col - radius));
      const maxCol = Math.min(CONFIG.GRID_COLS - 1, Math.ceil(town.col + radius));
      const minRow = Math.max(0, Math.floor(town.row - radius));
      const maxRow = Math.min(CONFIG.GRID_ROWS - 1, Math.ceil(town.row + radius));

      for (let c = minCol; c <= maxCol; c++) {
        for (let r = minRow; r <= maxRow; r++) {
          if (Math.hypot(c - town.col, r - town.row) <= radius) {
            blocked.add(`${c},${r}`);
          }
        }
      }
    }

    ctx.fillStyle = 'rgba(255, 50, 50, 0.12)';
    ctx.strokeStyle = 'rgba(255, 50, 50, 0.4)';
    ctx.lineWidth = 0.5 / this.camera.zoom;

    for (const key of blocked) {
      const [c, r] = key.split(',').map(Number);
      ctx.fillRect(c * size, r * size, size, size);
      ctx.strokeRect(c * size, r * size, size, size);
    }
  },

  drawConnections(ctx, size) {
    for (const conn of STATE.connections) {
      const from = getBuildingById(conn.fromId);
      const to = getBuildingById(conn.toId);
      if (!from || !to) continue;

      const x1 = from.col * size + size / 2;
      const y1 = from.row * size + size / 2;
      const x2 = to.col * size + size / 2;
      const y2 = to.row * size + size / 2;

      if (conn.tripped) {
        ctx.strokeStyle = '#444';
        ctx.lineWidth = 2 / this.camera.zoom;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#ff4444';
        ctx.font = '9px Courier New, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TRIPPED', (x1 + x2) / 2, (y1 + y2) / 2);
        ctx.textAlign = 'left';
        continue;
      }

      if (conn.overloaded) {
        //const flash = Math.sin(Date.now() / 150) * STATE.speed > 0;
        //ctx.strokeStyle = flash ? '#ff4444' : '#aa0000';
        ctx.strokeStyle = '#aa0000';
        ctx.lineWidth = 4 / this.camera.zoom;
      } else if (conn.flow > 0) {
        // Gradient based on cumulative efficiency from the source generator
        const baseColor = CONFIG.VOLTAGE_COLORS[conn.voltage] || '#1a8a1a';
        const startEff = conn.startEff != null ? conn.startEff : 1;
        const endEff = conn.endEff != null ? conn.endEff : startEff * 0.9;
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, this.dimColor(baseColor, startEff));
        grad.addColorStop(1, this.dimColor(baseColor, endEff));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3 / this.camera.zoom;
      } else {
        ctx.strokeStyle = '#1a4a1a';
        ctx.lineWidth = 1.5 / this.camera.zoom;
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const fontSize = Math.max(7, 9 / this.camera.zoom);
      ctx.font = `${fontSize}px Courier New, monospace`;
      ctx.textAlign = 'center';

      if (conn.flow > 0) {
        const voltageName = CONFIG.VOLTAGE_NAMES[conn.voltage] || '?';
        const lossPercent = (conn.loss / conn.flow * 100).toFixed(0);
        const efficiency = (100 - parseFloat(lossPercent)).toFixed(0);

        ctx.fillStyle = CONFIG.VOLTAGE_COLORS[conn.voltage] || '#33ff33';
        ctx.fillText(`${voltageName}`, mx, my - 10);

        ctx.fillStyle = '#33ff33';
        ctx.fillText(`${conn.flow.toFixed(0)}MW → ${(conn.flow - conn.loss).toFixed(0)}MW`, mx, my + 2);

        ctx.fillStyle = efficiency >= 90 ? '#33ff33' : efficiency >= 70 ? '#ffaa00' : '#ff4444';
        ctx.fillText(`${efficiency}% eff`, mx, my + 13);
      } else {
        ctx.fillStyle = '#1a4a1a';
        ctx.fillText('no flow', mx, my + 2);
      }
      ctx.textAlign = 'left';
    }
  },

  // Dim a hex color by a factor (0=nearly black, 1=unchanged)
  dimColor(hex, factor) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const f = Math.max(0.05, factor);
    return `rgb(${Math.round(r * f)}, ${Math.round(g * f)}, ${Math.round(b * f)})`;
  },

  drawParticles(ctx, size) {
    const now = Date.now();
    for (const conn of STATE.connections) {
      if (conn.flow <= 0) continue;
      const from = getBuildingById(conn.fromId);
      const to = getBuildingById(conn.toId);
      if (!from || !to) continue;

      const x1 = from.col * size + size / 2;
      const y1 = from.row * size + size / 2;
      const x2 = to.col * size + size / 2;
      const y2 = to.row * size + size / 2;

      const numParticles = Math.min(Math.ceil(conn.flow / 20) * STATE.speed, 5 * STATE.speed);
      for (let i = 0; i < numParticles; i++) {
        const t = ((now / 1000 + i / numParticles) % 1);
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;

        ctx.beginPath();
        ctx.arc(px, py, 3 / this.camera.zoom, 0, Math.PI * 2);
        ctx.fillStyle = CONFIG.VOLTAGE_COLORS[conn.voltage] || '#fff';
        ctx.globalAlpha = 0.8;
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }
    }
  },

  drawBuildings(ctx, size) {
    for (const b of STATE.buildings) {
      const x = b.col * size;
      const y = b.row * size;
      const cx = x + size / 2;
      const cy = y + size / 2;

      if (b.type === 'town') {
        this.drawTown(ctx, cx, cy, size, b);
      } else if (b.type === 'generator') {
        this.drawGenerator(ctx, x, y, size, b);
      } else if (b.type === 'substation') {
        this.drawSubstation(ctx, cx, cy, size, b);
      } else if (b.type === 'limiter') {
        this.drawLimiter(ctx, cx, cy, size, b);
      } else if (b.type === 'distributor') {
        this.drawDistributor(ctx, cx, cy, size, b);
      } else if (b.type === 'battery') {
        this.drawBattery(ctx, x, y, size, b);
      } else if (b.type === 'pole') {
        this.drawPole(ctx, cx, cy, size, b);
      }

      if (STATE.wireStart === b.id) {
        ctx.strokeStyle = '#66ff66';
        ctx.lineWidth = 2 / this.camera.zoom;
        ctx.shadowColor = '#33ff33';
        ctx.shadowBlur = 6;
        ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
        ctx.shadowBlur = 0;
      }

      if (STATE.selectedBuilding === b.id) {
        ctx.strokeStyle = '#66ff66';
        ctx.lineWidth = 2 / this.camera.zoom;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
        ctx.setLineDash([]);
      }
    }
  },

  drawAsciiArt(ctx, cx, cy, lines, color, glow) {
    const lineHeight = 9;
    const fontSize = 9;
    const totalHeight = lines.length * lineHeight;
    const startY = cy - totalHeight / 2 + fontSize;

    ctx.font = `bold ${fontSize}px Courier New, monospace`;
    const prevAlign = ctx.textAlign;
    ctx.textAlign = 'center';

    // Glow pass
    ctx.shadowColor = color;
    ctx.shadowBlur = glow ? 12 : 5;
    ctx.fillStyle = color;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], cx, startY + i * lineHeight);
    }
    ctx.shadowBlur = 0;

    // Crisp text on top
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], cx, startY + i * lineHeight);
    }

    ctx.textAlign = prevAlign;
  },

  drawTown(ctx, cx, cy, size, b) {
    const effectiveDemand = getEffectiveDemand(b);
    const satisfied = b.delivered >= effectiveDemand;
    const color = satisfied ? '#33ff33' : '#1a8a1a';

    ctx.textAlign = 'center';
    ctx.font = 'bold 8px Courier New, monospace';
    ctx.fillStyle = '#33ff33';
    ctx.fillText(b.name, cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, CONFIG.ASCII_ART.TOWN, color, satisfied);

    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = satisfied ? '#33ff33' : '#2ecf2e';
    ctx.fillText(`${b.delivered.toFixed(0)}/${effectiveDemand.toFixed(0)}MW`, cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawGenerator(ctx, x, y, size, b) {
    const def = CONFIG.BUILDINGS[b.kind];
    const cx = x + size / 2;
    const cy = y + size / 2;
    const art = CONFIG.ASCII_ART[b.kind] || CONFIG.ASCII_ART.COAL;
    const color = CONFIG.ASCII_COLORS[b.kind] || '#33ff33';

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText(def.label, cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, art, color, false);

    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = '#2ecf2e';
    const output = def ? (def.output * (b.outputMult || 1)).toFixed(0) : 0;
    ctx.fillText(`${output}MW`, cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawSubstation(ctx, cx, cy, size, b) {
    const art = CONFIG.ASCII_ART[b.kind];
    const color = CONFIG.ASCII_COLORS[b.kind] || '#9b59b6';

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText(b.kind === 'SUB_UP' ? 'Step-Up' : 'Step-Down', cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, art, color, false);

    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = '#ffaa00';
    const extra = b.extraVoltage || 0;
    const totalChange = b.kind === 'SUB_UP' ? 1 + extra : -(1 + extra);
    ctx.fillText(`V${totalChange > 0 ? '+' : ''}${totalChange}`, cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawLimiter(ctx, cx, cy, size, b) {
    const art = CONFIG.ASCII_ART.LIMITER;
    const color = CONFIG.ASCII_COLORS.LIMITER || '#efd06c';

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText('Limiter', cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, art, color, false);

    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = '#ffaa00';
    ctx.fillText(`Limit: ${b.limit || 0}MW`, cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawBattery(ctx, x, y, size, b) {
    const def = CONFIG.BUILDINGS.BATTERY;
    const maxCap = def.capacity * (b.capacityMult || 1);
    const stored = b.stored || 0;
    const pct = maxCap > 0 ? stored / maxCap : 0;
    const cx = x + size / 2;
    const cy = y + size / 2;

    const color = pct > 0.5 ? '#33ff33' : pct > 0.2 ? '#ffaa00' : '#ff4444';

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText('Battery', cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, CONFIG.ASCII_ART.BATTERY, color, pct > 0.8);

    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText(`${stored.toFixed(0)}/${maxCap.toFixed(0)}`, cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawDistributor(ctx, cx, cy, size, b) {
    const color = '#33ccff';

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText('Distributor', cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, CONFIG.ASCII_ART.DISTRIBUTOR, color, b.throughput > 0);

    const inCount = b._inCount || 0;
    const outCount = b._outCount || 0;
    ctx.font = '7px Courier New, monospace';
    ctx.fillStyle = b.throughput > 0 ? '#ffaa00' : '#2ecf2e';
    ctx.fillText(b.throughput > 0 ? `${inCount}in ${outCount}out ${b.throughput.toFixed(0)}MW` : 'idle', cx, cy + size * 0.65);
    ctx.textAlign = 'left';
  },

  drawPole(ctx, cx, cy, size, b) {
    const color = CONFIG.ASCII_COLORS.POLE;

    ctx.textAlign = 'center';
    ctx.font = 'bold 7px Courier New, monospace';
    ctx.fillStyle = color;
    ctx.fillText('Pole', cx, cy - size * 0.44);

    this.drawAsciiArt(ctx, cx, cy, CONFIG.ASCII_ART.POLE, color, false);
    ctx.textAlign = 'left';
  },

  drawHover(ctx, size) {
    if (!this.hoverCell) return;
    if (STATE.mode !== 'build') return;

    const { col, row } = this.hoverCell;
    const existing = STATE.buildings.find(b => b.col === col && b.row === row);
    if (existing) return;

    ctx.fillStyle = 'rgba(51, 255, 51, 0.1)';
    ctx.fillRect(col * size, row * size, size, size);
    ctx.strokeStyle = 'rgba(51, 255, 51, 0.5)';
    ctx.lineWidth = 1 / this.camera.zoom;
    ctx.strokeRect(col * size, row * size, size, size);
  }
};
