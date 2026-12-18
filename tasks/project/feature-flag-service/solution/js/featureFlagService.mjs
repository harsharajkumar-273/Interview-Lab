import { createHash } from 'node:crypto';

const BUCKETS = 100;
const OPERATORS = new Set(['in', 'not_in', 'equals']);

class Rule {
  constructor({ attribute, operator = 'in', values = [], result = 'on' }) {
    if (!attribute) throw new Error('rule.attribute is required');
    if (!OPERATORS.has(operator)) throw new Error(`unsupported operator: ${operator}`);
    if (result !== 'on' && result !== 'off') throw new Error(`rule.result must be 'on' or 'off', got ${result}`);
    this.attribute = String(attribute);
    this.operator = operator;
    this.values = values.map(String);
    this.result = result;
  }

  matches(attributes) {
    if (!attributes || attributes[this.attribute] === undefined || attributes[this.attribute] === null) return false;
    const actual = String(attributes[this.attribute]);
    if (this.operator === 'in') return this.values.includes(actual);
    if (this.operator === 'not_in') return !this.values.includes(actual);
    return this.values.length > 0 && actual === this.values[0];
  }
}

function validateRollout(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error(`rolloutPercent must be a number between 0 and 100, got ${JSON.stringify(value)}`);
  }
  if (value < 0 || value > 100) {
    throw new Error(`rolloutPercent must be between 0 and 100, got ${value}`);
  }
  return Math.trunc(value);
}

export class FeatureFlagService {
  constructor() {
    this.flags = new Map();
    this.assignments = 0;
    this.users = new Set();
  }

  createFlag(key, rolloutPercent = 0, rules = []) {
    if (typeof key !== 'string' || !key.trim()) throw new Error('flag key must be a non-empty string');
    const rollout = validateRollout(rolloutPercent);
    const parsed = (rules || []).map((rule) => new Rule(rule));
    if (this.flags.has(key)) throw new Error(`flag already exists: ${key}`);
    this.flags.set(key, { key, rolloutPercent: rollout, rules: parsed });
  }

  updateRollout(key, rolloutPercent) {
    const rollout = validateRollout(rolloutPercent);
    const flag = this.flags.get(key);
    if (!flag) throw new Error(`unknown flag: ${key}`);
    flag.rolloutPercent = rollout;
  }

  assign(userId, flagKey, attributes = {}) {
    this.assignments += 1;
    this.users.add(String(userId));

    const flag = this.flags.get(flagKey);
    if (!flag) return { on: false, bucket: -1, reason: 'unknown_flag' };

    const bucket = FeatureFlagService.bucketFor(flagKey, userId);
    for (const rule of flag.rules) {
      if (rule.matches(attributes)) return { on: rule.result === 'on', bucket, reason: 'rule' };
    }
    return { on: bucket < flag.rolloutPercent, bucket, reason: 'rollout' };
  }

  /** Pure: same (flagKey, userId) always yields the same bucket in [0, 100). */
  static bucketFor(flagKey, userId) {
    const digest = createHash('sha256').update(`${flagKey}\u0000${userId}`).digest();
    return digest.readUInt32BE(0) % BUCKETS;
  }

  audit() {
    return { assignments: this.assignments, distinctUsers: this.users.size };
  }
}
