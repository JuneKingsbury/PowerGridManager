const Research = {
  visible: false,

  init() {
    document.getElementById('btn-research').addEventListener('click', () => {
      this.visible = !this.visible;
      document.getElementById('research-panel').classList.toggle('hidden', !this.visible);
      document.getElementById('btn-research').classList.toggle('active', this.visible);
      if (this.visible) this.render();
    });
    document.getElementById('btn-achievements').addEventListener('click', () => {
      this.visible = !this.visible;
      document.getElementById('achievements-panel').classList.toggle('hidden', !this.visible);
      document.getElementById('btn-achievements').classList.toggle('active', this.visible);
      if (this.visible) this.render();
    });
    this.purchase('VERMONT_MANAGEMENT_LICENSE');
  },

  update() {
    if (!this.visible) return;
    // Throttle to every 1s since research state rarely changes
    const now = Date.now();
    if (this._lastUpdate && now - this._lastUpdate < 1000) return;
    this._lastUpdate = now;
    this.render();
  },

  canResearch(nodeId) {
    if (STATE.research[nodeId]) return false;
    const node = CONFIG.RESEARCH[nodeId];
    if (!node) return false;
    for (const req of node.requires) {
      if (!STATE.research[req]) return false;
    }
    return STATE.money >= node.cost;
  },

  isAvailable(nodeId) {
    if (STATE.research[nodeId]) return false;
    const node = CONFIG.RESEARCH[nodeId];
    if (!node) return false;
    for (const req of node.requires) {
      if (!STATE.research[req]) return false;
    }
    return true;
  },

  purchase(nodeId) {
    const node = CONFIG.RESEARCH[nodeId];
    if (!node || STATE.research[nodeId]) return;
    if (!this.isAvailable(nodeId)) return;
    if (STATE.money < node.cost) return;

    STATE.money -= node.cost;
    STATE.research[nodeId] = true;

    // Unlock buildings
    for (const buildingKey of node.unlocks) {
      CONFIG.BUILDINGS[buildingKey].locked = false;
    }

    addEvent(`Researched: ${node.label}`);
    this.render();
    UI.updateToolbarLocks();
  },

  render() {
    this.renderTree();
    this.renderAchievements();
  },

  renderTree() {
    const el = document.getElementById('research-tree');
    let html = '';

    for (const [id, node] of Object.entries(CONFIG.RESEARCH)) {
      const done = STATE.research[id];
      const available = this.isAvailable(id);
      const canBuy = this.canResearch(id);
      const reqNames = node.requires.map(r => CONFIG.RESEARCH[r].label).join(', ');

      let statusClass = 'research-locked';
      let statusLabel = 'LOCKED';
      if (done) {
        statusClass = 'research-done';
        statusLabel = 'COMPLETE';
      } else if (available) {
        statusClass = canBuy ? 'research-available' : 'research-available research-poor';
        statusLabel = canBuy ? `$${node.cost}` : `$${node.cost} (need funds)`;
      }

      html += `<div class="research-node ${statusClass}" data-research="${id}">
        <div class="research-header">
          <span class="research-name">${node.label}</span>
          <span class="research-status">${statusLabel}</span>
        </div>
        <div class="research-desc">${node.desc}</div>
        ${node.requires.length > 0 && !done ? `<div class="research-req">Requires: ${reqNames}</div>` : ''}
        ${!done && available ? `<button class="research-btn" data-id="${id}" ${!canBuy ? 'disabled' : ''}>Research ($${node.cost})</button>` : ''}
      </div>`;
    }

    el.innerHTML = html;

    el.querySelectorAll('.research-btn').forEach(btn => {
      btn.addEventListener('click', () => this.purchase(btn.dataset.id));
    });
  },

  renderAchievements() {
    const el = document.getElementById('achievements-list');
    let html = '';

    for (const ach of CONFIG.ACHIEVEMENTS) {
      const done = STATE.achievements[ach.id];
      html += `<div class="achievement ${done ? 'achievement-done' : ''}" title="${ach.desc}">
        <span class="achievement-name">${done ? '&#10003; ' : '&#9744; '}${ach.label}</span>
        <span class="achievement-reward">${done ? 'Earned' : ''} +$${ach.reward}</span>
        <div class="achievement-desc">${ach.desc}</div>
      </div>`;
    }

    el.innerHTML = html;
  }
};
