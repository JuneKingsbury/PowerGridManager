const makeRectCells = (col, row, width, height) => {
  const cells = [];
  for (let r = row; r < row + height; r++) {
    for (let c = col; c < col + width; c++) {
      cells.push({ col: c, row: r });
    }
  }
  return cells;
};

const makeCellList = (cells) => cells.map(([col, row]) => ({ col, row }));

const CONFIG = {
  GRID_COLS: 64,
  GRID_ROWS: 64,
  CELL_SIZE: 40,
  TICK_MS: 1000,

  VOLTAGE_LEVELS: { LOW: 1, MEDIUM: 2, HIGH: 3, EXTRA_HIGH: 4 },

  VOLTAGE_NAMES: { 1: '120V', 2: '13.8kV', 3: '115kV', 4: '345kV' },

  VOLTAGE_COLORS: { 1: '#ff4444', 2: '#ffaa00', 3: '#33ff33', 4: '#33ccff' },

  LOSS_PER_CELL: { 1: 0.08, 2: 0.03, 3: 0.01, 4: 0.004 },

  // Day/night cycle: 60 ticks = 1 full day
  DAY_LENGTH: 60,
  SUNRISE: 10,   // tick 10 = sunrise
  SUNSET: 45,    // tick 45 = sunset

  // Wire capacity
  WIRE_BASE_CAPACITY: 80, // MW per wire

  BUILDINGS: {
    COAL:     { type: 'generator', cost: 500, opCost: 10, output: 100, label: 'Coal Plant', color: '#2c3e50', fuel: 'coal', locked: false },
    SOLAR:    { type: 'generator', cost: 300, opCost: 2,  output: 30,  label: 'Solar Farm', color: '#f1c40f', fuel: null, locked: true },
    WIND:     { type: 'generator', cost: 400, opCost: 3,  output: 50,  label: 'Wind Farm', color: '#ecf0f1', fuel: null, locked: true },
    HYDRO:    { type: 'generator', cost: 800, opCost: 1,  output: 80,  label: 'Hydro Dam', color: '#3498db', fuel: null, locked: true },
    GAS:      { type: 'generator', cost: 600, opCost: 8,  output: 70,  label: 'Gas Plant', color: '#e67e22', fuel: 'gas', locked: true },
    SUB_UP:   { type: 'substation', cost: 200, opCost: 5, voltageChange: +1, label: 'Step-Up Sub', color: '#9b59b6', locked: true },
    SUB_DOWN: { type: 'substation', cost: 200, opCost: 5, voltageChange: -1, label: 'Step-Down Sub', color: '#8e44ad', locked: true },
    DISTRIBUTOR: { type: 'distributor', cost: 150, opCost: 2, label: 'Distributor', color: '#16a085', locked: true },
    BATTERY:  { type: 'battery', cost: 700, opCost: 1, capacity: 200, chargeRate: 40, dischargeRate: 40, label: 'Battery Storage', color: '#f39c12', locked: true },
    POLE:     { type: 'pole', cost: 50, opCost: 0, label: 'Power Pole', color: '#888888', locked: false },
    LIMITER:  { type: 'limiter', cost: 100, opCost: 0, label: 'Power Limiter', color: '#efd06c', locked: true }
  },

  TOWNS: [
    { name: 'Burlington',  col: 1,  row: 2,  demand: 30 },
    { name: 'Rutland',  col: 2,  row: 8,  demand: 25 },
    { name: 'Brattleboro',  col: 4,  row: 13,  demand: 20 },
    { name: 'St. Johnsbury',  col: 7,  row: 3,  demand: 20 },
    { name: 'Middlebury',  col: 1,  row: 5,  demand: 15 },
    { name: 'Newport',  col: 6,  row: 1,  demand: 15 }
  ],

  // State borders can be defined as a set of cells so they can be shaped roughly
  // like real regions while still working with the grid-based map.
  STATE_BORDERS: [
    {
      id: 'VERMONT',
      label: 'Vermont',
      labelX: 0.25,
      labelY: 1.5,
      researchId: 'VERMONT_MANAGEMENT_LICENSE',
      cells: [
        ...makeRectCells(1, 1, 5, 15),
        ...makeRectCells(6, 1, 3, 5),
        ...makeRectCells(9, 1, 1, 4),
        ...makeRectCells(6, 6, 2, 2),
        ...makeRectCells(6, 8, 1, 3),
        ...makeRectCells(0, 1, 1, 9)
      ]
    },
    {
      id: 'NEW_HAMPSHIRE',
      label: 'New Hampshire',
      labelX: 10.25,
      labelY: 1.5,
      researchId: 'NEW_HAMPSHIRE_MANAGEMENT_LICENSE',
      cells: [
        ...makeRectCells(10, 1, 3, 4),
        ...makeRectCells(9, 5, 4, 1),
        ...makeRectCells(8, 6, 5, 2),
        ...makeRectCells(7, 8, 6, 3),
        ...makeRectCells(6, 11, 7, 5),
        ...makeRectCells(13, 12, 1, 4),
        ...makeRectCells(14, 13, 1, 2)
      ]
    },
    {
      id: 'MASSACHUSETTS',
      label: 'Massachusetts',
      labelX: 1.25,
      labelY: 16.5,
      researchId: 'MASSACHUSETTS_MANAGEMENT_LICENSE',
      cells: [
        ...makeRectCells(1, 16, 12, 7),
        ...makeRectCells(0, 19, 1, 4),
        ...makeRectCells(13, 16, 1, 3),
        ...makeRectCells(14, 15, 1, 3),
        ...makeRectCells(15, 16, 1, 1),
        ...makeRectCells(13, 21, 2, 4),
        ...makeRectCells(15, 22, 1, 2),
        ...makeRectCells(16, 23, 1, 2),
        ...makeRectCells(17, 23, 2, 1),
        ...makeRectCells(18, 21, 1, 2),
        ...makeRectCells(17, 20, 1, 1)
      ]
    }
  ],

  STARTING_MONEY: 2000,
  TOWN_PAY_PER_MW: 2,
  WIRE_COST_PER_CELL: 10,

  // Fuel market
  FUELS: {
    coal: { basePrice: 10, volatility: 0.15, label: 'Coal', color: '#555' },
    gas:  { basePrice: 8,  volatility: 0.25, label: 'Nat. Gas', color: '#e67e22' }
  },

  // Wind variability
  WIND_MIN: 0.2,
  WIND_MAX: 1.3,
  WIND_CHANGE_RATE: 0.1,

  // Town exclusion zone: generators cannot be placed within this radius (in cells)
  TOWN_EXCLUSION_RADIUS: 3,
  TOWN_EXCLUSION_RADIUS_REDUCED: 2,

  // Random events
  EVENT_CHECK_INTERVAL: 15,   // ticks between event roll attempts
  EVENT_CHANCE: 0.3,          // probability of event firing per check
  EVENTS: [
    {
      id: 'heat_wave',
      label: 'Heat Wave',
      desc: 'Extreme temperatures increase town demand by 50%.',
      duration: 12,
      effect: { demandMult: 1.5 }
    },
    {
      id: 'storm',
      label: 'Storm',
      desc: 'High winds boost wind output but risk tripping wires.',
      duration: 8,
      effect: { windMult: 1.8, tripChance: 0.03 }
    },
    {
      id: 'fuel_shortage',
      label: 'Fuel Shortage',
      desc: 'Supply disruption doubles coal and gas prices.',
      duration: 10,
      effect: { fuelMult: 2.0 }
    },
    {
      id: 'equipment_failure',
      label: 'Equipment Failure',
      desc: 'A random generator goes offline.',
      duration: 8,
      effect: { generatorOffline: true }
    },
    {
      id: 'calm_winds',
      label: 'Calm Winds',
      desc: 'Wind drops to near zero.',
      duration: 10,
      effect: { windMult: 0.1 }
    },
    {
      id: 'government_subsidy',
      label: 'Government Subsidy',
      desc: 'Federal grant — receive $500 bonus and reduced operating costs.',
      duration: 10,
      effect: { cashBonus: 500, costMult: 0.5 }
    }
  ],

  // Day demand: towns use more power during the day
  DEMAND_DAY_MULT: 1.4,
  DEMAND_NIGHT_MULT: 0.7,

  // Research tree: nodes unlock buildings and bonuses
  RESEARCH: {
    GAS_POWER: {
      label: 'Gas Turbines',
      desc: 'Unlock natural gas generators — fast-ramping but fuel-dependent.',
      cost: 800,
      requires: [],
      unlocks: ['GAS']
    },
    SOLAR_POWER: {
      label: 'Photovoltaics',
      desc: 'Unlock solar farms — free fuel but day-only.',
      cost: 600,
      requires: [],
      unlocks: ['SOLAR']
    },
    WIND_POWER: {
      label: 'Wind Turbines',
      desc: 'Unlock wind farms — variable but no fuel cost.',
      cost: 700,
      requires: [],
      unlocks: ['WIND']
    },
    HYDRO_POWER: {
      label: 'Hydroelectric',
      desc: 'Unlock hydro dams — steady and cheap but expensive to build.',
      cost: 1500,
      requires: ['WIND_POWER'],
      unlocks: ['HYDRO']
    },
    FLOW_LIMITING: {
      label: 'Flow Limiting',
      desc: 'Unlock power limiters to prevent overloading of transmission lines.',
      cost: 300,
      requires: [],
      unlocks: ['LIMITER']
    },
    BATTERY_TECH: {
      label: 'Energy Storage',
      desc: 'Unlock battery installations for storing surplus power.',
      cost: 1200,
      requires: ['SOLAR_POWER'],
      unlocks: ['BATTERY']
    },
    HV_TRANSMISSION: {
      label: 'High Voltage Lines',
      desc: 'Unlock step-up/step-down substations for efficient long-distance transmission.',
      cost: 500,
      requires: [],
      unlocks: ['SUB_UP', 'SUB_DOWN']
    },
    GRID_DISTRIBUTION: {
      label: 'Grid Distribution',
      desc: 'Unlock power distributors to split output across multiple paths.',
      cost: 400,
      requires: ['HV_TRANSMISSION'],
      unlocks: ['DISTRIBUTOR']
    },
    VERMONT_MANAGEMENT_LICENSE: {
      label: 'Vermont Management License',
      desc: 'Unlock Vermont for new construction.',
      cost: 0,
      requires: [],
      unlocks: []
    },
    NEW_HAMPSHIRE_MANAGEMENT_LICENSE: {
      label: 'New Hampshire Management License',
      desc: 'Unlock New Hampshire for new construction.',
      cost: 2000,
      requires: ['GRID_DISTRIBUTION'],
      unlocks: []
    },
    MASSACHUSETTS_MANAGEMENT_LICENSE: {
      label: 'Massachusetts Management License',
      desc: 'Unlock Massachusetts for new construction.',
      cost: 10000,
      requires: ['NEW_HAMPSHIRE_MANAGEMENT_LICENSE'],
      unlocks: []
    },
    LOSS_REDUCTION: {
      label: 'Superconductors',
      desc: 'Reduce all transmission losses by 25%.',
      cost: 2000,
      requires: ['HV_TRANSMISSION'],
      unlocks: [],
      effect: 'lossReduction'
    },
    DEMAND_FORECAST: {
      label: 'Demand Forecasting',
      desc: 'Towns pay 20% more for delivered power (better service matching).',
      cost: 1800,
      requires: ['GRID_DISTRIBUTION'],
      unlocks: [],
      effect: 'demandBonus'
    },
    NOISE_REDUCTION: {
      label: 'Noise Reduction',
      desc: 'Quieter generators allow building closer to towns (exclusion zone shrinks).',
      cost: 1000,
      requires: ['GAS_POWER'],
      unlocks: [],
      effect: 'noiseReduction'
    }
  },

  // Achievements: milestones that reward cash bonuses
  ACHIEVEMENTS: [
    { id: 'first_power', label: 'First Light', desc: 'Deliver power to any town', reward: 200, check: (s) => s.buildings.some(b => b.type === 'town' && b.delivered > 0) },
    { id: 'all_towns', label: 'Full Coverage', desc: 'Power all towns simultaneously', reward: 1000, check: (s) => s.buildings.filter(b => b.type === 'town').every(b => b.delivered >= b.demand * (s.isDaytime ? CONFIG.DEMAND_DAY_MULT : CONFIG.DEMAND_NIGHT_MULT)) },
    { id: 'night_power', label: 'Night Owl', desc: 'Power all towns during nighttime', reward: 800, check: (s) => !s.isDaytime && s.buildings.filter(b => b.type === 'town').every(b => b.delivered >= b.demand * CONFIG.DEMAND_NIGHT_MULT) },
    { id: 'rich', label: 'Tycoon', desc: 'Accumulate $10,000', reward: 500, check: (s) => s.money >= 10000 },
    { id: 'mega_rich', label: 'Mogul', desc: 'Accumulate $50,000', reward: 2000, check: (s) => s.money >= 50000 },
    { id: 'battery_full', label: 'Fully Charged', desc: 'Fill a battery to 100%', reward: 300, check: (s) => s.buildings.some(b => b.type === 'battery' && (b.stored || 0) >= CONFIG.BUILDINGS.BATTERY.capacity * (b.capacityMult || 1)) },
    { id: 'hv_network', label: 'High Voltage', desc: 'Have a wire carrying power at 345kV', reward: 400, check: (s) => s.connections.some(c => c.voltage === 4 && c.flow > 0) },
    { id: 'research_all', label: 'Scholar', desc: 'Complete all research', reward: 3000, check: (s) => Object.keys(CONFIG.RESEARCH).every(k => s.research[k]) }
  ],

  // ASCII art for each building kind (4 lines each, monospace)
  ASCII_ART: {
    COAL: [
      ' /~~\\ ',
      '|COAL|',
      '|_/\\_|',
      '[====]'
    ],
    GAS: [
      ' {~~} ',
      '|GAS |',
      '|_||_|',
      ' \\__/ '
    ],
    SOLAR: [
      '._____.',
      '|/|/|/|',
      '|/|/|/|',
      '\\_____/'
    ],
    WIND: [
      '  |/  ',
      ' -+   ',
      '  |\\  ',
      '  |   '
    ],
    HYDRO: [
      '~~~~~',
      '|===|',
      '|H2O|',
      '|___|'
    ],
    SUB_UP: [
      '  /\\  ',
      ' /UP\\ ',
      '/____\\',
      '  ||  '
    ],
    SUB_DOWN: [
      '  ||  ',
      '\\____/',
      ' \\DN/ ',
      '  \\/  '
    ],
    DISTRIBUTOR: [
      ' /--\\ ',
      '|DIST|',
      '|<-->|',
      ' \\--/ '
    ],
    BATTERY: [
      ' [++] ',
      ' |  | ',
      ' |~~| ',
      ' [__] '
    ],
    POLE: [
      ' -+- ',
      '  |  ',
      '  |  ',
      '  |  '
    ],
    LIMITER: [
      ' [LMT] ',
      ' |   | ',
      ' |~~~| ',
      ' [___] '
    ],
    TOWN: [
      '  /\\  ',
      ' /  \\ ',
      '|TOWN|',
      '|____|'
    ]
  },

  // Color per building kind (used by renderer)
  // Color key: Towns=green, Generators=red/orange, Infrastructure=blue/yellow
  ASCII_COLORS: {
    COAL: '#ff5555',
    GAS: '#ff6644',
    SOLAR: '#ff7744',
    WIND: '#ff6655',
    HYDRO: '#ff5566',
    SUB_UP: '#55ccff',
    SUB_DOWN: '#55aaff',
    DISTRIBUTOR: '#ffdd44',
    BATTERY: '#55eeff',
    POLE: '#aaaaaa',
    LIMITER: '#efd06c',
    TOWN: '#55ff55'
  },

  UPGRADES: {
    generator: [
      {
        id: 'output1',
        label: 'Expand Capacity',
        desc: '+25% output',
        cost: 400,
        maxLevel: 5,
        apply(building) { building.outputMult = (building.outputMult || 1) + 0.25; }
      },
      {
        id: 'efficiency1',
        label: 'Improve Efficiency',
        desc: '-20% operating cost',
        cost: 300,
        maxLevel: 4,
        apply(building) { building.costMult = (building.costMult || 1) - 0.20; }
      }
    ],
    substation: [
      {
        id: 'subVoltage',
        label: 'Extra Stage',
        desc: '+1 voltage change',
        cost: 500,
        maxLevel: 2,
        apply(building) { building.extraVoltage = (building.extraVoltage || 0) + 1; }
      },
      {
        id: 'subEfficiency',
        label: 'Reduce Losses',
        desc: '-30% operating cost',
        cost: 250,
        maxLevel: 3,
        apply(building) { building.costMult = (building.costMult || 1) - 0.30; }
      }
    ],
    distributor: [
      {
        id: 'distEfficiency',
        label: 'Reduce Losses',
        desc: '-30% operating cost',
        cost: 200,
        maxLevel: 3,
        apply(building) { building.costMult = (building.costMult || 1) - 0.30; }
      }
    ],
    battery: [
      {
        id: 'batCapacity',
        label: 'Expand Storage',
        desc: '+50% capacity',
        cost: 500,
        maxLevel: 4,
        apply(building) { building.capacityMult = (building.capacityMult || 1) + 0.50; }
      },
      {
        id: 'batRate',
        label: 'Fast Charge',
        desc: '+30% charge/discharge rate',
        cost: 400,
        maxLevel: 3,
        apply(building) { building.rateMult = (building.rateMult || 1) + 0.30; }
      }
    ]
  }
};
