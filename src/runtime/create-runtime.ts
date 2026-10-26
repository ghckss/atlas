import {
  HermesChatService,
  HermesNewsBriefingService,
  MemoryContextService,
  ScheduleService,
  type CalendarEventSource,
  type CalendarEventSink,
  type MemoryRepository,
  SoulPipeline,
  TaskPlanner
} from "../application";
import {
  GoogleCalendarEventSink,
  HttpNewsSourceClient,
  Mem0HttpClient,
  Mem0MemoryAdapter,
} from "../infrastructure";
import type { DiscordInterfaceConfig } from "../interfaces";
import type { RuntimeConfig } from "./config/runtime-config";
import { readFileSync } from "node:fs";
import { GitApprovalService } from "./git";
import {
  CodexCliSoulRuntime,
  DeterministicEmbeddingProvider,
  InMemoryChatHistoryRepository,
  InMemoryMemoryRepository,
  OpenAISoulRuntime,
  TemplateSoulRuntime
} from "./adapters";

export interface LocalRuntime {
  chat: HermesChatService;
  newsBriefing: HermesNewsBriefingService;
  newsCollector: HttpNewsSourceClient;
  schedule: ScheduleService;
  scheduleTimezone: string;
  discord: DiscordInterfaceConfig;
  gitApproval: GitApprovalService;
}

export function createLocalRuntime(config: RuntimeConfig): LocalRuntime {
  const embeddingProvider = new DeterministicEmbeddingProvider();
  const memoryRepository = createMemoryRepository(config);
  const calendarClient = createCalendarClient(config);
  const memoryContext = new MemoryContextService(
    embeddingProvider,
    memoryRepository
  );
  const planner = new TaskPlanner();
  const soulPipeline = new SoulPipeline(createSoulRuntime(config));

  return {
    chat: new HermesChatService(
      new InMemoryChatHistoryRepository(),
      memoryContext,
      planner,
      soulPipeline
    ),
    newsBriefing: new HermesNewsBriefingService(planner, soulPipeline),
    newsCollector: new HttpNewsSourceClient({
      timeoutMs: config.news.collectionTimeoutMs
    }),
    schedule: new ScheduleService(calendarClient, calendarClient),
    scheduleTimezone: config.schedule.timezone,
    discord: {
      botUserId: config.discord.botUserId,
      ownerUserIds: config.discord.ownerUserIds
    },
    gitApproval: new GitApprovalService({
      enabled: config.gitApproval.enabled,
      workdir: config.gitApproval.workdir,
      workspaceRoots: config.gitApproval.workspaceRoots,
      remote: config.gitApproval.remote,
      defaultCommitMessage: config.gitApproval.defaultCommitMessage
    })
  };
}

function createCalendarClient(
  config: RuntimeConfig
): (CalendarEventSink & CalendarEventSource) | undefined {
  if (!config.calendar.googleEnabled) {
    return undefined;
  }

  const authentication =
    config.calendar.googleAuthType === "service-account"
      ? loadGoogleServiceAccountAuthentication(
          config.calendar.googleServiceAccountKeyFile ?? ""
        )
      : {
          type: "oauth" as const,
          clientId: config.calendar.googleClientId ?? "",
          clientSecret: config.calendar.googleClientSecret ?? "",
          refreshToken: config.calendar.googleRefreshToken ?? ""
        };

  return new GoogleCalendarEventSink({
    authentication,
    calendarId: config.calendar.googleCalendarId,
    defaultDurationMinutes: config.calendar.googleDefaultEventDurationMinutes
  });
}

function loadGoogleServiceAccountAuthentication(keyFile: string): {
  type: "service-account";
  clientEmail: string;
  privateKey: string;
} {
  let value: unknown;

  try {
    value = JSON.parse(readFileSync(keyFile, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read Google service account key file: ${message}`);
  }

  if (typeof value !== "object" || value === null) {
    throw new Error("Google service account key file must contain a JSON object.");
  }

  const credentials = value as {
    type?: unknown;
    client_email?: unknown;
    private_key?: unknown;
  };

  if (
    credentials.type !== "service_account" ||
    typeof credentials.client_email !== "string" ||
    !credentials.client_email.trim() ||
    typeof credentials.private_key !== "string" ||
    !credentials.private_key.trim()
  ) {
    throw new Error(
      "Google service account key file must include type=service_account, client_email, and private_key."
    );
  }

  return {
    type: "service-account",
    clientEmail: credentials.client_email,
    privateKey: credentials.private_key
  };
}

function createSoulRuntime(config: RuntimeConfig) {
  if (config.llm.provider === "openai") {
    return new OpenAISoulRuntime({
      apiKey: config.llm.openaiApiKey ?? "",
      baseUrl: config.llm.openaiBaseUrl,
      model: config.llm.openaiModel,
      logFilePath: config.llm.logFilePath,
      timeoutMs: config.llm.requestTimeoutMs
    });
  }

  if (config.llm.provider === "codex-cli") {
    return new CodexCliSoulRuntime({
      command: config.llm.codexCliCommand,
      model: config.llm.codexCliModel,
      profile: config.llm.codexCliProfile,
      sandbox: config.llm.codexCliSandbox,
      workingDirectory: config.llm.codexCliWorkdir,
      logFilePath: config.llm.logFilePath,
      timeoutMs: config.llm.requestTimeoutMs,
      useOss: config.llm.codexCliUseOss,
      localProvider: config.llm.codexCliLocalProvider
    });
  }

  return new TemplateSoulRuntime();
}

function createMemoryRepository(config: RuntimeConfig): MemoryRepository {
  if (config.mem0.apiKey && config.mem0.baseUrl) {
    return new Mem0MemoryAdapter(
      new Mem0HttpClient({
        apiKey: config.mem0.apiKey,
        baseUrl: config.mem0.baseUrl
      })
    );
  }

  return new InMemoryMemoryRepository();
}
