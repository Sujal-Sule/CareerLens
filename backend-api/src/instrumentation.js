const { NodeSDK } = require('@opentelemetry/sdk-node');
const { LangfuseSpanProcessor } = require('@langfuse/otel');
const {
  startActiveObservation,
  startObservation,
  propagateAttributes
} = require('@langfuse/tracing');

let sdk = null;
let spanProcessor = null;
let initialized = false;
let enabled = false;

function cleanEnv(name) {
  return String(process.env[name] || '').trim();
}

function isLangfuseEnabled() {
  return Boolean(cleanEnv('LANGFUSE_PUBLIC_KEY') && cleanEnv('LANGFUSE_SECRET_KEY'));
}

function initObservability() {
  if (initialized) return enabled;
  initialized = true;

  if (!isLangfuseEnabled()) {
    enabled = false;
    return false;
  }

  try {
    const publicKey = cleanEnv('LANGFUSE_PUBLIC_KEY');
    const secretKey = cleanEnv('LANGFUSE_SECRET_KEY');
    const baseUrl = cleanEnv('LANGFUSE_BASE_URL') || 'https://cloud.langfuse.com';
    const environment = cleanEnv('LANGFUSE_TRACING_ENVIRONMENT') || cleanEnv('NODE_ENV') || 'development';

    spanProcessor = new LangfuseSpanProcessor({
      publicKey,
      secretKey,
      baseUrl,
      environment,
      mediaUploadEnabled: false,
      timeout: 5
    });

    sdk = new NodeSDK({
      spanProcessors: [spanProcessor]
    });
    sdk.start();
    enabled = true;
  } catch (err) {
    console.warn('Langfuse observability disabled after init error:', err.message);
    sdk = null;
    spanProcessor = null;
    enabled = false;
  }

  return enabled;
}

async function shutdownObservability() {
  if (!enabled) return;

  const flushTask = (async () => {
    if (spanProcessor && typeof spanProcessor.forceFlush === 'function') {
      await spanProcessor.forceFlush().catch(() => {});
    }
    if (sdk && typeof sdk.shutdown === 'function') {
      await sdk.shutdown().catch(() => {});
    }
  })();

  const timeoutTask = new Promise((resolve) => {
    setTimeout(resolve, 2500).unref();
  });

  await Promise.race([flushTask, timeoutTask]).catch(() => {});
}

const NOOP_SPAN = {
  update: () => {},
  end: () => {}
};

function sanitizePropMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return undefined;
  const out = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (value === null || value === undefined) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const str = String(value);
      if (str.length <= 180) out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function buildPropagateParams({ feature, userId, sessionId, metadata }) {
  const params = {};
  if (userId) params.userId = String(userId).slice(0, 200);
  if (sessionId) params.sessionId = String(sessionId).slice(0, 200);
  if (feature) params.tags = [String(feature).slice(0, 100)];
  const safeMeta = sanitizePropMetadata(metadata);
  if (safeMeta) params.metadata = safeMeta;
  return params;
}

async function traceAiOperation(
  { name, feature, userId, sessionId, model, input, metadata, asType = 'span' },
  fn
) {
  if (!enabled) {
    return fn(NOOP_SPAN);
  }

  const runWithSpan = () =>
    startActiveObservation(
      name,
      async (obs) => {
        try {
          obs.update({
            ...(input !== undefined ? { input } : {}),
            ...(model ? { model } : {}),
            metadata: { ...(feature ? { feature } : {}), ...(metadata || {}) }
          });
        } catch {}

        try {
          return await fn({
            update: (attrs) => {
              try {
                obs.update(attrs);
              } catch {}
            },
            end: () => {}
          });
        } catch (err) {
          try {
            obs.update({
              level: 'ERROR',
              statusMessage: String(err?.message || 'Operation failed').slice(0, 300)
            });
          } catch {}
          throw err;
        }
      },
      { asType }
    );

  const propParams = buildPropagateParams({ feature, userId, sessionId, metadata });
  if (Object.keys(propParams).length > 0) {
    return propagateAttributes(propParams, runWithSpan);
  }
  return runWithSpan();
}

function startManualAiObservation({
  name,
  feature,
  userId,
  sessionId,
  model,
  input,
  metadata,
  asType = 'generation'
}) {
  if (!enabled) {
    return NOOP_SPAN;
  }

  try {
    const createSpan = () =>
      startObservation(
        name,
        {
          ...(input !== undefined ? { input } : {}),
          ...(model ? { model } : {}),
          metadata: { ...(feature ? { feature } : {}), ...(metadata || {}) }
        },
        { asType }
      );

    const propParams = buildPropagateParams({ feature, userId, sessionId, metadata });
    const obs = Object.keys(propParams).length > 0
      ? propagateAttributes(propParams, createSpan)
      : createSpan();

    return {
      update: (attrs) => {
        try {
          obs.update(attrs);
        } catch {}
      },
      end: (endTime) => {
        try {
          obs.end(endTime);
        } catch {}
      }
    };
  } catch {
    return NOOP_SPAN;
  }
}

module.exports = {
  initObservability,
  isLangfuseEnabled,
  shutdownObservability,
  traceAiOperation,
  startManualAiObservation
};
