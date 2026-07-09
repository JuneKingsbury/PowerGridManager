function simulatePowerFlow() {
  updateTimeOfDay();
  updateWind();
  updateFuelMarket();
  updateRandomEvent();

  for (const b of STATE.buildings) {
    if (b.type === 'town') b.delivered = 0;
    if (b.type === 'distributor') {
      b.throughput = 0;
      b._inCount = 0;
      b._outCount = 0;
    }
  }
  // Cache distributor port counts for renderer (avoids per-frame connection scan)
  for (const c of STATE.connections) {
    const from = getBuildingById(c.fromId);
    const to = getBuildingById(c.toId);
    if (from && from.type === 'distributor') {
      if (c.fromPort === 'in') from._inCount++;
      else if (c.fromPort === 'out') from._outCount++;
    }
    if (to && to.type === 'distributor') {
      if (c.toPort === 'in') to._inCount++;
      else if (c.toPort === 'out') to._outCount++;
    }
  }
  for (const c of STATE.connections) {
    c.flow = 0;
    c.loss = 0;
    c.voltage = 1;
    c.overloaded = false;
    c.startEff = 1;
    c.endEff = 1;
    c.flowDirection = 0;
  }

  const adj = buildAdjacency();
  const generators = STATE.buildings.filter(b => b.type === 'generator');

  for (const gen of generators) {
    propagateFromGenerator(gen, adj);
  }

  // Battery discharge phase: batteries with stored energy act as generators
  const batteries = STATE.buildings.filter(b => b.type === 'battery' && (b.stored || 0) > 0);
  for (const bat of batteries) {
    const rate = CONFIG.BUILDINGS.BATTERY.dischargeRate * (bat.rateMult || 1);
    const available = Math.min(bat.stored || 0, rate);
    if (available > 0.1) {
      propagateFromBattery(bat, adj, available);
    }
  }

  // Battery charge phase: batteries absorb excess (simplified — charge if connected to powered node)
  chargeBatteries(adj);

  // Check wire overloads
  checkOverloads();

  let income = 0;
  let costs = 0;
  const payRate = CONFIG.TOWN_PAY_PER_MW * (STATE.research.DEMAND_FORECAST ? 1.2 : 1);

  for (const b of STATE.buildings) {
    if (b.type === 'town') {
      income += b.delivered * payRate;
    } else {
      costs += getOperatingCost(b);
    }
  }

  STATE.income = income;
  STATE.costs = costs;
  STATE.money += income - costs;

  checkAchievements();
}

// Effective demand varies by time of day and events
function getEffectiveDemand(town) {
  const mult = STATE.isDaytime ? CONFIG.DEMAND_DAY_MULT : CONFIG.DEMAND_NIGHT_MULT;
  const eventMult = getActiveEventEffect('demandMult') || 1;
  return town.demand * mult * eventMult;
}

// Check and award achievements
function checkAchievements() {
  for (const ach of CONFIG.ACHIEVEMENTS) {
    if (STATE.achievements[ach.id]) continue;
    if (ach.check(STATE)) {
      STATE.achievements[ach.id] = true;
      STATE.money += ach.reward;
      addEvent(`Achievement: ${ach.label}! +$${ach.reward}`);
    }
  }
}

// --- Random Events ---
function updateRandomEvent() {
  // Tick down active event
  if (STATE.activeEvent) {
    STATE.activeEvent.ticksLeft--;

    // Storm: chance to trip a random wire each tick
    if (STATE.activeEvent.effect.tripChance) {
      for (const c of STATE.connections) {
        if (!c.tripped && c.flow > 0 && Math.random() < STATE.activeEvent.effect.tripChance) {
          c.tripped = true;
          c.trippedAt = STATE.tick;
          addEvent('Storm tripped a wire!');
          break;
        }
      }
    }

    if (STATE.activeEvent.ticksLeft <= 0) {
      // Restore offline generator
      if (STATE.activeEvent.effect.generatorOffline && STATE.activeEvent.affectedId) {
        const gen = getBuildingById(STATE.activeEvent.affectedId);
        if (gen) gen._offline = false;
      }
      addEvent(`Event ended: ${STATE.activeEvent.label}`);
      STATE.activeEvent = null;
    }
    return;
  }

  // Check if it's time to roll for a new event
  if (STATE.tick - STATE.lastEventCheck < CONFIG.EVENT_CHECK_INTERVAL) return;
  STATE.lastEventCheck = STATE.tick;

  if (Math.random() > CONFIG.EVENT_CHANCE) return;

  // Pick a random event
  const eventDef = CONFIG.EVENTS[Math.floor(Math.random() * CONFIG.EVENTS.length)];
  STATE.activeEvent = {
    id: eventDef.id,
    label: eventDef.label,
    desc: eventDef.desc,
    ticksLeft: eventDef.duration,
    effect: { ...eventDef.effect },
    affectedId: null
  };

  // Apply one-time effects
  if (eventDef.effect.cashBonus) {
    STATE.money += eventDef.effect.cashBonus;
  }

  // Equipment failure: pick a random active generator to disable
  if (eventDef.effect.generatorOffline) {
    const generators = STATE.buildings.filter(b => b.type === 'generator' && !b._offline);
    if (generators.length > 0) {
      const target = generators[Math.floor(Math.random() * generators.length)];
      target._offline = true;
      STATE.activeEvent.affectedId = target.id;
      addEvent(`${eventDef.label}: ${target.kind} at (${target.col},${target.row}) went offline!`);
    } else {
      STATE.activeEvent = null;
      return;
    }
  } else {
    addEvent(`Event: ${eventDef.label} — ${eventDef.desc}`);
  }
}

function getActiveEventEffect(key) {
  if (!STATE.activeEvent || !STATE.activeEvent.effect) return null;
  return STATE.activeEvent.effect[key] || null;
}

// --- Time of Day ---
function updateTimeOfDay() {
  STATE.timeOfDay = STATE.tick % CONFIG.DAY_LENGTH;
  const t = STATE.timeOfDay;

  if (t >= CONFIG.SUNRISE && t <= CONFIG.SUNSET) {
    STATE.isDaytime = true;
    const dayProgress = (t - CONFIG.SUNRISE) / (CONFIG.SUNSET - CONFIG.SUNRISE);
    STATE.solarOutput = Math.sin(dayProgress * Math.PI);
  } else {
    STATE.isDaytime = false;
    STATE.solarOutput = 0.05;
  }
}

// --- Wind ---
function updateWind() {
  const change = (Math.random() - 0.5) * CONFIG.WIND_CHANGE_RATE * 2;
  STATE.windFactor = Math.max(CONFIG.WIND_MIN, Math.min(CONFIG.WIND_MAX, STATE.windFactor + change));

  // Record weather history for graphs
  STATE.solarHistory.push(STATE.solarOutput);
  if (STATE.solarHistory.length > STATE.weatherHistoryLength) STATE.solarHistory.shift();
  STATE.windHistory.push(STATE.windFactor);
  if (STATE.windHistory.length > STATE.weatherHistoryLength) STATE.windHistory.shift();
}

// --- Fuel Market ---
function updateFuelMarket() {
  for (const [fuel, cfg] of Object.entries(CONFIG.FUELS)) {
    const drift = (Math.random() - 0.5) * cfg.volatility * 2;
    const meanRevert = (cfg.basePrice - STATE.fuelPrices[fuel]) * 0.02;
    STATE.fuelPrices[fuel] = Math.max(cfg.basePrice * 0.3, STATE.fuelPrices[fuel] + drift + meanRevert);

    STATE.fuelHistory[fuel].push(STATE.fuelPrices[fuel]);
    if (STATE.fuelHistory[fuel].length > STATE.marketHistoryLength) {
      STATE.fuelHistory[fuel].shift();
    }
  }
}

// --- Generator output with solar/wind modifiers and events ---
function getGeneratorOutput(gen) {
  if (gen._offline) return 0;

  const def = CONFIG.BUILDINGS[gen.kind];
  let output = def.output * (gen.outputMult || 1);

  if (gen.kind === 'SOLAR') {
    output *= STATE.solarOutput;
  } else if (gen.kind === 'WIND') {
    const windEventMult = getActiveEventEffect('windMult') || 1;
    output *= STATE.windFactor * windEventMult;
  }

  return output;
}

// --- Wire Overloads ---
function checkOverloads() {
  for (const c of STATE.connections) {
    if (c.flow > CONFIG.WIRE_BASE_CAPACITY) {
      c.overloaded = true;
      // 5% chance per tick of tripping when overloaded
      if (Math.random() < 0.05) {
        c.tripped = true;
        c.trippedAt = STATE.tick;
        addEvent(`Wire tripped! Overloaded at ${c.flow.toFixed(0)}/${CONFIG.WIRE_BASE_CAPACITY}MW`);
      }
    }
  }
}

function addEvent(msg) {
  STATE.eventLog.unshift({ tick: STATE.tick, msg });
  if (STATE.eventLog.length > 20) STATE.eventLog.pop();
}

// --- Battery Charging ---
// Batteries absorb a fraction of power flowing through connected wires
function chargeBatteries(adj) {
  for (const bat of STATE.buildings.filter(b => b.type === 'battery')) {
    const def = CONFIG.BUILDINGS.BATTERY;
    const maxCap = def.capacity * (bat.capacityMult || 1);
    const rate = def.chargeRate * (bat.rateMult || 1);
    if ((bat.stored || 0) >= maxCap) continue;

    // Sum flow on all connections touching this battery
    let incoming = 0;
    for (const conn of STATE.connections) {
      if (conn.tripped) continue;
      if ((conn.fromId === bat.id || conn.toId === bat.id) && conn.flow > 0) {
        incoming += conn.flow - conn.loss;
      }
    }

    if (incoming > 0) {
      const chargeAmount = Math.min(rate, maxCap - (bat.stored || 0), incoming * 0.3);
      bat.stored = (bat.stored || 0) + chargeAmount;
    }
  }
}

// --- Adjacency ---
// Builds directed graph respecting distributor port labels.
// Each node gets `outgoing` (edges power can flow along) and
// `distOutputs` (output-only edges for distributors to split power).
function buildAdjacency() {
  const adj = {};
  for (const b of STATE.buildings) {
    adj[b.id] = { outgoing: [], distOutputs: [] };
  }
  for (const c of STATE.connections) {
    if (c.tripped) continue;

    const fromBuilding = getBuildingById(c.fromId);
    const toBuilding = getBuildingById(c.toId);

    if (fromBuilding && fromBuilding.type === 'distributor') {
      if (c.fromPort === 'out') {
        adj[c.fromId].outgoing.push({ connId: c.id, neighborId: c.toId });
        adj[c.fromId].distOutputs.push({ connId: c.id, neighborId: c.toId });
      } else if (c.fromPort === 'in') {
        adj[c.toId].outgoing.push({ connId: c.id, neighborId: c.fromId });
      }
    } else if (toBuilding && toBuilding.type === 'distributor') {
      if (c.toPort === 'in') {
        adj[c.fromId].outgoing.push({ connId: c.id, neighborId: c.toId });
      } else if (c.toPort === 'out') {
        adj[c.toId].outgoing.push({ connId: c.id, neighborId: c.fromId });
        adj[c.toId].distOutputs.push({ connId: c.id, neighborId: c.fromId });
      }
    } else {
      adj[c.fromId].outgoing.push({ connId: c.id, neighborId: c.toId });
      adj[c.toId].outgoing.push({ connId: c.id, neighborId: c.fromId });
    }
  }
  return adj;
}

// --- Propagation ---
// Shared BFS launcher for any power source (generator or battery)
function propagateFromSource(sourceId, energy, adj) {
  if (energy <= 0.1) return 0;

  const visited = new Set();
  const queue = [];
  const distributorInputs = {};

  queue.push({ buildingId: sourceId, energy, voltage: CONFIG.VOLTAGE_LEVELS.LOW, efficiency: 1.0 });
  visited.add(sourceId);

  return processQueue(queue, visited, adj, distributorInputs);
}

function propagateFromGenerator(gen, adj) {
  const energy = getGeneratorOutput(gen);
  propagateFromSource(gen.id, energy, adj);
}

function propagateFromBattery(bat, adj, energy) {
  const delivered = propagateFromSource(bat.id, energy, adj);
  bat.stored = Math.max(0, (bat.stored || 0) - delivered);
}

function processQueue(queue, visited, adj, distributorInputs) {
  let totalDelivered = 0;

  while (queue.length > 0) {
    const { buildingId, energy, voltage, efficiency } = queue.shift();
    if (energy <= 0.1) continue;

    const building = getBuildingById(buildingId);
    if (!building) continue;

    // Substations shift voltage level
    let currentVoltage = voltage;
    if (building.type === 'substation') {
      const bdef = CONFIG.BUILDINGS[building.kind];
      const extra = building.extraVoltage || 0;
      const totalChange = bdef.voltageChange > 0
        ? bdef.voltageChange + extra
        : bdef.voltageChange - extra;
      currentVoltage = Math.max(1, Math.min(4, voltage + totalChange));
    }

    // Towns are sinks — absorb power if voltage is correct
    if (building.type === 'town') {
      if (currentVoltage === CONFIG.VOLTAGE_LEVELS.LOW) {
        const effectiveDemand = getEffectiveDemand(building);
        const canAccept = effectiveDemand - building.delivered;
        const delivered = Math.min(energy, canAccept);
        building.delivered += delivered;
        totalDelivered += delivered;
      }
      continue;
    }

    // Distributors collect inputs and split evenly across outputs
    if (building.type === 'distributor') {
      if (!distributorInputs[buildingId]) distributorInputs[buildingId] = { energy: 0, voltage: currentVoltage };
      distributorInputs[buildingId].energy += energy;
      distributorInputs[buildingId].voltage = currentVoltage;
      building.throughput = (building.throughput || 0) + energy;

      const outputs = (adj[buildingId] || { distOutputs: [] }).distOutputs;
      const unvisitedOutputs = outputs.filter(o => !visited.has(o.neighborId));
      if (unvisitedOutputs.length === 0) continue;

      const energyPerOutput = distributorInputs[buildingId].energy / unvisitedOutputs.length;
      sendAlongEdges(unvisitedOutputs, energyPerOutput, currentVoltage, building, visited, queue, efficiency);
      continue;
    }

    // Batteries are handled separately (charge/discharge phases)
    if (building.type === 'battery') continue;

    // Default: split evenly among unvisited neighbors (deduplicate for parallel wires)
    const neighbors = (adj[buildingId] || { outgoing: [] }).outgoing;
    const unvisited = neighbors.filter(n => !visited.has(n.neighborId));
    if (unvisited.length === 0) continue;

    // Group parallel wires to same neighbor — split energy across unique destinations
    const byNeighbor = {};
    for (const edge of unvisited) {
      if (!byNeighbor[edge.neighborId]) byNeighbor[edge.neighborId] = [];
      byNeighbor[edge.neighborId].push(edge);
    }
    const uniqueDestinations = Object.keys(byNeighbor).length;
    const energyPerDest = energy / uniqueDestinations;

    for (const nId of Object.keys(byNeighbor)) {
      const parallelEdges = byNeighbor[nId];
      const energyPerWire = energyPerDest / parallelEdges.length;
      sendAlongParallelEdges(parallelEdges, energyPerWire, currentVoltage, building, visited, queue, efficiency);
    }
  }

  return totalDelivered;
}

// Handle parallel wires to the same neighbor — records flow on each, enqueues once
function sendAlongParallelEdges(edges, energyPerWire, voltage, fromBuilding, visited, queue, startEfficiency) {
  const lossRate = getEffectiveLossRate(voltage);
  const neighborId = edges[0].neighborId;
  const neighbor = getBuildingById(neighborId);
  if (!neighbor) return;

  visited.add(neighborId);
  const dist = manhattanDist(fromBuilding, neighbor);
  const segmentEff = Math.pow(1 - lossRate, dist);
  const endEfficiency = startEfficiency * segmentEff;

  let totalReceived = 0;
  for (const { connId } of edges) {
    const received = energyPerWire * segmentEff;
    const lost = energyPerWire - received;
    totalReceived += received;

    const conn = getConnectionById(connId);
    if (conn) {
      conn.flow += energyPerWire;
      conn.loss += lost;
      conn.voltage = voltage;
      conn.startEff = startEfficiency;
      conn.endEff = endEfficiency;
      conn.flowDirection = fromBuilding.id === conn.fromId && neighborId === conn.toId ? 1 : fromBuilding.id === conn.toId && neighborId === conn.fromId ? -1 : conn.flowDirection;
    }
  }

  queue.push({ buildingId: neighborId, energy: totalReceived, voltage, efficiency: endEfficiency });
}

// Apply transmission loss and enqueue neighbors
function sendAlongEdges(edges, energyPer, voltage, fromBuilding, visited, queue, startEfficiency) {
  const lossRate = getEffectiveLossRate(voltage);

  for (const { connId, neighborId } of edges) {
    visited.add(neighborId);
    const neighbor = getBuildingById(neighborId);
    if (!neighbor) continue;

    const dist = manhattanDist(fromBuilding, neighbor);
    const segmentEff = Math.pow(1 - lossRate, dist);
    const received = energyPer * segmentEff;
    const lost = energyPer - received;
    const endEfficiency = startEfficiency * segmentEff;

    const conn = getConnectionById(connId);
    if (conn) {
      conn.flow += energyPer;
      conn.loss += lost;
      conn.voltage = voltage;
      conn.startEff = startEfficiency;
      conn.endEff = endEfficiency;
      conn.flowDirection = fromBuilding.id === conn.fromId && neighborId === conn.toId ? 1 : fromBuilding.id === conn.toId && neighborId === conn.fromId ? -1 : conn.flowDirection;
    }

    queue.push({ buildingId: neighborId, energy: received, voltage, efficiency: endEfficiency });
  }
}

// Loss rate per cell, accounting for research bonuses
function getEffectiveLossRate(voltage) {
  const base = CONFIG.LOSS_PER_CELL[voltage] || 0.08;
  return STATE.research.LOSS_REDUCTION ? base * 0.75 : base;
}

// --- Utilities ---
function getBuildingById(id) {
  return STATE._buildingMap.get(id);
}

function getConnectionById(id) {
  return STATE._connectionMap.get(id);
}

function manhattanDist(a, b) {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

// Buildings only cost money when connected to the grid
function isConnected(building) {
  return STATE.connections.some(c =>
    !c.tripped && (c.fromId === building.id || c.toId === building.id)
  );
}

// Shared operating cost calculation used by simulation and UI
function getOperatingCost(building) {
  const def = CONFIG.BUILDINGS[building.kind];
  if (!def) return 0;
  if (!isConnected(building)) return 0;
  const costMult = Math.max(0.1, building.costMult || 1);
  const eventCostMult = getActiveEventEffect('costMult') || 1;
  if (building.type === 'generator' && def.fuel) {
    const fuelEventMult = getActiveEventEffect('fuelMult') || 1;
    return STATE.fuelPrices[def.fuel] * costMult * eventCostMult * fuelEventMult;
  }
  return def.opCost * costMult * eventCostMult;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}
