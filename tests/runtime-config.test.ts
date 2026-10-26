import assert from "node:assert/strict";
import test from "node:test";

import { loadRuntimeConfig, roleFromRuntimeInput } from "../src";

test("runtime config loads required local MVP settings", () => {
  const config = loadRuntimeConfig({
    PORT: "3100",
    HTTP_HOST: "0.0.0.0",
    HTTP_MAX_BODY_BYTES: "2048",
    ATLAS_DEMO_HTTP_ENABLED: "true",
    ATLAS_DEMO_HTTP_SECRET: "demo-secret",
    DISCORD_BOT_USER_ID: "bot-1",
    DISCORD_APPLICATION_ID: "app-1",
    DISCORD_OWNER_USER_IDS: "owner-1, owner-2",
    N8N_WEBHOOK_SECRET: "secret",
    N8N_API_URL: "http://localhost:5678",
    N8N_API_KEY: "n8n-key",
    MEM0_API_KEY: "mem0-key",
    MEM0_BASE_URL: "https://mem0.example",
    NEWS_PROVIDERS: "google-news, source-url",
    NEWS_QUERY: "AI agent",
    SCHEDULE_TIMEZONE: "Asia/Seoul",
    SCHEDULE_BRIEFING_DISCORD_CHANNEL_ID: "schedule-channel",
    GOOGLE_CALENDAR_ENABLED: "true",
    GOOGLE_CALENDAR_ID: "primary",
    GOOGLE_CALENDAR_CLIENT_ID: "google-client",
    GOOGLE_CALENDAR_CLIENT_SECRET: "google-secret",
    GOOGLE_CALENDAR_REFRESH_TOKEN: "google-refresh",
    GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES: "45",
    LLM_PROVIDER: "openai",
    LLM_LOG_FILE: "logs/custom-llm.log",
    OPENAI_API_KEY: "openai-key",
    OPENAI_MODEL: "gpt-5.6",
    OPENAI_BASE_URL: "https://openai.example",
    CODEX_CLI_COMMAND: "codex-custom",
    CODEX_CLI_MODEL: "gpt-5.6-codex",
    CODEX_CLI_PROFILE: "work",
    CODEX_CLI_SANDBOX: "workspace-write",
    CODEX_CLI_WORKDIR: "/tmp/hermes-project",
    CODEX_CLI_OSS: "true",
    CODEX_CLI_LOCAL_PROVIDER: "ollama",
    DISCORD_GIT_APPROVAL_ENABLED: "true",
    DISCORD_GIT_APPROVAL_WORKDIR: "/tmp/hermes-git",
    DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS: "/tmp/workspace, /tmp/teams",
    DISCORD_GIT_APPROVAL_REMOTE: "upstream",
    DISCORD_GIT_APPROVAL_DEFAULT_COMMIT_MESSAGE: "feat: approved bot work",
    LLM_REQUEST_TIMEOUT_MS: "20000",
    NEWS_GOOGLE_LANGUAGE: "ko",
    NEWS_GOOGLE_COUNTRY: "KR",
    NEWS_MAX_ARTICLES: "15",
    NEWS_SOURCE_URLS: "https://news-a.example, https://news-b.example",
    NEWS_COLLECTION_TIMEOUT_MS: "7000"
  });

  assert.equal(config.port, 3100);
  assert.equal(config.http.host, "0.0.0.0");
  assert.equal(config.http.maxBodyBytes, 2048);
  assert.equal(config.http.enableDemoDiscordEndpoint, true);
  assert.equal(config.http.demoSecret, "demo-secret");
  assert.equal(config.discord.botUserId, "bot-1");
  assert.deepEqual(config.discord.ownerUserIds, ["owner-1", "owner-2"]);
  assert.equal(config.discord.enableGateway, false);
  assert.equal(config.n8n.webhookSecret, "secret");
  assert.equal(config.n8n.webhooksEnabled, true);
  assert.equal(config.n8n.apiUrl, "http://localhost:5678");
  assert.equal(config.n8n.apiKey, "n8n-key");
  assert.equal(config.schedule.timezone, "Asia/Seoul");
  assert.equal(config.schedule.briefingDiscordChannelId, "schedule-channel");
  assert.equal(config.calendar.googleEnabled, true);
  assert.equal(config.calendar.googleAuthType, "oauth");
  assert.equal(config.calendar.googleCalendarId, "primary");
  assert.equal(config.calendar.googleClientId, "google-client");
  assert.equal(config.calendar.googleClientSecret, "google-secret");
  assert.equal(config.calendar.googleRefreshToken, "google-refresh");
  assert.equal(config.calendar.googleDefaultEventDurationMinutes, 45);
  assert.equal(config.mem0.apiKey, "mem0-key");
  assert.equal(config.mem0.baseUrl, "https://mem0.example");
  assert.equal(config.llm.provider, "openai");
  assert.equal(config.llm.logFilePath, "logs/custom-llm.log");
  assert.equal(config.llm.openaiApiKey, "openai-key");
  assert.equal(config.llm.openaiModel, "gpt-5.6");
  assert.equal(config.llm.openaiBaseUrl, "https://openai.example");
  assert.equal(config.llm.codexCliCommand, "codex-custom");
  assert.equal(config.llm.codexCliModel, "gpt-5.6-codex");
  assert.equal(config.llm.codexCliProfile, "work");
  assert.equal(config.llm.codexCliSandbox, "workspace-write");
  assert.equal(config.llm.codexCliWorkdir, "/tmp/hermes-project");
  assert.equal(config.llm.codexCliUseOss, true);
  assert.equal(config.llm.codexCliLocalProvider, "ollama");
  assert.equal(config.llm.requestTimeoutMs, 20000);
  assert.equal(config.gitApproval.enabled, true);
  assert.equal(config.gitApproval.workdir, "/tmp/hermes-git");
  assert.deepEqual(config.gitApproval.workspaceRoots, [
    "/tmp/workspace",
    "/tmp/teams"
  ]);
  assert.equal(config.gitApproval.remote, "upstream");
  assert.equal(
    config.gitApproval.defaultCommitMessage,
    "feat: approved bot work"
  );
  assert.deepEqual(config.news.sourceUrls, [
    "https://news-a.example",
    "https://news-b.example"
  ]);
  assert.deepEqual(config.news.providers, ["google-news", "source-url"]);
  assert.equal(config.news.query, "AI agent");
  assert.equal(config.news.googleLanguage, "ko");
  assert.equal(config.news.googleCountry, "KR");
  assert.equal(config.news.maxArticles, 15);
  assert.equal(config.news.collectionTimeoutMs, 7000);
});

test("runtime config defaults news collection to Google News top stories", () => {
  const config = loadRuntimeConfig({
    DISCORD_BOT_USER_ID: "bot-1",
    N8N_WEBHOOK_SECRET: "secret"
  });

  assert.deepEqual(config.news.providers, ["google-news-top"]);
  assert.equal(config.http.host, "127.0.0.1");
  assert.equal(config.http.maxBodyBytes, 1048576);
  assert.equal(config.http.enableDemoDiscordEndpoint, false);
  assert.equal(config.n8n.webhooksEnabled, true);
  assert.equal(config.news.query, "");
  assert.equal(config.news.googleLanguage, "ko");
  assert.equal(config.news.googleCountry, "KR");
  assert.equal(config.news.maxArticles, 10);
  assert.equal(config.schedule.timezone, "Asia/Seoul");
  assert.equal(config.schedule.briefingDiscordChannelId, "");
  assert.equal(config.calendar.googleEnabled, false);
  assert.equal(config.calendar.googleAuthType, "oauth");
  assert.equal(config.calendar.googleCalendarId, "primary");
  assert.equal(config.calendar.googleDefaultEventDurationMinutes, 60);
  assert.equal(config.llm.provider, "template");
  assert.equal(config.llm.logFilePath, "logs/llm-runtime.log");
  assert.equal(config.llm.openaiModel, "gpt-5.6");
  assert.equal(config.llm.codexCliCommand, "codex");
  assert.equal(config.llm.codexCliSandbox, "read-only");
  assert.equal(config.llm.codexCliUseOss, false);
  assert.equal(config.gitApproval.enabled, false);
  assert.equal(config.gitApproval.workdir, undefined);
  assert.deepEqual(config.gitApproval.workspaceRoots, []);
  assert.equal(config.gitApproval.remote, "origin");
});

test("runtime config supports Codex CLI as an LLM provider", () => {
  const config = loadRuntimeConfig({
    DISCORD_BOT_USER_ID: "bot-1",
    N8N_WEBHOOK_SECRET: "secret",
    LLM_PROVIDER: "codex"
  });

  assert.equal(config.llm.provider, "codex-cli");
});

test("runtime config supports Google Calendar service account authentication", () => {
  const config = loadRuntimeConfig({
    DISCORD_BOT_USER_ID: "bot-1",
    N8N_WEBHOOK_SECRET: "secret",
    GOOGLE_CALENDAR_ENABLED: "true",
    GOOGLE_CALENDAR_AUTH_TYPE: "service-account",
    GOOGLE_CALENDAR_ID: "owner@example.com",
    GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE: "/secure/calendar-key.json"
  });

  assert.equal(config.calendar.googleAuthType, "service-account");
  assert.equal(config.calendar.googleCalendarId, "owner@example.com");
  assert.equal(
    config.calendar.googleServiceAccountKeyFile,
    "/secure/calendar-key.json"
  );
  assert.equal(config.calendar.googleClientId, undefined);
});

test("runtime config rejects unsupported news providers", () => {
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        NEWS_PROVIDERS: "custom-news"
      }),
    /NEWS_PROVIDERS/
  );
});

test("runtime config can enable Discord Gateway with a token", () => {
  const config = loadRuntimeConfig({
    DISCORD_BOT_TOKEN: "token",
    DISCORD_BOT_USER_ID: "bot-1",
    DISCORD_ENABLE_GATEWAY: "true",
    N8N_WEBHOOK_SECRET: "secret"
  });

  assert.equal(config.discord.token, "token");
  assert.equal(config.discord.enableGateway, true);
});

test("runtime config rejects invalid port and missing secrets", () => {
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        ATLAS_DEMO_HTTP_ENABLED: "true"
      }),
    /ATLAS_DEMO_HTTP_SECRET/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        PORT: "99999",
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret"
      }),
    /PORT/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOKS_ENABLED: "true"
      }),
    /N8N_WEBHOOK_SECRET/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_ENABLE_GATEWAY: "true",
        DISCORD_BOT_USER_ID: "bot-1"
      }),
    /DISCORD_BOT_TOKEN/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        SCHEDULE_TIMEZONE: "UTC"
      }),
    /Asia\/Seoul/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        LLM_PROVIDER: "unknown"
      }),
    /LLM_PROVIDER/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        GOOGLE_CALENDAR_ENABLED: "true",
        GOOGLE_CALENDAR_CLIENT_ID: "google-client",
        GOOGLE_CALENDAR_CLIENT_SECRET: "google-secret"
      }),
    /GOOGLE_CALENDAR_REFRESH_TOKEN/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        GOOGLE_CALENDAR_ENABLED: "true",
        GOOGLE_CALENDAR_AUTH_TYPE: "service-account",
        GOOGLE_CALENDAR_ID: "owner@example.com"
      }),
    /GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        GOOGLE_CALENDAR_ENABLED: "true",
        GOOGLE_CALENDAR_AUTH_TYPE: "service-account",
        GOOGLE_CALENDAR_ID: "primary",
        GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE: "/secure/calendar-key.json"
      }),
    /GOOGLE_CALENDAR_ID/
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        DISCORD_BOT_USER_ID: "bot-1",
        N8N_WEBHOOK_SECRET: "secret",
        CODEX_CLI_SANDBOX: "bad"
      }),
    /CODEX_CLI_SANDBOX/
  );
});

test("runtime config supports a secret-free minimal local runtime", () => {
  const config = loadRuntimeConfig({});

  assert.equal(config.discord.botUserId, "demo-bot");
  assert.equal(config.discord.enableGateway, false);
  assert.equal(config.n8n.webhooksEnabled, false);
  assert.equal(config.n8n.webhookSecret, undefined);
});

test("runtime user role input defaults to developer", () => {
  assert.equal(roleFromRuntimeInput("owner"), "owner");
  assert.equal(roleFromRuntimeInput("unknown"), "developer");
});
