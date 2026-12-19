import assert from "node:assert/strict";
import test from "node:test";

import {
  addDiscordRequestStatusReaction,
  archiveDiscordThread,
  buildDiscordThreadConversationContext,
  createDiscordGatewayClient,
  createLocalRuntime,
  DISCORD_REQUEST_STATUS_REACTIONS,
  formatDiscordGatewayErrorReply,
  formatDiscordThreadName,
  handleGatewayModalSubmit,
  loadRuntimeConfig,
  normalizeDiscordBotRoleMentions,
  replyEphemeral,
  routeDiscordMessage,
  roleForDiscordUser,
  sendDiscordThreadReply,
  truncateDiscordContent
} from "../src";

const config = loadRuntimeConfig({
  DISCORD_BOT_USER_ID: "bot-1",
  DISCORD_OWNER_USER_IDS: "owner-1",
  N8N_WEBHOOK_SECRET: "secret"
});

test("Discord Gateway maps owners to owner role and others to developer", () => {
  assert.equal(roleForDiscordUser("owner-1", config), "owner");
  assert.equal(roleForDiscordUser("user-1", config), "developer");
});

test("Discord Gateway truncates messages to Discord content limits", () => {
  assert.equal(truncateDiscordContent("short"), "short");
  assert.equal(truncateDiscordContent("x".repeat(2100)).length, 2000);
  assert.match(truncateDiscordContent("x".repeat(2100)), /\[truncated\]$/);
});

test("Discord Gateway formats provider errors for users", () => {
  assert.match(
    formatDiscordGatewayErrorReply(
      new Error("OpenAI response failed with 429: quota")
    ),
    /quota 또는 billing/
  );
  assert.match(
    formatDiscordGatewayErrorReply(
      new Error("OpenAI response failed with 500: upstream")
    ),
    /LLM 제공자 호출/
  );
  assert.match(formatDiscordGatewayErrorReply(new Error("boom")), /서버 로그/);
});

test("Discord Gateway client can be constructed without logging in", () => {
  const client = createDiscordGatewayClient(createLocalRuntime(config), config, {
    info() {},
    error() {}
  });

  assert.equal(client.isReady(), false);
  client.destroy();
});

test("Discord Gateway formats thread names from mention content", () => {
  assert.equal(formatDiscordThreadName("<@123> 안녕"), "안녕");
  assert.equal(formatDiscordThreadName("<@&456> 안녕"), "안녕");
  assert.equal(formatDiscordThreadName("<@123>"), "Hermes 대화");
  assert.equal(formatDiscordThreadName("x".repeat(100)).length, 80);
});

test("Discord Gateway maps request statuses to reactions", async () => {
  const reactions: string[] = [];
  const message = {
    id: "message-1",
    async react(emoji: string) {
      reactions.push(emoji);
    }
  };

  await addDiscordRequestStatusReaction(message, "accepted", silentLogger);
  await addDiscordRequestStatusReaction(message, "inProgress", silentLogger);
  await addDiscordRequestStatusReaction(message, "completed", silentLogger);
  await addDiscordRequestStatusReaction(message, "failed", silentLogger);

  assert.deepEqual(reactions, [
    DISCORD_REQUEST_STATUS_REACTIONS.accepted,
    DISCORD_REQUEST_STATUS_REACTIONS.inProgress,
    DISCORD_REQUEST_STATUS_REACTIONS.completed,
    DISCORD_REQUEST_STATUS_REACTIONS.failed
  ]);
});

test("Discord Gateway reaction failures do not fail the request", async () => {
  const errors: string[] = [];
  const message = {
    id: "message-1",
    async react() {
      throw new Error("missing permission");
    }
  };

  await addDiscordRequestStatusReaction(message, "accepted", {
    info() {},
    error(messageText: string) {
      errors.push(messageText);
    }
  });

  assert.equal(errors.length, 1);
  assert.match(errors[0], /status=accepted/);
});

test("Discord Gateway sends mention replies in a new thread", async () => {
  const sends: string[] = [];
  const replies: string[] = [];
  const startedThreads: string[] = [];
  const message = {
    id: "message-1",
    channelId: "channel-1",
    guildId: "guild-1",
    content: "<@123> 오늘 일정 알려줘",
    channel: {
      isThread: () => false
    },
    async startThread(options: { name: string }) {
      startedThreads.push(options.name);
      return {
        id: "thread-1",
        async send(input: { content: string }) {
          sends.push(input.content);
        }
      };
    },
    async reply(input: { content: string }) {
      replies.push(input.content);
    }
  };

  await sendDiscordThreadReply(message as never, "답변입니다.", silentLogger);

  assert.deepEqual(startedThreads, ["오늘 일정 알려줘"]);
  assert.deepEqual(sends, ["답변입니다."]);
  assert.deepEqual(replies, []);
});

test("Discord Gateway reuses an existing thread for mention replies", async () => {
  const sends: string[] = [];
  const message = {
    id: "message-1",
    channelId: "thread-1",
    guildId: "guild-1",
    content: "<@123> 이어서 질문",
    channel: {
      id: "thread-1",
      isThread: () => true,
      async send(input: { content: string }) {
        sends.push(input.content);
      }
    },
    async startThread() {
      throw new Error("should not start a nested thread");
    },
    async reply() {
      throw new Error("should not reply in channel");
    }
  };

  await sendDiscordThreadReply(message as never, "스레드 답변", silentLogger);

  assert.deepEqual(sends, ["스레드 답변"]);
});

test("Discord Gateway falls back to channel replies when thread creation fails", async () => {
  const replies: string[] = [];
  const message = {
    id: "message-1",
    channelId: "channel-1",
    guildId: "guild-1",
    content: "<@123> 질문",
    channel: {
      isThread: () => false
    },
    async startThread() {
      throw new Error("missing thread permission");
    },
    async reply(input: { content: string }) {
      replies.push(input.content);
    }
  };

  await sendDiscordThreadReply(message as never, "fallback", silentLogger);

  assert.deepEqual(replies, ["fallback"]);
});

test("Discord Gateway builds conversation context from prior thread messages", async () => {
  const fetchOptions: Array<{ limit: number; before?: string }> = [];
  const fetchedMessages = new Map([
    [
      "assistant-1",
      {
        id: "assistant-1",
        content: "private/lottimulator 변경 사항은 워크트리에 보존했습니다.",
        createdTimestamp: 2000,
        author: { id: "bot-1", bot: true }
      }
    ],
    [
      "user-1",
      {
        id: "user-1",
        content: "<@bot-1> 매주 월요일 오전 9시에 이 작업 자동화해줘",
        createdTimestamp: 1000,
        author: { id: "user-1", bot: false }
      }
    ]
  ]);
  const message = {
    id: "current-message",
    channelId: "thread-1",
    channel: {
      id: "thread-1",
      isThread: () => true,
      messages: {
        async fetch(options: { limit: number; before?: string }) {
          fetchOptions.push(options);
          return fetchedMessages;
        }
      }
    }
  };

  const context = await buildDiscordThreadConversationContext(
    message as never,
    config,
    silentLogger
  );

  assert.deepEqual(fetchOptions, [{ limit: 20, before: "current-message" }]);
  assert.equal(
    context,
    [
      "user: 매주 월요일 오전 9시에 이 작업 자동화해줘",
      "assistant: private/lottimulator 변경 사항은 워크트리에 보존했습니다."
    ].join("\n")
  );
});

test("Discord Gateway archives a thread after completed work", async () => {
  const archived: Array<{ archived: boolean; reason?: string }> = [];
  const channel = {
    id: "thread-1",
    isThread: () => true,
    async setArchived(value: boolean, reason?: string) {
      archived.push({ archived: value, reason });
    }
  };

  const result = await archiveDiscordThread(channel, silentLogger);

  assert.equal(result, true);
  assert.deepEqual(archived, [
    { archived: true, reason: "Hermes task completed" }
  ]);
});

test("Discord Gateway ignores non-thread channels when archiving", async () => {
  let archiveCalls = 0;
  const channel = {
    id: "channel-1",
    isThread: () => false,
    async setArchived() {
      archiveCalls += 1;
    }
  };

  const result = await archiveDiscordThread(channel, silentLogger);

  assert.equal(result, false);
  assert.equal(archiveCalls, 0);
});

test("Discord Gateway archive failures do not fail completed work", async () => {
  const errors: string[] = [];
  const channel = {
    id: "thread-1",
    isThread: () => true,
    async setArchived() {
      throw new Error("missing permission");
    }
  };

  const result = await archiveDiscordThread(channel, {
    info() {},
    error(message: string) {
      errors.push(message);
    }
  });

  assert.equal(result, false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /threadId=thread-1/);
});

test("Discord Gateway edits deferred interaction replies", async () => {
  const edits: string[] = [];
  const followUps: string[] = [];
  const interaction = {
    deferred: true,
    replied: false,
    async editReply(input: { content: string }) {
      edits.push(input.content);
    },
    async followUp(input: { content: string }) {
      followUps.push(input.content);
    },
    async reply() {
      throw new Error("deferred interactions must be edited");
    }
  };

  await replyEphemeral(interaction as never, "승인 결과", true);

  assert.deepEqual(edits, ["승인 결과"]);
  assert.deepEqual(followUps, []);
});

test("Discord Gateway routes its own managed role mention as a bot request", () => {
  const message = {
    content: "<@&456> 오늘 일정 알려줘",
    mentions: { roles: new Map([
      ["456", { id: "456", managed: true, tags: { botId: "123" } }]
    ]) }
  };
  const content = normalizeDiscordBotRoleMentions(message as never, "123");
  const route = routeDiscordMessage({
    id: "message-1", authorId: "owner-1", channelId: "channel-1",
    content, isBot: false, isDirectMessage: false, mentionedUserIds: []
  }, { botUserId: "123", ownerUserIds: ["owner-1"] });

  assert.deepEqual(route, { kind: "chat", content: "오늘 일정 알려줘" });
});

test("Discord Gateway ignores unrelated and user-created role mentions", () => {
  for (const role of [
    { id: "456", managed: true, tags: { botId: "other-bot" } },
    { id: "456", managed: false, tags: { botId: "123" } },
    { id: "456", managed: false, tags: null }
  ]) {
    const message = { content: "<@&456> 안녕", mentions: { roles: new Map([["456", role]]) } };
    const content = normalizeDiscordBotRoleMentions(message as never, "123");
    assert.equal(content, message.content);
    assert.deepEqual(routeDiscordMessage({
      id: "message-1", authorId: "owner-1", channelId: "channel-1",
      content, isBot: false, isDirectMessage: false, mentionedUserIds: []
    }, { botUserId: "123", ownerUserIds: ["owner-1"] }), {
      kind: "ignore", reason: "missing-bot-mention"
    });
  }
});

test("schedule modal acknowledges before Calendar work and edits the deferred reply", async () => {
  const calls: string[] = [];
  const replies: string[] = [];
  const interaction = scheduleModalInteraction(calls, replies);
  const runtime = {
    schedule: {
      async addEvent() {
        assert.equal(interaction.deferred, true);
        calls.push("calendar");
        return {
          event: { title: "회의", startsAt: new Date("2026-12-19T06:00:00Z"), timezone: "Asia/Seoul" },
          calendar: { url: "https://calendar.google.com/event" }
        };
      }
    }
  };

  await handleGatewayModalSubmit(interaction as never, runtime as never, config, silentLogger);
  assert.deepEqual(calls, ["defer", "calendar", "edit"]);
  assert.match(replies[0], /일정을 추가했습니다/);
});

test("schedule modal reports Calendar failures through the deferred reply", async () => {
  const calls: string[] = [];
  const replies: string[] = [];
  const interaction = scheduleModalInteraction(calls, replies);
  const runtime = {
    schedule: {
      async addEvent() {
        assert.equal(interaction.deferred, true);
        throw new Error("Google Calendar unavailable");
      }
    }
  };

  const errors: string[] = [];
  await handleGatewayModalSubmit(interaction as never, runtime as never, config, {
    info() {},
    error(message) { errors.push(message); }
  });
  assert.deepEqual(calls, ["defer", "edit"]);
  assert.match(replies[0], /Google Calendar unavailable/);
  assert.match(errors[0], /submission failed.*interactionId=interaction-1/);
});

test("schedule modal does not save an event if Discord cannot acknowledge it", async () => {
  let calendarCalls = 0;
  const interaction = {
    customId: "schedule:add", id: "expired-interaction", channelId: "channel-1",
    async deferReply() { throw new Error("Unknown interaction"); }
  };
  const runtime = { schedule: { async addEvent() { calendarCalls++; } } };

  await assert.rejects(
    handleGatewayModalSubmit(interaction as never, runtime as never, config, silentLogger),
    /Unknown interaction/
  );
  assert.equal(calendarCalls, 0);
});

function scheduleModalInteraction(calls: string[], replies: string[]) {
  return {
    id: "interaction-1", customId: "schedule:add", deferred: false, replied: false,
    channelId: "channel-1", guildId: "guild-1", user: { id: "owner-1" },
    fields: { getTextInputValue: () => "value" },
    async deferReply() { this.deferred = true; calls.push("defer"); },
    async editReply(input: { content: string }) { calls.push("edit"); replies.push(input.content); },
    async reply() { throw new Error("must edit the deferred reply"); }
  };
}

const silentLogger = {
  info() {},
  error() {}
};
