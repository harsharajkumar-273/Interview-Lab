module.exports = class Tracking {
  latest = new Map();
  accepted = 0;
  record(event) {
    this.latest.set(event.id, event);
    this.accepted++;
  }
  snapshot() {
    const parcels = [...this.latest.values()];
    parcels.sort((a, b) => a.id < b.id ? -1 : 1);
    return { accepted: this.accepted, parcels };
  }
};
