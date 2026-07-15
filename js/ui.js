const SAVE_KEY = 'powergrid-save';

const UI = {
  init() {
    this.bindToolbar();
    this.bindCanvas();
    this.bindSpeed();
    this.bindZoom();
    this.bindSaveLoad();
    this.updateToolbarLocks();
  },

  bindToolbar() {
    // Build panel toggle
    const buildPanel = document.getElementById('build-panel');
    const btnBuild = document.getElementById('btn-build');
    btnBuild.addEventListener('click', () => {
      const isHidden = buildPanel.classList.toggle('hidden');
      btnBuild.classList.toggle('active', !isHidden);
    });

    // Build item buttons (in side panel)
    const buildButtons = document.querySelectorAll('#build-panel .build-item');
    buildButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const def = CONFIG.BUILDINGS[btn.dataset.build];
        if (def && def.locked) {
          this.setInfo(`${def.label} is locked! Research it first.`);
          return;
        }
        // Toggle off if already selected — return to pan mode
        if (btn.classList.contains('active')) {
          btn.classList.remove('active');
          this.activatePanMode();
          return;
        }
        STATE.mode = 'build';
        STATE.selectedBuildType = btn.dataset.build;
        STATE.wireStart = null;
        buildButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.clearModeButtons();
        Renderer.canvas.style.cursor = 'crosshair';
        this.setInfo(`Place ${def.label}. Click on the map.`);
      });
    });

    // Mode buttons (in toolbar)
    const modeButtons = document.querySelectorAll('#toolbar button[data-mode]');
    modeButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.mode = btn.dataset.mode;
        STATE.wireStart = null;
        buildButtons.forEach(b => b.classList.remove('active'));
        modeButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const canvas = Renderer.canvas;
        canvas.style.cursor = STATE.mode === 'pan' ? 'grab' : 'crosshair';

        if (STATE.mode === 'pan') {
          this.setInfo('Pan Mode: Click and drag to move the map. Arrow keys to scroll.');
        } else if (STATE.mode === 'wire') {
          this.setInfo('Wire Mode: Click a building to start, then click another to connect.');
        } else if (STATE.mode === 'cutWire') {
          this.setInfo('Cut Wire Mode: Click near a wire to remove it.');
        } else if (STATE.mode === 'demolish') {
          this.setInfo('Demolish Mode: Click a building to remove it (50% refund).');
        }
      });
    });

    // Start in pan mode
    this.activatePanMode();
  },

  activatePanMode() {
    STATE.mode = 'pan';
    STATE.wireStart = null;
    document.querySelectorAll('#build-panel .build-item').forEach(b => b.classList.remove('active'));
    const modeButtons = document.querySelectorAll('#toolbar button[data-mode]');
    modeButtons.forEach(b => b.classList.remove('active'));
    const panBtn = document.querySelector('#toolbar button[data-mode="pan"]');
    if (panBtn) panBtn.classList.add('active');
    Renderer.canvas.style.cursor = 'grab';
    this.setInfo('Pan Mode: Click and drag to move the map. Arrow keys to scroll.');
  },

  bindCanvas() {
    const canvas = Renderer.canvas;
    let isPanning = false;
    let panStartX = 0, panStartY = 0;
    let dragMoved = false;
    const PAN_THRESHOLD = 5;

    // --- Mouse pan/zoom ---
    canvas.addEventListener('mousedown', (e) => {
      const forcePan = e.button === 1 || e.button === 2 || e.shiftKey || STATE.mode === 'pan';
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      dragMoved = false;
      if (forcePan) e.preventDefault();
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { col, row } = Renderer.screenToGrid(sx, sy);

      if (col >= 0 && col < CONFIG.GRID_COLS && row >= 0 && row < CONFIG.GRID_ROWS) {
        Renderer.hoverCell = { col, row };
      } else {
        Renderer.hoverCell = null;
      }

      if (isPanning) {
        const forcePan = e.shiftKey || e.buttons === 4 || e.buttons === 2 || STATE.mode === 'pan';
        const dx = e.clientX - panStartX;
        const dy = e.clientY - panStartY;

        if (!dragMoved && Math.hypot(dx, dy) > PAN_THRESHOLD) {
          if (forcePan || STATE.mode === 'pan') {
            dragMoved = true;
          }
        }

        if (dragMoved) {
          Renderer.camera.x += dx;
          Renderer.camera.y += dy;
          panStartX = e.clientX;
          panStartY = e.clientY;
          canvas.style.cursor = 'grabbing';
        }
      }
    });

    canvas.addEventListener('mouseup', (e) => {
      if (!dragMoved && e.button === 0) { //&& STATE.mode !== 'pan') {
        this.handleCanvasClick(e);
      }
      isPanning = false;
      dragMoved = false;
      canvas.style.cursor = STATE.mode === 'pan' ? 'grab' : 'crosshair';
    });

    canvas.addEventListener('mouseleave', () => {
      Renderer.hoverCell = null;
      isPanning = false;
      dragMoved = false;
      canvas.style.cursor = STATE.mode === 'pan' ? 'grab' : 'crosshair';
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      Renderer.zoomAt(sx, sy, factor);
    }, { passive: false });

    // Arrow key panning
    const PAN_STEP = 40;
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      switch (e.key) {
        case 'ArrowLeft':  Renderer.camera.x += PAN_STEP; e.preventDefault(); break;
        case 'ArrowRight': Renderer.camera.x -= PAN_STEP; e.preventDefault(); break;
        case 'ArrowUp':    Renderer.camera.y += PAN_STEP; e.preventDefault(); break;
        case 'ArrowDown':  Renderer.camera.y -= PAN_STEP; e.preventDefault(); break;
      }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // --- Touch: pan and pinch-to-zoom ---
    let touches = [];
    let lastTouchDist = 0;
    let lastTouchCenter = null;
    let touchMoved = false;

    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      touches = Array.from(e.touches);
      touchMoved = false;
      if (touches.length === 2) {
        lastTouchDist = getTouchDist(touches);
        lastTouchCenter = getTouchCenter(touches, canvas);
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const newTouches = Array.from(e.touches);
      touchMoved = true;

      if (newTouches.length === 1 && touches.length === 1) {
        const dx = newTouches[0].clientX - touches[0].clientX;
        const dy = newTouches[0].clientY - touches[0].clientY;
        Renderer.camera.x += dx;
        Renderer.camera.y += dy;
      } else if (newTouches.length === 2) {
        const newDist = getTouchDist(newTouches);
        const newCenter = getTouchCenter(newTouches, canvas);

        if (lastTouchDist > 0) {
          const factor = newDist / lastTouchDist;
          Renderer.zoomAt(newCenter.x, newCenter.y, factor);
        }

        if (lastTouchCenter) {
          Renderer.camera.x += newCenter.x - lastTouchCenter.x;
          Renderer.camera.y += newCenter.y - lastTouchCenter.y;
        }

        lastTouchDist = newDist;
        lastTouchCenter = newCenter;
      }

      touches = newTouches;
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      if (!touchMoved && e.changedTouches.length === 1) {
        const touch = e.changedTouches[0];
        const fakeEvent = {
          clientX: touch.clientX,
          clientY: touch.clientY
        };
        this.handleCanvasClick(fakeEvent);
      }
      touches = Array.from(e.touches);
      if (touches.length < 2) {
        lastTouchDist = 0;
        lastTouchCenter = null;
      }
      touchMoved = false;
    }, { passive: false });

    function getTouchDist(ts) {
      const dx = ts[0].clientX - ts[1].clientX;
      const dy = ts[0].clientY - ts[1].clientY;
      return Math.hypot(dx, dy);
    }

    function getTouchCenter(ts, cvs) {
      const rect = cvs.getBoundingClientRect();
      return {
        x: ((ts[0].clientX + ts[1].clientX) / 2) - rect.left,
        y: ((ts[0].clientY + ts[1].clientY) / 2) - rect.top
      };
    }
  },

  handleCanvasClick(e) {
    const rect = Renderer.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { col, row } = Renderer.screenToGrid(sx, sy);

    if (col < 0 || col >= CONFIG.GRID_COLS || row < 0 || row >= CONFIG.GRID_ROWS) return;

    this.hideWireTooltip();

    const building = STATE.buildings.find(b => b.col === col && b.row === row);
    if (building) {
      this.selectBuilding(building);
    }
    else {
      this.deselectBuilding();
    }

    if (STATE.mode === 'build') {
      //const building = STATE.buildings.find(b => b.col === col && b.row === row);
      //if (building) {
      //  this.selectBuilding(building);
      //} else {
        const wire = this.findWireNearScreen(sx, sy);
        if (wire) {
          this.showWireTooltip(wire, e);
        } else {
          this.deselectBuilding();
          this.handleBuild(col, row);
        }
      //}
    } else if (STATE.mode === 'wire') {
      this.handleWire(col, row);
    } else if (STATE.mode === 'cutWire') {
      this.handleCutWireAt(sx, sy);
    } else if (STATE.mode === 'demolish') {
      this.handleDemolish(col, row);
    }
  },

  bindSpeed() {
    const buttons = document.querySelectorAll('#speed-controls button');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const speed = parseInt(btn.dataset.speed);
        STATE.speed = speed;
        STATE.paused = speed === 0;
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  },

  bindZoom() {
    document.getElementById('btn-zoom-in').addEventListener('click', () => {
      const cx = Renderer.canvas.width / 2;
      const cy = Renderer.canvas.height / 2;
      Renderer.zoomAt(cx, cy, 1.3);
    });
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
      const cx = Renderer.canvas.width / 2;
      const cy = Renderer.canvas.height / 2;
      Renderer.zoomAt(cx, cy, 1 / 1.3);
    });
    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
      Renderer.camera.x = 0;
      Renderer.camera.y = 0;
      Renderer.camera.zoom = 1;
    });
  },

  bindSaveLoad() {
    document.getElementById('btn-save').addEventListener('click', () => {
      const saveData = {
        money: STATE.money,
        tick: STATE.tick,
        nextId: STATE.nextId,
        buildings: STATE.buildings,
        connections: STATE.connections,
        fuelPrices: STATE.fuelPrices,
        fuelHistory: STATE.fuelHistory,
        windFactor: STATE.windFactor,
        timeOfDay: STATE.timeOfDay,
        solarOutput: STATE.solarOutput,
        isDaytime: STATE.isDaytime,
        solarHistory: STATE.solarHistory,
        windHistory: STATE.windHistory,
        research: STATE.research,
        achievements: STATE.achievements,
        eventLog: STATE.eventLog,
        activeEvent: STATE.activeEvent,
        lastEventCheck: STATE.lastEventCheck
      };
      const json = JSON.stringify(saveData, null, 2);
      localStorage.setItem(SAVE_KEY, json);
      this.setInfo('Game saved to file.');
    });

    document.getElementById('btn-load').addEventListener('click', () => {
      const json = localStorage.getItem(SAVE_KEY);
      if (!json) return false;
      try {
        const saveData = JSON.parse(json);
        STATE.money = saveData.money;
        STATE.tick = saveData.tick;
        STATE.nextId = saveData.nextId;
        STATE.buildings = saveData.buildings;
        STATE.connections = saveData.connections;
        if (saveData.fuelPrices) STATE.fuelPrices = saveData.fuelPrices;
        if (saveData.fuelHistory) STATE.fuelHistory = saveData.fuelHistory;
        if (saveData.windFactor != null) STATE.windFactor = saveData.windFactor;
        if (saveData.timeOfDay != null) STATE.timeOfDay = saveData.timeOfDay;
        if (saveData.solarOutput != null) STATE.solarOutput = saveData.solarOutput;
        if (saveData.isDaytime != null) STATE.isDaytime = saveData.isDaytime;
        if (saveData.solarHistory) STATE.solarHistory = saveData.solarHistory;
        if (saveData.windHistory) STATE.windHistory = saveData.windHistory;
        if (saveData.research) {
          STATE.research = saveData.research;
          // Re-apply unlocks from saved research
          for (const [id, node] of Object.entries(CONFIG.RESEARCH)) {
            if (STATE.research[id]) {
              for (const key of node.unlocks) {
                CONFIG.BUILDINGS[key].locked = false;
              }
            }
          }
        }
        if (saveData.achievements) STATE.achievements = saveData.achievements;
        if (saveData.eventLog) STATE.eventLog = saveData.eventLog;
        if (saveData.activeEvent) STATE.activeEvent = saveData.activeEvent;
        if (saveData.lastEventCheck != null) STATE.lastEventCheck = saveData.lastEventCheck;
        rebuildIndexes();
        this.updateToolbarLocks();
        STATE.selectedBuilding = null;
        this.deselectBuilding();
        this.setInfo('Game loaded successfully.');
      } catch (err) {
        this.setInfo('Failed to load save file: ' + err.message);
      }
      input.click();
    });
  },

  bindExportImport() {
    document.getElementById('btn-save-export').addEventListener('click', () => {
      const saveData = {
        money: STATE.money,
        tick: STATE.tick,
        nextId: STATE.nextId,
        buildings: STATE.buildings,
        connections: STATE.connections,
        fuelPrices: STATE.fuelPrices,
        fuelHistory: STATE.fuelHistory,
        windFactor: STATE.windFactor,
        timeOfDay: STATE.timeOfDay,
        solarOutput: STATE.solarOutput,
        isDaytime: STATE.isDaytime,
        solarHistory: STATE.solarHistory,
        windHistory: STATE.windHistory,
        research: STATE.research,
        achievements: STATE.achievements,
        eventLog: STATE.eventLog,
        activeEvent: STATE.activeEvent,
        lastEventCheck: STATE.lastEventCheck
      };
      const json = JSON.stringify(saveData, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'powergrid-save.json';
      a.click();
      URL.revokeObjectURL(url);
      this.setInfo('Game saved to file.');
    });

    document.getElementById('btn-save-import').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
          try {
            const saveData = JSON.parse(evt.target.result);
            STATE.money = saveData.money;
            STATE.tick = saveData.tick;
            STATE.nextId = saveData.nextId;
            STATE.buildings = saveData.buildings;
            STATE.connections = saveData.connections;
            if (saveData.fuelPrices) STATE.fuelPrices = saveData.fuelPrices;
            if (saveData.fuelHistory) STATE.fuelHistory = saveData.fuelHistory;
            if (saveData.windFactor != null) STATE.windFactor = saveData.windFactor;
            if (saveData.timeOfDay != null) STATE.timeOfDay = saveData.timeOfDay;
            if (saveData.solarOutput != null) STATE.solarOutput = saveData.solarOutput;
            if (saveData.isDaytime != null) STATE.isDaytime = saveData.isDaytime;
            if (saveData.solarHistory) STATE.solarHistory = saveData.solarHistory;
            if (saveData.windHistory) STATE.windHistory = saveData.windHistory;
            if (saveData.research) {
              STATE.research = saveData.research;
              // Re-apply unlocks from saved research
              for (const [id, node] of Object.entries(CONFIG.RESEARCH)) {
                if (STATE.research[id]) {
                  for (const key of node.unlocks) {
                    CONFIG.BUILDINGS[key].locked = false;
                  }
                }
              }
            }
            if (saveData.achievements) STATE.achievements = saveData.achievements;
            if (saveData.eventLog) STATE.eventLog = saveData.eventLog;
            if (saveData.activeEvent) STATE.activeEvent = saveData.activeEvent;
            if (saveData.lastEventCheck != null) STATE.lastEventCheck = saveData.lastEventCheck;
            rebuildIndexes();
            this.updateToolbarLocks();
            STATE.selectedBuilding = null;
            this.deselectBuilding();
            this.setInfo('Game loaded successfully.');
          } catch (err) {
            this.setInfo('Failed to load save file: ' + err.message);
          }
        };
        reader.readAsText(file);
      });
      input.click();
    });
  },

  getTownExclusionRadius() {
    return STATE.research.NOISE_REDUCTION
      ? CONFIG.TOWN_EXCLUSION_RADIUS_REDUCED
      : CONFIG.TOWN_EXCLUSION_RADIUS;
  },

  getStateBorderCells(border) {
    if (Array.isArray(border.cells) && border.cells.length) {
      return border.cells;
    }
    if (border.col != null) {
      const cells = [];
      for (let row = 0; row < CONFIG.GRID_ROWS; row++) {
        for (let c = 0; c < border.col; c++) {
          cells.push({ col: c, row });
        }
      }
      return cells;
    }
    return [];
  },

  getStateBorderForCell(col, row) {
    return (CONFIG.STATE_BORDERS || []).find(border => {
      const cells = this.getStateBorderCells(border);
      if (cells.length) {
        return cells.some(cell => cell.col === col && cell.row === row);
      }
      return col < border.col;
    });
  },

  getStateRestrictionMessage(col, row) {
    const stateBorder = this.getStateBorderForCell(col, row);
    if (!stateBorder || STATE.research[stateBorder.researchId]) return null;

    const researchLabel = CONFIG.RESEARCH[stateBorder.researchId]?.label || stateBorder.label;
    return `${stateBorder.label} is locked. Research "${researchLabel}" first.`;
  },

  handleBuild(col, row) {
    const kind = STATE.selectedBuildType;
    const def = CONFIG.BUILDINGS[kind];
    if (!def) return;

    if (def.locked) {
      this.setInfo(`${def.label} is locked! Research it first.`);
      return;
    }

    const restrictionMessage = this.getStateRestrictionMessage(col, row);
    if (restrictionMessage) {
      this.setInfo(restrictionMessage);
      return;
    }

    if (def.type === 'generator') {
      const radius = this.getTownExclusionRadius();
      const tooClose = STATE.buildings.find(b =>
        b.type === 'town' &&
        Math.hypot(b.col - col, b.row - row) <= radius
      );
      if (tooClose) {
        this.setInfo(`Too close to ${tooClose.name}! Generators must be ${radius}+ cells from towns.`);
        return;
      }
    }

    if (STATE.money < def.cost) {
      this.setInfo(`Not enough money! Need $${def.cost}, have $${Math.floor(STATE.money)}.`);
      return;
    }

    STATE.money -= def.cost;
    const newBuilding = {
      id: STATE.nextId++,
      kind: kind,
      type: def.type,
      col: col,
      row: row
    };
    STATE.buildings.push(newBuilding);
    STATE._buildingMap.set(newBuilding.id, newBuilding);

    this.setInfo(`Built ${def.label} at (${col}, ${row}). -$${def.cost}`);
    this.deselectBuilding();
  },

  handleWire(col, row) {
    const building = STATE.buildings.find(b => b.col === col && b.row === row);
    if (!building) {
      // Check if clicking near a tripped wire to repair it
      const world = { x: col * CONFIG.CELL_SIZE + CONFIG.CELL_SIZE / 2, y: row * CONFIG.CELL_SIZE + CONFIG.CELL_SIZE / 2 };
      const size = CONFIG.CELL_SIZE;
      let trippedWire = null;
      let bestDist = Infinity;
      for (const conn of STATE.connections) {
        if (!conn.tripped) continue;
        const from = getBuildingById(conn.fromId);
        const to = getBuildingById(conn.toId);
        if (!from || !to) continue;
        const x1 = from.col * size + size / 2;
        const y1 = from.row * size + size / 2;
        const x2 = to.col * size + size / 2;
        const y2 = to.row * size + size / 2;
        const dist = pointToSegmentDist(world.x, world.y, x1, y1, x2, y2);
        if (dist < bestDist) { bestDist = dist; trippedWire = conn; }
      }
      if (trippedWire && bestDist < size) {
        const repairCost = 25;
        if (STATE.money < repairCost) {
          this.setInfo(`Not enough money to repair! Need $${repairCost}.`);
          return;
        }
        STATE.money -= repairCost;
        trippedWire.tripped = false;
        trippedWire.trippedAt = null;
        const from = getBuildingById(trippedWire.fromId);
        const to = getBuildingById(trippedWire.toId);
        this.setInfo(`Repaired wire between ${from.name || from.kind} and ${to.name || to.kind}. -$${repairCost}`);
        addEvent(`Wire repaired: ${from.name || from.kind} ↔ ${to.name || to.kind}`);
        return;
      }
      this.setInfo('No building here. Click on a building to wire.');
      return;
    }

    const restrictedMessage = building.type === 'town'
      ? this.getStateRestrictionMessage(building.col, building.row)
      : null;
    if (restrictedMessage) {
      this.setInfo(`Cannot wire to ${building.name || building.kind}: ${restrictedMessage}`);
      return;
    }

    if (STATE.wireStart === null) {
      if (building.type === 'distributor') {
        STATE.wireStart = building.id;
        STATE.wireStartPort = null;
        this.showPortPrompt(building, (port) => {
          STATE.wireStartPort = port;
          this.setInfo(`Selected ${building.kind} (${port.toUpperCase()} port). Now click another building.`);
        });
      } else {
        STATE.wireStart = building.id;
        STATE.wireStartPort = null;
        this.setInfo(`Selected ${building.name || building.kind}. Now click another building to connect.`);
      }
    } else {
      if (STATE.wireStart === building.id) {
        STATE.wireStart = null;
        STATE.wireStartPort = null;
        this.hidePortPrompt();
        this.setInfo('Cancelled wire. Click a building to start again.');
        return;
      }

      const existingCount = STATE.connections.filter(c =>
        (c.fromId === STATE.wireStart && c.toId === building.id) ||
        (c.fromId === building.id && c.toId === STATE.wireStart)
      ).length;
      if (existingCount >= 3) {
        STATE.wireStart = null;
        STATE.wireStartPort = null;
        this.setInfo('Maximum 3 parallel wires between the same buildings!');
        return;
      }

      const from = getBuildingById(STATE.wireStart);
      const fromRestrictedMessage = from?.type === 'town'
        ? this.getStateRestrictionMessage(from.col, from.row)
        : null;
      if (fromRestrictedMessage) {
        this.setInfo(`Cannot wire from ${from.name || from.kind}: ${fromRestrictedMessage}`);
        STATE.wireStart = null;
        STATE.wireStartPort = null;
        this.hidePortPrompt();
        return;
      }

      const dist = manhattanDist(from, building);
      const wireCost = dist * CONFIG.WIRE_COST_PER_CELL;

      if (STATE.money < wireCost) {
        this.setInfo(`Not enough money for wire! Need $${wireCost}, have $${Math.floor(STATE.money)}.`);
        STATE.wireStart = null;
        STATE.wireStartPort = null;
        return;
      }

      const finishWire = (endPort) => {
        STATE.money -= wireCost;

        let fromPort = STATE.wireStartPort || null;
        let toPort = endPort || null;

        const newConn = {
          id: STATE.nextId++,
          fromId: STATE.wireStart,
          toId: building.id,
          fromPort: fromPort,
          toPort: toPort,
          voltage: 1,
          flow: 0,
          loss: 0
        };
        STATE.connections.push(newConn);
        STATE._connectionMap.set(newConn.id, newConn);

        this.setInfo(`Wired ${from.name || from.kind}${fromPort ? ' (' + fromPort + ')' : ''} to ${building.name || building.kind}${toPort ? ' (' + toPort + ')' : ''}. Distance: ${dist} cells, cost: $${wireCost}`);
        STATE.wireStart = null;
        STATE.wireStartPort = null;
        this.hidePortPrompt();
      };

      if (building.type === 'distributor') {
        this.showPortPrompt(building, (port) => {
          finishWire(port);
        });
      } else {
        finishWire(null);
      }
    }
  },

  showPortPrompt(building, callback) {
    this.hidePortPrompt();
    const panel = document.getElementById('info-panel');
    panel.innerHTML = `Connect to <strong>${building.kind}</strong> port:
      <button class="port-btn" data-port="in">IN (receives power)</button>
      <button class="port-btn" data-port="out">OUT (sends power)</button>
      <button class="port-btn port-cancel">Cancel</button>`;
    panel.querySelectorAll('.port-btn[data-port]').forEach(btn => {
      btn.addEventListener('click', () => {
        callback(btn.dataset.port);
        panel.textContent = '';
      });
    });
    panel.querySelector('.port-cancel').addEventListener('click', () => {
      STATE.wireStart = null;
      STATE.wireStartPort = null;
      this.hidePortPrompt();
      this.setInfo('Wire cancelled.');
    });
  },

  hidePortPrompt() {
    const panel = document.getElementById('info-panel');
    if (panel.querySelector('.port-btn')) {
      panel.textContent = '';
    }
  },

  handleCutWireAt(sx, sy) {
    const wire = this.findWireNearScreen(sx, sy);
    if (wire) {
      const from = getBuildingById(wire.fromId);
      const to = getBuildingById(wire.toId);
      STATE.connections = STATE.connections.filter(c => c.id !== wire.id);
      STATE._connectionMap.delete(wire.id);
      this.setInfo(`Removed wire between ${from.name || from.kind} and ${to.name || to.kind}.`);
    } else {
      this.setInfo('No wire nearby. Click closer to a wire to cut it.');
    }
  },

  handleDemolish(col, row) {
    const building = STATE.buildings.find(b => b.col === col && b.row === row);
    if (!building) {
      this.setInfo('Nothing to demolish here.');
      return;
    }
    if (building.type === 'town') {
      this.setInfo("Can't demolish towns!");
      return;
    }

    const def = CONFIG.BUILDINGS[building.kind];
    const refund = Math.floor((def ? def.cost : 0) * 0.5);
    STATE.money += refund;

    STATE.connections = STATE.connections.filter(
      c => c.fromId !== building.id && c.toId !== building.id
    );
    STATE.buildings = STATE.buildings.filter(b => b.id !== building.id);
    rebuildIndexes();

    this.setInfo(`Demolished ${building.kind}. Refund: $${refund}`);
  },

  findWireNearScreen(sx, sy) {
    const world = Renderer.screenToWorld(sx, sy);
    const size = CONFIG.CELL_SIZE;

    let closest = null;
    let closestDist = Infinity;

    for (const conn of STATE.connections) {
      const from = getBuildingById(conn.fromId);
      const to = getBuildingById(conn.toId);
      if (!from || !to) continue;

      const x1 = from.col * size + size / 2;
      const y1 = from.row * size + size / 2;
      const x2 = to.col * size + size / 2;
      const y2 = to.row * size + size / 2;

      const dist = pointToSegmentDist(world.x, world.y, x1, y1, x2, y2);
      if (dist < closestDist) {
        closestDist = dist;
        closest = conn;
      }
    }

    const threshold = 15 / Renderer.camera.zoom;
    return (closest && closestDist < threshold) ? closest : null;
  },

  showWireTooltip(conn, e) {
    const tooltip = document.getElementById('wire-tooltip');
    const from = getBuildingById(conn.fromId);
    const to = getBuildingById(conn.toId);
    if (!from || !to) return;

    const dist = manhattanDist(from, to);
    const voltageName = CONFIG.VOLTAGE_NAMES[conn.voltage] || 'None';
    const lossRate = CONFIG.LOSS_PER_CELL[conn.voltage] || CONFIG.LOSS_PER_CELL[1];
    const lossPerCell = (lossRate * 100).toFixed(1);
    const totalLossFraction = 1 - Math.pow(1 - lossRate, dist);
    const totalLossPercent = (totalLossFraction * 100).toFixed(1);
    const efficiency = (100 - totalLossFraction * 100).toFixed(1);

    const fromName = from.name || from.kind;
    const toName = to.name || to.kind;

    let effClass = 'tt-good';
    if (efficiency < 70) effClass = 'tt-bad';
    else if (efficiency < 90) effClass = 'tt-ok';

    const loadPct = conn.flow > 0 ? Math.floor(conn.flow / CONFIG.WIRE_BASE_CAPACITY * 100) : 0;
    const loadClass = loadPct > 100 ? 'tt-bad' : loadPct > 80 ? 'tt-ok' : 'tt-good';

    let flowInfo = '';
    if (conn.tripped) {
      flowInfo = `<div class="tt-row"><span class="tt-label">Status:</span><span class="tt-bad">TRIPPED — click to repair ($50)</span></div>`;
    } else if (conn.flow > 0) {
      const received = (conn.flow - conn.loss).toFixed(1);
      flowInfo = `
        <div class="tt-row"><span class="tt-label">Power In:</span><span class="tt-value">${conn.flow.toFixed(1)} MW</span></div>
        <div class="tt-row"><span class="tt-label">Power Out:</span><span class="tt-value">${received} MW</span></div>
        <div class="tt-row"><span class="tt-label">Power Lost:</span><span class="tt-bad">${conn.loss.toFixed(1)} MW</span></div>
      `;
    } else {
      flowInfo = `<div class="tt-row"><span class="tt-label">Status:</span><span class="tt-label">No flow</span></div>`;
    }

    tooltip.innerHTML = `
      <div class="tt-title">${fromName} → ${toName}</div>
      <div class="tt-row"><span class="tt-label">Length:</span><span class="tt-value">${dist} cells</span></div>
      <div class="tt-row"><span class="tt-label">Voltage:</span><span class="tt-value">${voltageName}</span></div>
      <div class="tt-row"><span class="tt-label">Capacity:</span><span class="${loadClass}">${conn.flow.toFixed(0)}/${CONFIG.WIRE_BASE_CAPACITY}MW (${loadPct}%)</span></div>
      <div class="tt-row"><span class="tt-label">Loss/cell:</span><span class="tt-value">${lossPerCell}%</span></div>
      <div class="tt-row"><span class="tt-label">Total Loss:</span><span class="${effClass}">${totalLossPercent}%</span></div>
      <div class="tt-row"><span class="tt-label">Efficiency:</span><span class="${effClass}">${efficiency}%</span></div>
      <hr style="border-color:#1a4a1a;margin:4px 0">
      ${flowInfo}
    `;

    // If tripped, allow repair by clicking tooltip area
    if (conn.tripped) {
      tooltip.style.pointerEvents = 'auto';
      tooltip.style.cursor = 'pointer';
      tooltip.onclick = () => {
        if (STATE.money >= 50) {
          STATE.money -= 50;
          conn.tripped = false;
          conn.overloaded = false;
          this.hideWireTooltip();
          this.setInfo('Wire repaired. -$50');
          addEvent('Wire repaired');
        } else {
          this.setInfo('Not enough money to repair! Need $50.');
        }
      };
    } else {
      tooltip.style.pointerEvents = 'none';
      tooltip.style.cursor = 'default';
      tooltip.onclick = null;
    }

    const rect = Renderer.canvas.getBoundingClientRect();
    const container = document.getElementById('canvas-container').getBoundingClientRect();
    let left = e.clientX - container.left + 12;
    let top = e.clientY - container.top + 12;

    tooltip.classList.remove('hidden');

    if (left + tooltip.offsetWidth > container.width) {
      left = e.clientX - container.left - tooltip.offsetWidth - 12;
    }
    if (top + tooltip.offsetHeight > container.height) {
      top = e.clientY - container.top - tooltip.offsetHeight - 12;
    }

    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  },

  hideWireTooltip() {
    document.getElementById('wire-tooltip').classList.add('hidden');
  },

  selectBuilding(building) {
    STATE.selectedBuilding = building.id;
    this.updateDetailPanel();
  },

  deselectBuilding() {
    STATE.selectedBuilding = null;
    const panel = document.getElementById('detail-panel');
    panel.classList.add('hidden');
    panel.innerHTML = '';
  },

  updateDetailPanel() {
    const panel = document.getElementById('detail-panel');
    if (!STATE.selectedBuilding) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      return;
    }

    const building = getBuildingById(STATE.selectedBuilding);
    if (!building) {
      this.deselectBuilding();
      return;
    }

    panel.classList.remove('hidden');
    const def = CONFIG.BUILDINGS[building.kind];

    let title = '';
    let stats = '';
    let desc = '';
    let upgrades = '';

    if (building.type === 'town') {
      title = building.name;
      const effectiveDemand = getEffectiveDemand(building);
      const pct = effectiveDemand > 0 ? Math.floor(building.delivered / effectiveDemand * 100) : 0;
      const demandLabel = STATE.isDaytime ? 'Peak (day)' : 'Off-peak (night)';

      // Compute transmission efficiency from connected wires
      const incomingConns = STATE.connections.filter(c =>
        !c.tripped && (c.toId === building.id || c.fromId === building.id) && c.flow > 0
      );
      let totalSent = 0;
      let totalReceived = 0;
      for (const c of incomingConns) {
        totalSent += c.flow;
        totalReceived += c.flow - c.loss;
      }
      const transEff = totalSent > 0 ? Math.floor(totalReceived / totalSent * 100) : 0;

      stats = `<span>Demand: ${effectiveDemand.toFixed(0)}MW (${demandLabel})</span>`
            + `<span>Base: ${building.demand}MW</span>`
            + `<span>Receiving: ${building.delivered.toFixed(0)}MW</span>`
            + `<span>Satisfied: ${pct}%</span>`;

      let effChart = '';
      if (incomingConns.length > 0) {
        const barWidth = Math.min(100, transEff);
        const barColor = transEff >= 90 ? '#33ff33' : transEff >= 70 ? '#ffaa00' : '#ff4444';
        effChart = `<div style="margin-top:6px;font-size:0.75rem;">`
          + `<span style="color:#1a8a1a;">Grid Efficiency:</span> `
          + `<span style="color:${barColor};">${transEff}%</span>`
          + ` (${totalReceived.toFixed(0)}MW received / ${totalSent.toFixed(0)}MW sent)`
          + `<div style="margin-top:3px;height:8px;background:#0a1a0a;border:1px solid #1a4a1a;border-radius:2px;overflow:hidden;">`
          + `<div style="width:${barWidth}%;height:100%;background:${barColor};"></div></div>`;
        for (const c of incomingConns) {
          const from = getBuildingById(c.fromId === building.id ? c.toId : c.fromId);
          const segEff = c.flow > 0 ? Math.floor((c.flow - c.loss) / c.flow * 100) : 0;
          const segColor = segEff >= 90 ? '#33ff33' : segEff >= 70 ? '#ffaa00' : '#ff4444';
          effChart += `<div style="font-size:0.65rem;margin-top:2px;color:#1a8a1a;">`
            + `${from ? (from.name || from.kind) : '?'}: `
            + `<span style="color:${segColor};">${segEff}% eff</span> `
            + `(${c.flow.toFixed(0)}MW → ${(c.flow - c.loss).toFixed(0)}MW)</div>`;
        }
        effChart += `</div>`;
      }

      const payRate = CONFIG.TOWN_PAY_PER_MW * (STATE.research.DEMAND_FORECAST ? 1.2 : 1);
      desc = `Requires ${CONFIG.VOLTAGE_NAMES[CONFIG.VOLTAGE_LEVELS.LOW]} input. Pays $${(building.delivered * payRate).toFixed(0)}/s.`
           + effChart;
    } else if (building.type === 'generator') {
      const baseOutput = def.output * (building.outputMult || 1);
      let currentOutput = baseOutput;
      let modifier = '';
      if (building.kind === 'SOLAR') {
        currentOutput = baseOutput * STATE.solarOutput;
        modifier = ` (${Math.floor(STATE.solarOutput * 100)}% solar)`;
      } else if (building.kind === 'WIND') {
        currentOutput = baseOutput * STATE.windFactor;
        modifier = ` (${Math.floor(STATE.windFactor * 100)}% wind)`;
      }
      const actualCost = getOperatingCost(building).toFixed(1);
      title = def.label;
      stats = `<span>Output: ${currentOutput.toFixed(0)}/${baseOutput.toFixed(0)}MW${modifier}</span>`
            + `<span>Cost: $${actualCost}/s${def.fuel ? ' (' + def.fuel + ')' : ''}</span>`
            + `<span>Voltage: ${CONFIG.VOLTAGE_NAMES[CONFIG.VOLTAGE_LEVELS.LOW]}</span>`;
      desc = def.fuel
        ? `Burns ${def.fuel} (market price). Cost fluctuates with fuel market.`
        : building.kind === 'SOLAR' ? 'Output varies with day/night cycle. Near zero at night.'
        : building.kind === 'WIND' ? 'Output varies randomly with wind speed.'
        : 'Generates steady power at low voltage.';
      upgrades = this.renderUpgrades(building, 'generator');
    } else if (building.type === 'substation') {
      const extra = building.extraVoltage || 0;
      const totalChange = def.voltageChange > 0 ? def.voltageChange + extra : def.voltageChange - extra;
      const actualCost = getOperatingCost(building).toFixed(1);
      title = def.label;
      stats = `<span>Voltage change: ${totalChange > 0 ? '+' : ''}${totalChange} level${Math.abs(totalChange) > 1 ? 's' : ''}</span>`
            + `<span>Cost: $${actualCost}/s</span>`;
      desc = building.kind === 'SUB_UP'
        ? 'Steps voltage up for lower transmission loss over distance.'
        : 'Steps voltage down. Towns require low voltage (120V) to accept power.';
      upgrades = this.renderUpgrades(building, 'substation');
    } else if (building.type === 'distributor') {
      const actualCost = getOperatingCost(building).toFixed(1);
      const inCount = building._inCount || 0;
      const outCount = building._outCount || 0;
      title = def.label;
      stats = `<span>Inputs: ${inCount}</span>`
            + `<span>Outputs: ${outCount}</span>`
            + `<span>Throughput: ${(building.throughput || 0).toFixed(0)}MW</span>`
            + `<span>Cost: $${actualCost}/s</span>`;
      desc = 'Collects power from IN ports and splits evenly across OUT ports. Passthrough — does not change voltage.';
      upgrades = this.renderUpgrades(building, 'distributor');
    } else if (building.type === 'battery') {
      const maxCap = def.capacity * (building.capacityMult || 1);
      const rate = CONFIG.BUILDINGS.BATTERY.chargeRate * (building.rateMult || 1);
      const stored = (building.stored || 0).toFixed(0);
      const actualCost = getOperatingCost(building).toFixed(1);
      const pct = maxCap > 0 ? Math.floor((building.stored || 0) / maxCap * 100) : 0;
      title = def.label;
      stats = `<span>Stored: ${stored}/${maxCap.toFixed(0)} MW·h (${pct}%)</span>`
            + `<span>Rate: ${rate.toFixed(0)} MW charge/discharge</span>`
            + `<span>Cost: $${actualCost}/s</span>`;
      desc = 'Charges from connected power sources when supply exceeds demand. Discharges to grid when generators cannot meet demand.';
      upgrades = this.renderUpgrades(building, 'battery');
    } else if (building.type === 'pole') {
      title = def.label;
      const connCount = STATE.connections.filter(c =>
        !c.tripped && (c.fromId === building.id || c.toId === building.id)
      ).length;
      stats = `<span>Connections: ${connCount}</span>`
            + `<span>Cost: free</span>`;
      desc = 'Relay point for routing wires. Passes power through without modification.';
    }

    panel.innerHTML = `
      <div class="detail-info">
        <div class="detail-title">${title}</div>
        <div class="detail-stats">${stats}</div>
        <div class="detail-desc">${desc}</div>
      </div>
      <div class="detail-upgrades">${upgrades}</div>
    `;

    panel.querySelectorAll('.upgrade-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.handleUpgrade(building, btn.dataset.upgradeId);
      });
    });
  },

  renderUpgrades(building, type) {
    const upgradeDefs = CONFIG.UPGRADES[type] || [];
    if (!building.upgrades) building.upgrades = {};

    return upgradeDefs.map(upg => {
      const level = building.upgrades[upg.id] || 0;
      const maxed = level >= upg.maxLevel;
      const cost = Math.floor(upg.cost * Math.pow(1.5, level));
      const canAfford = STATE.money >= cost;

      return `<button class="upgrade-btn" data-upgrade-id="${upg.id}" ${maxed || !canAfford ? 'disabled' : ''}>
        ${upg.label} (${level}/${upg.maxLevel})<br>
        <span class="cost">${maxed ? 'MAXED' : '$' + cost}</span><br>
        ${upg.desc}
      </button>`;
    }).join('');
  },

  handleUpgrade(building, upgradeId) {
    const type = building.type;
    const upgradeDefs = CONFIG.UPGRADES[type] || [];
    const upg = upgradeDefs.find(u => u.id === upgradeId);
    if (!upg) return;

    if (!building.upgrades) building.upgrades = {};
    const level = building.upgrades[upg.id] || 0;
    if (level >= upg.maxLevel) return;

    const cost = Math.floor(upg.cost * Math.pow(1.5, level));
    if (STATE.money < cost) {
      this.setInfo(`Not enough money! Need $${cost}.`);
      return;
    }

    STATE.money -= cost;
    building.upgrades[upg.id] = level + 1;
    upg.apply(building);

    this.setInfo(`Upgraded ${upg.label} to level ${level + 1}. -$${cost}`);
    this.updateDetailPanel();
  },

  updateToolbarLocks() {
    document.querySelectorAll('#build-panel .build-item').forEach(btn => {
      const kind = btn.dataset.build;
      const def = CONFIG.BUILDINGS[kind];
      if (def && def.locked) {
        btn.classList.add('locked');
        btn.title = 'Requires research to unlock';
      } else {
        btn.classList.remove('locked');
        btn.title = '';
      }
    });
  },


  clearModeButtons() {
    document.querySelectorAll('#toolbar button[data-mode]').forEach(b => b.classList.remove('active'));
  },

  setInfo(msg) {
    document.getElementById('info-panel').textContent = msg;
  },

  updateHUD() {
    document.getElementById('hud-money').textContent = `$${Math.floor(STATE.money).toLocaleString()}`;
    document.getElementById('hud-income').textContent = `$${STATE.income.toFixed(0)}`;
    document.getElementById('hud-costs').textContent = `$${STATE.costs.toFixed(0)}`;
    const net = STATE.income - STATE.costs;
    const netEl = document.getElementById('hud-net');
    netEl.textContent = `${net >= 0 ? '+' : ''}$${net.toFixed(0)}`;
    netEl.style.color = net >= 0 ? '#33ff33' : '#ff4444';

    const timeEl = document.getElementById('hud-time');
    timeEl.textContent = STATE.isDaytime ? 'DAY' : 'NIGHT';
    timeEl.style.color = STATE.isDaytime ? '#f1c40f' : '#6666aa';

    const solarEl = document.getElementById('hud-solar');
    const solarPct = Math.floor(STATE.solarOutput * 100);
    solarEl.textContent = `${solarPct}%`;
    solarEl.style.color = solarPct > 50 ? '#f1c40f' : '#666';

    const windEl = document.getElementById('hud-wind');
    const windPct = Math.floor(STATE.windFactor * 100);
    windEl.textContent = `${windPct}%`;
    windEl.style.color = windPct > 70 ? '#33ccff' : windPct > 40 ? '#ffaa00' : '#ff4444';

    // Event banner
    const banner = document.getElementById('event-banner');
    if (STATE.activeEvent) {
      banner.classList.remove('hidden');
      banner.innerHTML = `<span class="event-label">${STATE.activeEvent.label}</span> — ${STATE.activeEvent.desc}`
        + `<span class="event-timer">${STATE.activeEvent.ticksLeft}s remaining</span>`;
    } else {
      banner.classList.add('hidden');
    }

    // Throttle detail panel updates to every 500ms to avoid DOM thrashing
    const now = Date.now();
    if (STATE.selectedBuilding && (!this._lastDetailUpdate || now - this._lastDetailUpdate > 500)) {
      this._lastDetailUpdate = now;
      this.updateDetailPanel();
    }
  }
};
