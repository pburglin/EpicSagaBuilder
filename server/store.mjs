import fs from 'node:fs/promises';
import path from 'node:path';
import { createSeedState } from './seed.mjs';

export class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'eventfy-store.json');
    this.state = null;
    this.writeChain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.state = JSON.parse(raw);
      if (!this.state.sessions) this.state.sessions = {};
      if (!this.state.invites) this.state.invites = [];
      if (!this.state.pendingActions) this.state.pendingActions = {};
    } catch (err) {
      if (err && err.code !== 'ENOENT') {
        throw err;
      }
      this.state = createSeedState();
      await this.persist();
    }
    return this.state;
  }

  async persist() {
    this.state.updatedAt = new Date().toISOString();
    const payload = JSON.stringify(this.state, null, 2);
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    this.writeChain = this.writeChain.then(async () => {
      await fs.writeFile(tmpPath, payload, 'utf8');
      await fs.rename(tmpPath, this.filePath);
    });
    return this.writeChain;
  }

  async resetToSeed() {
    this.state = createSeedState();
    await this.persist();
    return this.state;
  }
}
