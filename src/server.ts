import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { env } from "./config/env.js";
import { getStatus, pauseManually, resumeManually, runTick, setExecutionMode } from "./domain/bot.js";
import { store } from "./storage/store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });
await app.register(fastifyStatic, {
  root: path.join(__dirname, "..", "public"),
  prefix: "/"
});

let autoTimer: NodeJS.Timeout | null = null;
let autoTickInFlight = false;
let symbolIndex = 0;
let autoRunId = 0;

function stopAutoLoop(message = "Automatic trading stopped.") {
  autoRunId += 1;
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = null;
  autoTickInFlight = false;
  store.setExecutionMode("manual");
  store.setAutoStatus(false, null);
  store.addJournal("INFO", message);
}

function scheduleNextAutoTick(runId = autoRunId) {
  if (autoTimer) clearTimeout(autoTimer);
  if (runId !== autoRunId || store.executionMode !== "auto" || store.state !== "ACTIVE") {
    store.setAutoStatus(false, null);
    return;
  }

  const next = new Date(Date.now() + store.autoIntervalSeconds * 1000);
  store.setAutoStatus(true, next.toISOString());

  autoTimer = setTimeout(async () => {
    if (runId !== autoRunId || store.executionMode !== "auto" || store.state !== "ACTIVE") {
      store.setAutoStatus(false, null);
      return;
    }

    if (autoTickInFlight) {
      store.addJournal("INFO", "Skipped auto tick because the previous tick is still running.");
      scheduleNextAutoTick(runId);
      return;
    }

    autoTickInFlight = true;
    try {
      const symbol = env.ALLOWED_SYMBOLS[symbolIndex % env.ALLOWED_SYMBOLS.length];
      symbolIndex += 1;
      await runTick(symbol);
    } catch (error) {
      store.setState("PAUSED_API_ERROR");
      store.addJournal("PAUSE", `Automatic trading paused after error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      autoTickInFlight = false;
      if (runId === autoRunId && store.state === "ACTIVE" && store.executionMode === "auto") {
        scheduleNextAutoTick(runId);
      } else {
        store.setAutoStatus(false, null);
      }
    }
  }, store.autoIntervalSeconds * 1000);
}

app.get("/api/status", async () => getStatus());
app.get("/api/journal", async () => store.journal);
app.post<{ Body: { symbol?: string } }>("/api/tick", async (request) => runTick(request.body?.symbol));
app.post("/api/pause", async (_request, reply) => {
  stopAutoLoop("Automatic trading stopped because the bot was paused manually.");
  const status = pauseManually();
  return reply.header("Cache-Control", "no-store").send(status);
});
app.post("/api/resume", async (_request, reply) => {
  const status = resumeManually();
  return reply.header("Cache-Control", "no-store").send(status);
});
app.post<{ Body: { mode: "manual" | "auto"; intervalSeconds?: number } }>("/api/execution-mode", async (request) => {
  const mode = request.body?.mode === "auto" ? "auto" : "manual";
  const status = setExecutionMode(mode, request.body?.intervalSeconds);
  if (mode === "auto") {
    if (store.state !== "ACTIVE") {
      return { error: `Bot is ${store.state}. Press Resume first, then start automatic mode.` };
    }
    autoRunId += 1;
    scheduleNextAutoTick(autoRunId);
  } else {
    stopAutoLoop("Switched to manual mode. Automatic trading stopped.");
  }
  return getStatus();
});
app.post<{ Body: { intervalSeconds?: number } }>("/api/auto/start", async (request, reply) => {
  if (store.state !== "ACTIVE") {
    const message = `Automatic mode cannot start while bot state is ${store.state}. Press Resume first if you intentionally want to trade again.`;
    store.addJournal("REJECTED", message);
    return reply.code(409).send({ error: message, status: getStatus() });
  }
  setExecutionMode("auto", request.body?.intervalSeconds);
  autoRunId += 1;
  scheduleNextAutoTick(autoRunId);
  store.addJournal("INFO", `Automatic trading started. It will check one symbol every ${store.autoIntervalSeconds} seconds.`);
  return reply.header("Cache-Control", "no-store").send(getStatus());
});
app.post("/api/auto/stop", async (_request, reply) => {
  stopAutoLoop("Automatic trading stopped. Manual mode is active.");
  return reply.header("Cache-Control", "no-store").send(getStatus());
});
app.post("/api/emergency-stop", async (_request, reply) => {
  stopAutoLoop("Emergency stop pressed. Automatic mode stopped and trading paused.");
  const status = pauseManually();
  return reply.header("Cache-Control", "no-store").send(status);
});

app.listen({ port: env.PORT, host: "0.0.0.0" });
