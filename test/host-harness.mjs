import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DEFAULT_SETTINGS, saveSettings } from "../lib/defaults.js";
import { NativeOverlayController } from "../lib/runtime-builder.js";
import { apply } from "../lib/index.js";

process.env.DSH_CAPTIONS_DISABLE_WATCH = "1";

export function createMockLlm(overrides = {}) {
  const recordedCalls = [];
  const resolveSignals = [];
  const llm = {
    listProviders() {
      return [
        { id: "deepseek-account", name: "DeepSeek Account" },
        { id: "codearts", name: "CodeArts" },
        { id: "workbuddy", name: "WorkBuddy" }
      ];
    },
    listConfigurableProviders() {
      return [
        { provider: "deepseek-account", displayName: "DeepSeek 官方账号" },
        { provider: "codearts", displayName: "华为云 CodeArts" },
        { provider: "workbuddy", displayName: "腾讯 WorkBuddy" }
      ];
    },
    async listModels(provider) {
      if (provider === "deepseek-account") {
        return [
          { provider, id: "deepseek-reasoner", name: "DeepSeek Reasoner" },
          { provider, id: "deepseek-chat", name: "DeepSeek V3 Chat" }
        ];
      }
      if (provider === "codearts") {
        return [{ provider, id: "glm-5", name: "GLM-5" }];
      }
      if (provider === "workbuddy") {
        return [{ provider, id: "claude-sonnet-4", name: "Claude Sonnet 4" }];
      }
      return [];
    },
    async resolveModelInfo(provider, model, signal) {
      if (signal) resolveSignals.push({ provider, model, signal });
      return {
        provider,
        id: model,
        name: model,
        reasoning: {
          efforts: [
            { id: "off", name: "Off" },
            { id: "low", name: "Low" },
            { id: "high", name: "High" }
          ],
          defaultEffort: "high"
        }
      };
    },
    async prepareCall(config, _signal, configure) {
      const fakeModelInfo = await this.resolveModelInfo(config.provider, config.model);
      const { provider, model, ...controls } = config;
      const adjusted = configure ? configure(controls, fakeModelInfo) : controls;
      const resolvedConfig = { provider, model, ...adjusted };
      return {
        config: resolvedConfig,
        async *stream(options) {
          recordedCalls.push(options);
          yield { type: "reasoning-delta", index: 0, text: "should be ignored" };
          yield { type: "text-delta", index: 1, text: "你好，" };
          yield { type: "text-delta", index: 1, text: "实时字幕已就绪！" };
          yield { type: "finish", reason: { kind: "stop" } };
        }
      };
    },
    ...overrides
  };
  return { llm, recordedCalls, resolveSignals };
}

export function createHostHarness(llmOverrides = {}, extraOptions = {}) {
  const { llm, recordedCalls, resolveSignals } = createMockLlm(llmOverrides);
  const mockAgentDefaultModel = {
    currentSelection() {
      return { provider: "deepseek-account", model: "deepseek-reasoner" };
    }
  };
  const mockServices = {
    llm,
    agentDefaultModel: mockAgentDefaultModel
  };
  const eventListeners = new Map();
  let registeredRoute = null;
  let allowAuth = true;
  const disposers = [];

  const mockHostCtx = {
    fiber: {},
    get: (k) => mockServices[k],
    on(event, fn) {
      if (!eventListeners.has(event)) eventListeners.set(event, []);
      eventListeners.get(event).push(fn);
      return () => {
        const arr = eventListeners.get(event) || [];
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      };
    },
    effect(fn) {
      const clean = fn();
      if (typeof clean === "function") disposers.push(clean);
      return () => {};
    },
    inject(deps, cb) {
      if (deps.includes("llm")) {
        cb({ llm });
      }
      if (deps.includes("settings") && extraOptions.settingsService) {
        cb({
          settings: extraOptions.settingsService,
          on: mockHostCtx.on
        });
      }
      if (deps.includes("webServer")) {
        cb({
          connection: {
            admit: () => (allowAuth ? { peer: { principal: { kind: "owner" } } } : { rejection: "forbidden" })
          },
          webServer: {
            register(route) {
              registeredRoute = route;
              return () => {};
            }
          },
          effect(fn) {
            const clean = fn();
            if (typeof clean === "function") disposers.push(clean);
            return () => {};
          },
          inject() {}
        });
      }
    }
  };

  apply(mockHostCtx);

  async function invokeApi(method, subPath, bodyObj, rawBody, headers = {}, peer) {
    const req = new EventEmitter();
    req.method = method;
    req.url = subPath.startsWith("http") ? subPath : `/dsh-captions/api${subPath}`;
    req.headers = { ...headers };
    req.destroy = () => {};
    let statusCode = 0;
    let rawOut = "";
    const res = {
      writeHead(code) {
        statusCode = code;
      },
      write(chunk) {
        rawOut += chunk || "";
      },
      end(chunk) {
        if (Buffer.isBuffer(chunk)) rawOut = chunk;
        else rawOut += chunk || "";
      }
    };
    const promise = registeredRoute.handler(req, res, peer);
    if (rawBody !== undefined) {
      req.emit("data", Buffer.from(rawBody, "utf8"));
    } else if (bodyObj !== undefined) {
      req.emit("data", Buffer.from(JSON.stringify(bodyObj), "utf8"));
    }
    req.emit("end");
    await promise;
    return { status: statusCode, data: Buffer.isBuffer(rawOut) ? rawOut : JSON.parse(rawOut) };
  }

  function openSseClient(peer) {
    const req = new EventEmitter();
    req.method = "GET";
    req.url = "/dsh-captions/api/events";
    req.headers = {};
    const events = [];
    let buffer = "";
    let statusCode = 0;
    let closed = false;
    const res = new EventEmitter();
    res.writeHead = (code) => {
      statusCode = code;
    };
    res.write = (chunk) => {
      if (closed) throw new Error("closed");
      buffer += chunk || "";
      let sep;
      while ((sep = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        if (!block.trim() || block.startsWith(":")) continue;
        let event = "message";
        let dataStr = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
        }
        events.push({
          event,
          data: dataStr ? JSON.parse(dataStr) : null
        });
      }
    };
    res.end = () => {
      closed = true;
    };
    void registeredRoute.handler(req, res, peer);
    return {
      statusCode,
      get closed() { return closed; },
      events,
      res,
      req,
      close() {
        closed = true;
        req.emit("close");
      }
    };
  }

  async function emitHostEvent(event, ...args) {
    for (const fn of eventListeners.get(event) || []) {
      await fn(...args);
    }
  }

  async function cleanup() {
    for (const d of disposers.splice(0)) {
      await d();
    }
  }

  return {
    llm,
    recordedCalls,
    resolveSignals,
    mockServices,
    mockHostCtx,
    registeredRoute,
    setAuth: (v) => {
      allowAuth = v;
    },
    invokeApi,
    openSseClient,
    emitHostEvent,
    cleanup
  };
}

export async function startCaptionHarness(t, settings, llm = {}) {
  saveSettings({ ...DEFAULT_SETTINGS, ...settings });
  let overlay;
  t.mock.method(NativeOverlayController.prototype, "start", async function () {
    overlay = this;
    this.child = { exitCode: null };
    this.bridgeState = "capturing";
  });
  t.mock.method(NativeOverlayController.prototype, "stop", async function () {
    this.child = null;
    this.bridgeState = "stopped";
  });
  const host = createHostHarness(llm);
  t.after(() => host.cleanup());
  const result = await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
  assert.equal(result.status, 200);
  return {
    ...host,
    native: (type, fields = {}) => overlay._handleMessage({ type, ...fields }),
    caption: (text, ts = Date.now()) => overlay.emit("raw_caption", { text, ts }),
    patch: (patch) => overlay.emit("patch_settings", patch),
    state: async () => (await host.invokeApi("GET", "/state")).data
  };
}
