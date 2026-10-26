import type { Role } from "../../domain";

export interface RuntimeConfig {
  nodeEnv: string;
  logLevel: string;
  port: number;
  databaseUrl: string;
  http: {
    host: string;
    maxBodyBytes: number;
    enableDemoDiscordEndpoint: boolean;
    demoSecret?: string;
  };
  llm: {
    provider: "template" | "openai" | "codex-cli";
    logFilePath?: string;
    openaiApiKey?: string;
    openaiBaseUrl: string;
    openaiModel: string;
    codexCliCommand: string;
    codexCliModel?: string;
    codexCliProfile?: string;
    codexCliSandbox: "read-only" | "workspace-write" | "danger-full-access";
    codexCliWorkdir?: string;
    codexCliUseOss: boolean;
    codexCliLocalProvider?: string;
    requestTimeoutMs: number;
  };
  discord: {
    token?: string;
    botUserId: string;
    guildId?: string;
    ownerUserIds: readonly string[];
    enableGateway: boolean;
  };
  gitApproval: {
    enabled: boolean;
    workdir?: string;
    workspaceRoots: readonly string[];
    remote: string;
    defaultCommitMessage: string;
  };
  n8n: {
    webhooksEnabled: boolean;
    webhookSecret?: string;
    apiUrl?: string;
    apiKey?: string;
  };
  schedule: {
    timezone: string;
    briefingDiscordChannelId: string;
  };
  calendar: {
    googleEnabled: boolean;
    googleAuthType: "oauth" | "service-account";
    googleCalendarId: string;
    googleClientId?: string;
    googleClientSecret?: string;
    googleRefreshToken?: string;
    googleServiceAccountKeyFile?: string;
    googleDefaultEventDurationMinutes: number;
  };
  mem0: {
    apiKey?: string;
    baseUrl?: string;
  };
  news: {
    sourceUrls: readonly string[];
    providers: readonly string[];
    query: string;
    googleLanguage: string;
    googleCountry: string;
    maxArticles: number;
    collectionTimeoutMs: number;
  };
}

export interface RuntimeUserConfig {
  id: string;
  role: Role;
}

export function loadRuntimeConfig(
  env: Record<string, string | undefined>
): RuntimeConfig {
  const newsSourceUrls = parseCsv(env.NEWS_SOURCE_URLS);
  const codexCliWorkdir = parseOptionalText(env.CODEX_CLI_WORKDIR);
  const googleCalendarEnabled = parseBoolean(env.GOOGLE_CALENDAR_ENABLED);
  const googleAuthType = parseGoogleCalendarAuthType(
    env.GOOGLE_CALENDAR_AUTH_TYPE
  );
  const googleCalendarId = parseOptionalText(env.GOOGLE_CALENDAR_ID) ?? "primary";
  const enableDemoDiscordEndpoint = parseBoolean(env.ATLAS_DEMO_HTTP_ENABLED);
  const demoSecret = parseOptionalText(env.ATLAS_DEMO_HTTP_SECRET);
  const discordGatewayEnabled = parseBoolean(env.DISCORD_ENABLE_GATEWAY);
  const discordBotUserId = parseOptionalText(env.DISCORD_BOT_USER_ID);
  const n8nWebhookSecret = parseOptionalText(env.N8N_WEBHOOK_SECRET);
  const n8nWebhooksEnabled =
    env.N8N_WEBHOOKS_ENABLED === undefined
      ? n8nWebhookSecret !== undefined
      : parseBoolean(env.N8N_WEBHOOKS_ENABLED);

  if (enableDemoDiscordEndpoint && !demoSecret) {
    throw new Error(
      "ATLAS_DEMO_HTTP_SECRET is required when ATLAS_DEMO_HTTP_ENABLED=true."
    );
  }

  if (discordGatewayEnabled && !discordBotUserId) {
    throw new Error(
      "DISCORD_BOT_USER_ID is required when DISCORD_ENABLE_GATEWAY=true."
    );
  }

  if (discordGatewayEnabled && !parseOptionalText(env.DISCORD_BOT_TOKEN)) {
    throw new Error(
      "DISCORD_BOT_TOKEN is required when DISCORD_ENABLE_GATEWAY=true."
    );
  }

  if (n8nWebhooksEnabled && !n8nWebhookSecret) {
    throw new Error(
      "N8N_WEBHOOK_SECRET is required when N8N_WEBHOOKS_ENABLED=true."
    );
  }

  const scheduleTimezone = env.SCHEDULE_TIMEZONE ?? "Asia/Seoul";

  if (scheduleTimezone !== "Asia/Seoul") {
    throw new Error("SCHEDULE_TIMEZONE currently supports only Asia/Seoul.");
  }

  if (
    googleCalendarEnabled &&
    googleAuthType === "service-account" &&
    googleCalendarId === "primary"
  ) {
    throw new Error(
      "GOOGLE_CALENDAR_ID must be the shared calendar's actual ID when GOOGLE_CALENDAR_AUTH_TYPE=service-account."
    );
  }

  return {
    nodeEnv: env.NODE_ENV ?? "development",
    logLevel: env.LOG_LEVEL ?? "info",
    port: parsePort(env.PORT ?? "3000"),
    databaseUrl:
      env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/hermes",
    http: {
      host: parseOptionalText(env.HTTP_HOST) ?? "127.0.0.1",
      maxBodyBytes: parsePositiveInteger(
        env.HTTP_MAX_BODY_BYTES ?? "1048576",
        "HTTP_MAX_BODY_BYTES"
      ),
      enableDemoDiscordEndpoint,
      demoSecret
    },
    llm: {
      provider: parseLlmProvider(env.LLM_PROVIDER),
      logFilePath: parseOptionalPath(env.LLM_LOG_FILE, "logs/llm-runtime.log"),
      openaiApiKey: env.OPENAI_API_KEY,
      openaiBaseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com",
      openaiModel: env.OPENAI_MODEL ?? "gpt-5.6",
      codexCliCommand: env.CODEX_CLI_COMMAND?.trim() || "codex",
      codexCliModel: parseOptionalText(env.CODEX_CLI_MODEL),
      codexCliProfile: parseOptionalText(env.CODEX_CLI_PROFILE),
      codexCliSandbox: parseCodexCliSandbox(env.CODEX_CLI_SANDBOX),
      codexCliWorkdir,
      codexCliUseOss: parseBoolean(env.CODEX_CLI_OSS),
      codexCliLocalProvider: parseOptionalText(env.CODEX_CLI_LOCAL_PROVIDER),
      requestTimeoutMs: parsePositiveInteger(
        env.LLM_REQUEST_TIMEOUT_MS ?? "30000",
        "LLM_REQUEST_TIMEOUT_MS"
      )
    },
    discord: {
      token: env.DISCORD_BOT_TOKEN,
      botUserId: discordBotUserId ?? "demo-bot",
      guildId: env.DISCORD_GUILD_ID,
      ownerUserIds: parseCsv(env.DISCORD_OWNER_USER_IDS),
      enableGateway: discordGatewayEnabled
    },
    gitApproval: {
      enabled: parseBoolean(env.DISCORD_GIT_APPROVAL_ENABLED),
      workdir:
        parseOptionalText(env.DISCORD_GIT_APPROVAL_WORKDIR) ?? codexCliWorkdir,
      workspaceRoots: parseCsv(env.DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS),
      remote: parseOptionalText(env.DISCORD_GIT_APPROVAL_REMOTE) ?? "origin",
      defaultCommitMessage:
        parseOptionalText(env.DISCORD_GIT_APPROVAL_DEFAULT_COMMIT_MESSAGE) ??
        "chore: apply Discord-approved changes"
    },
    n8n: {
      webhooksEnabled: n8nWebhooksEnabled,
      webhookSecret: n8nWebhookSecret,
      apiUrl: env.N8N_API_URL,
      apiKey: env.N8N_API_KEY
    },
    schedule: {
      timezone: scheduleTimezone,
      briefingDiscordChannelId:
        env.SCHEDULE_BRIEFING_DISCORD_CHANNEL_ID ??
        env.NEWS_BRIEFING_DISCORD_CHANNEL_ID ??
        ""
    },
    calendar: {
      googleEnabled: googleCalendarEnabled,
      googleAuthType,
      googleCalendarId,
      googleClientId: parseGoogleCalendarCredential(
        env.GOOGLE_CALENDAR_CLIENT_ID,
        "GOOGLE_CALENDAR_CLIENT_ID",
        googleCalendarEnabled && googleAuthType === "oauth"
      ),
      googleClientSecret: parseGoogleCalendarCredential(
        env.GOOGLE_CALENDAR_CLIENT_SECRET,
        "GOOGLE_CALENDAR_CLIENT_SECRET",
        googleCalendarEnabled && googleAuthType === "oauth"
      ),
      googleRefreshToken: parseGoogleCalendarCredential(
        env.GOOGLE_CALENDAR_REFRESH_TOKEN,
        "GOOGLE_CALENDAR_REFRESH_TOKEN",
        googleCalendarEnabled && googleAuthType === "oauth"
      ),
      googleServiceAccountKeyFile: parseGoogleCalendarCredential(
        env.GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE,
        "GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE",
        googleCalendarEnabled && googleAuthType === "service-account"
      ),
      googleDefaultEventDurationMinutes: parsePositiveInteger(
        env.GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES ?? "60",
        "GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES"
      )
    },
    mem0: {
      apiKey: env.MEM0_API_KEY,
      baseUrl: env.MEM0_BASE_URL ?? "https://api.mem0.ai"
    },
    news: {
      sourceUrls: newsSourceUrls,
      providers: parseNewsProviders(env.NEWS_PROVIDERS, newsSourceUrls),
      query: env.NEWS_QUERY ?? "",
      googleLanguage: env.NEWS_GOOGLE_LANGUAGE ?? "ko",
      googleCountry: env.NEWS_GOOGLE_COUNTRY ?? "KR",
      maxArticles: parsePositiveInteger(
        env.NEWS_MAX_ARTICLES ?? "10",
        "NEWS_MAX_ARTICLES"
      ),
      collectionTimeoutMs: parsePositiveInteger(
        env.NEWS_COLLECTION_TIMEOUT_MS ?? "5000",
        "NEWS_COLLECTION_TIMEOUT_MS"
      )
    }
  };
}

export function roleFromRuntimeInput(value: unknown): Role {
  if (value === "owner" || value === "developer" || value === "viewer") {
    return value;
  }

  return "developer";
}

function parsePort(value: string): number {
  const port = Number(value);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return port;
}

function parsePositiveInteger(value: string, name: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function requireValue(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
}

function parseOptionalPath(
  value: string | undefined,
  defaultValue: string
): string | undefined {
  if (value === undefined) {
    return defaultValue;
  }

  const trimmed = value.trim();
  return trimmed || undefined;
}

function parseCodexCliSandbox(
  value: string | undefined
): RuntimeConfig["llm"]["codexCliSandbox"] {
  if (!value) {
    return "read-only";
  }

  if (
    value === "read-only" ||
    value === "workspace-write" ||
    value === "danger-full-access"
  ) {
    return value;
  }

  throw new Error(
    "CODEX_CLI_SANDBOX must be read-only, workspace-write, or danger-full-access."
  );
}

function parseBoolean(value: string | undefined): boolean {
  return value === "true";
}

function parseOptionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  return trimmed || undefined;
}

function parseGoogleCalendarCredential(
  value: string | undefined,
  name: string,
  required: boolean
): string | undefined {
  if (!required) {
    return parseOptionalText(value);
  }

  return requireValue(value, name);
}

function parseGoogleCalendarAuthType(
  value: string | undefined
): RuntimeConfig["calendar"]["googleAuthType"] {
  if (!value || value === "oauth") {
    return "oauth";
  }

  if (value === "service-account" || value === "service_account") {
    return "service-account";
  }

  throw new Error(
    "GOOGLE_CALENDAR_AUTH_TYPE must be oauth or service-account."
  );
}

function parseLlmProvider(value: string | undefined): RuntimeConfig["llm"]["provider"] {
  if (!value || value === "template") {
    return "template";
  }

  if (value === "openai") {
    return "openai";
  }

  if (value === "codex-cli" || value === "codex") {
    return "codex-cli";
  }

  throw new Error("LLM_PROVIDER must be template, openai, or codex-cli.");
}

function parseCsv(value: string | undefined): readonly string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function parseNewsProviders(
  value: string | undefined,
  sourceUrls: readonly string[]
): readonly string[] {
  const providers = parseCsv(value);
  const supportedProviders = new Set([
    "google-news-top",
    "google-news",
    "source-url"
  ]);

  for (const provider of providers) {
    if (!supportedProviders.has(provider)) {
      throw new Error(
        "NEWS_PROVIDERS must contain only google-news-top, google-news, or source-url."
      );
    }
  }

  if (providers.length > 0) {
    return providers;
  }

  if (sourceUrls.length > 0) {
    return ["source-url"];
  }

  return ["google-news-top"];
}
