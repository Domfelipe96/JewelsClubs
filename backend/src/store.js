"use strict";

// Duas implementações da mesma interface:
// - MongoStore: produção (MongoDB Atlas próprio, banco jewelsclubs).
// - MemoryStore: somente testes automatizados, sem banco externo.

const clone = (value) => (value == null ? value : structuredClone(value));

class MemoryStore {
  constructor() {
    this.accounts = new Map();
    this.sessions = new Map();
    this.matches = new Map();
    this.resets = [];
    this.sequence = 0;
  }
  async init() {}
  id() { return `mem-${++this.sequence}`; }
  async createAccount(data) {
    const account = { id: this.id(), ...clone(data) };
    this.accounts.set(account.id, account);
    return clone(account);
  }
  async getAccountById(id) { return clone(this.accounts.get(id) || null); }
  async getAccountByEmail(email) {
    for (const a of this.accounts.values()) if (a.email === email) return clone(a);
    return null;
  }
  async getAccountByNicknameLower(nicknameLower) {
    for (const a of this.accounts.values()) if (a.nicknameLower === nicknameLower) return clone(a);
    return null;
  }
  async getAccountByFriendCode(friendCode) {
    for (const a of this.accounts.values()) if (a.friendCode === friendCode) return clone(a);
    return null;
  }
  async updateAccount(id, patch) {
    const a = this.accounts.get(id);
    if (!a) return null;
    Object.assign(a, clone(patch));
    return clone(a);
  }
  async listAccounts() { return [...this.accounts.values()].map(clone); }
  async createSession(data) { this.sessions.set(data.tokenHash, clone(data)); }
  async getSessionByHash(tokenHash) { return clone(this.sessions.get(tokenHash) || null); }
  async deleteSession(tokenHash) { this.sessions.delete(tokenHash); }
  async deleteSessionsForAccount(accountId) {
    for (const [hash, s] of this.sessions) if (s.accountId === accountId) this.sessions.delete(hash);
  }
  async createMatch(data) {
    const match = { id: this.id(), ...clone(data) };
    this.matches.set(match.id, match);
    return clone(match);
  }
  async getMatch(id) { return clone(this.matches.get(id) || null); }
  async finishMatchIfActive(id, patch) {
    const m = this.matches.get(id);
    if (!m || m.status !== "active") return null;
    Object.assign(m, clone(patch));
    return clone(m);
  }
  async listMatches(accountId, limit = 20) {
    return [...this.matches.values()]
      .filter((m) => m.accountId === accountId && m.status === "finished")
      .sort((a, b) => b.finishedAt - a.finishedAt)
      .slice(0, limit)
      .map(clone);
  }
  async createReset(data) { this.resets.push({ id: this.id(), ...clone(data) }); }
  async getLatestReset(email) {
    const found = this.resets.filter((r) => r.email === email)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    return clone(found || null);
  }
  async updateReset(id, patch) {
    const r = this.resets.find((item) => item.id === id);
    if (r) Object.assign(r, patch);
  }
  async deleteResets(email) { this.resets = this.resets.filter((r) => r.email !== email); }
}

class MongoStore {
  constructor(uri, dbName = "jewelsclubs") {
    const { MongoClient } = require("mongodb");
    this.client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 20000,
      heartbeatFrequencyMS: 10000,
      maxPoolSize: 5,
    });
    this.dbName = dbName;
  }
  async init() {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    this.accountsCol = this.db.collection("accounts");
    this.sessionsCol = this.db.collection("sessions");
    this.matchesCol = this.db.collection("matches");
    this.resetsCol = this.db.collection("passwordResets");
    await Promise.all([
      this.accountsCol.createIndex({ email: 1 }, { unique: true }),
      this.accountsCol.createIndex({ nicknameLower: 1 }, { unique: true }),
      this.accountsCol.createIndex({ friendCode: 1 }, { unique: true }),
      this.accountsCol.createIndex({ bestScore: -1 }),
      this.accountsCol.createIndex({ "dailyBest.date": 1, "dailyBest.score": -1 }),
      this.sessionsCol.createIndex({ tokenHash: 1 }, { unique: true }),
      this.sessionsCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.matchesCol.createIndex({ accountId: 1, finishedAt: -1 }),
      this.matchesCol.createIndex({ accountId: 1, status: 1 }),
      this.matchesCol.createIndex({ dailyDate: 1, score: -1 }),
      this.resetsCol.createIndex({ email: 1, createdAt: -1 }),
      this.resetsCol.createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0 }),
    ]);
  }
  map(doc) {
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return { id: String(_id), ...rest };
  }
  oid(id) {
    const { ObjectId } = require("mongodb");
    try { return new ObjectId(id); } catch { return null; }
  }
  async createAccount(data) {
    const result = await this.accountsCol.insertOne({ ...data });
    return this.getAccountById(String(result.insertedId));
  }
  async getAccountById(id) {
    const oid = this.oid(id);
    return oid ? this.map(await this.accountsCol.findOne({ _id: oid })) : null;
  }
  async getAccountByEmail(email) { return this.map(await this.accountsCol.findOne({ email })); }
  async getAccountByNicknameLower(nicknameLower) {
    return this.map(await this.accountsCol.findOne({ nicknameLower }));
  }
  async getAccountByFriendCode(friendCode) {
    return this.map(await this.accountsCol.findOne({ friendCode }));
  }
  async updateAccount(id, patch) {
    const oid = this.oid(id);
    if (!oid) return null;
    await this.accountsCol.updateOne({ _id: oid }, { $set: patch });
    return this.getAccountById(id);
  }
  async listAccounts() {
    return (await this.accountsCol.find({}).toArray()).map((d) => this.map(d));
  }
  async createSession(data) {
    await this.sessionsCol.insertOne({ ...data, expiresAt: new Date(data.expiresAt) });
  }
  async getSessionByHash(tokenHash) {
    const doc = await this.sessionsCol.findOne({ tokenHash });
    if (!doc) return null;
    const mapped = this.map(doc);
    mapped.expiresAt = new Date(doc.expiresAt).getTime();
    return mapped;
  }
  async deleteSession(tokenHash) { await this.sessionsCol.deleteOne({ tokenHash }); }
  async deleteSessionsForAccount(accountId) { await this.sessionsCol.deleteMany({ accountId }); }
  async createMatch(data) {
    const result = await this.matchesCol.insertOne({ ...data });
    return this.getMatch(String(result.insertedId));
  }
  async getMatch(id) {
    const oid = this.oid(id);
    return oid ? this.map(await this.matchesCol.findOne({ _id: oid })) : null;
  }
  async finishMatchIfActive(id, patch) {
    const oid = this.oid(id);
    if (!oid) return null;
    const result = await this.matchesCol.findOneAndUpdate(
      { _id: oid, status: "active" },
      { $set: patch },
      { returnDocument: "after" },
    );
    return this.map(result);
  }
  async listMatches(accountId, limit = 20) {
    const docs = await this.matchesCol
      .find({ accountId, status: "finished" })
      .sort({ finishedAt: -1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => this.map(d));
  }
  async createReset(data) {
    await this.resetsCol.insertOne({ ...data, expiresAtDate: new Date(data.expiresAt) });
  }
  async getLatestReset(email) {
    const doc = await this.resetsCol.find({ email }).sort({ createdAt: -1 }).limit(1).next();
    return this.map(doc);
  }
  async updateReset(id, patch) {
    const oid = this.oid(id);
    if (oid) await this.resetsCol.updateOne({ _id: oid }, { $set: patch });
  }
  async deleteResets(email) { await this.resetsCol.deleteMany({ email }); }
}

module.exports = { MemoryStore, MongoStore };
