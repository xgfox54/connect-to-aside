import { processAlive } from "../core/processLease.js";
import { BridgeError } from "../core/util.js";

/** Admission and reservation changes happen synchronously on the Core event loop. */
export class UpdateAdmission {
  private owner: number | null = null;
  private active = 0;
  constructor(private readonly busy: () => boolean) {}

  get reserved(): boolean {
    if (this.owner !== null && !processAlive(this.owner)) this.owner = null;
    return this.owner !== null;
  }

  assertAvailable(): void {
    if (this.reserved) throw new BridgeError("UPDATE_PREPARING", "An update is being installed. Retry after the bridge reconnects.");
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    this.assertAvailable();
    this.active++;
    try { return await fn(); }
    finally { this.active--; }
  }

  prepare(owner: number): boolean {
    if (this.reserved || this.active > 0 || this.busy() || !processAlive(owner)) return false;
    this.owner = owner;
    return true;
  }

  release(owner: number): void {
    if (this.owner === owner) this.owner = null;
  }
}
