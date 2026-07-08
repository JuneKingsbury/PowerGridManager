const STATE = {
  money: CONFIG.STARTING_MONEY,
  tick: 0,
  income: 0,
  costs: 0,
  buildings: [],
  connections: [],
  mode: 'pan',
  selectedBuildType: 'COAL',
  wireStart: null,
  wireStartPort: null,
  selectedBuilding: null,
  speed: 1,
  nextId: 1,
  paused: false,

  // Day/night
  timeOfDay: 0,
  isDaytime: true,
  solarOutput: 1.0,

  // Wind
  windFactor: 0.7,

  // Fuel market
  fuelPrices: {
    coal: CONFIG.FUELS.coal.basePrice,
    gas: CONFIG.FUELS.gas.basePrice
  },
  fuelHistory: {
    coal: [],
    gas: []
  },
  marketHistoryLength: 120,

  // Weather history (for graphs)
  solarHistory: [],
  windHistory: [],
  weatherHistoryLength: 120,

  // Research: keys are research node IDs, value = true when completed
  research: {},

  // Achievements: set of completed achievement IDs
  achievements: {},

  // Grid events (capped at 20 entries)
  eventLog: [],

  // Random event system
  activeEvent: null,        // { id, label, desc, ticksLeft, effect, affectedId? }
  lastEventCheck: 0,

  // Lookup indexes — rebuilt by rebuildIndexes()
  _buildingMap: new Map(),
  _connectionMap: new Map()
};

// Rebuild O(1) lookup maps after any mutation to buildings/connections
function rebuildIndexes() {
  STATE._buildingMap.clear();
  for (const b of STATE.buildings) {
    STATE._buildingMap.set(b.id, b);
  }
  STATE._connectionMap.clear();
  for (const c of STATE.connections) {
    STATE._connectionMap.set(c.id, c);
  }
}

function initTowns() {
  for (const town of CONFIG.TOWNS) {
    STATE.buildings.push({
      id: STATE.nextId++,
      kind: 'TOWN',
      type: 'town',
      col: town.col,
      row: town.row,
      name: town.name,
      demand: town.demand,
      delivered: 0
    });
  }
  rebuildIndexes();
}
