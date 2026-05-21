import fs from "node:fs";
import path from "node:path";
import type { BotAccount, BotState, ExecutionMode, JournalEntry, RiskSnapshot } from "../domain/types.js";

const DATA_DIR = path.join(process.cwd(), ".bot-data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

type PersistedState = {
  liveSpentUsdt: number;
  executionMode?: ExecutionMode;
  autoIntervalSeconds?: number;
  account: Pick<BotAccount, "startingEquity" | "baselineEquity" | "lockedProfit">;
};

function loadPersistedState(): PersistedState | null {
  try {
    if (!fs.existsSync(STATE_FILE)) return null;
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as PersistedState;
  } catch {
    return null;
  }
}

export class Store {
  state: BotState = "ACTIVE";
  executionMode: ExecutionMode = "manual";
  autoRunning = false;
  autoIntervalSeconds = 60;
  nextAutoTickAt: string | null = null;
  liveSpentUsdt = 0;
  account: BotAccount = {
    startingEquity: 10,
    baselineEquity: 10,
    currentEquity: 10,
    lockedProfit: 0,
    tradableBalance: 10
  };
  risk: RiskSnapshot = {
    dailyLossPercent: 0,
    weeklyLossPercent: 0,
    consecutiveLosses: 0,
    botState: "ACTIVE"
  };
  journal: JournalEntry[] = [];

  constructor() {
    const persisted = loadPersistedState();
    if (persisted) {
      this.liveSpentUsdt = Number(persisted.liveSpentUsdt ?? 0);
      this.executionMode = persisted.executionMode === "auto" ? "auto" : "manual";
      this.autoIntervalSeconds = Math.max(30, Number(persisted.autoIntervalSeconds ?? 60));
      this.account.startingEquity = Number(persisted.account?.startingEquity ?? 10);
      this.account.baselineEquity = Number(persisted.account?.baselineEquity ?? 10);
      this.account.lockedProfit = Number(persisted.account?.lockedProfit ?? 0);
    }
  }

  persist() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload: PersistedState = {
      liveSpentUsdt: this.liveSpentUsdt,
      executionMode: this.executionMode,
      autoIntervalSeconds: this.autoIntervalSeconds,
      account: {
        startingEquity: this.account.startingEquity,
        baselineEquity: this.account.baselineEquity,
        lockedProfit: this.account.lockedProfit
      }
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2));
  }

  addJournal(type: JournalEntry["type"], message: string, data?: unknown) {
    const entry: JournalEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      type,
      message,
      data
    };
    this.journal.unshift(entry);
    this.journal = this.journal.slice(0, 200);
    return entry;
  }

  setState(state: BotState) {
    this.state = state;
    this.risk.botState = state;
  }

  setExecutionMode(mode: ExecutionMode) {
    this.executionMode = mode;
    this.persist();
  }

  setAutoStatus(running: boolean, nextAutoTickAt: string | null) {
    this.autoRunning = running;
    this.nextAutoTickAt = nextAutoTickAt;
  }

  setAutoIntervalSeconds(seconds: number) {
    this.autoIntervalSeconds = Math.max(30, Math.min(3600, Math.floor(seconds)));
    this.persist();
  }
}

export const store = new Store();
