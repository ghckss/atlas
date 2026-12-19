import assert from "node:assert/strict";
import test from "node:test";
import { ComponentType } from "discord.js";
import {
  buildScheduleDatePicker,
  buildScheduleModal,
  handleGatewayModalSubmit,
  handleScheduleDatePickerInteraction,
  loadRuntimeConfig,
  parseScheduleDatePicker,
  selectScheduleDate
} from "../src";

const config = loadRuntimeConfig({});
const silentLogger = { info() {}, error() {} };

test("date picker keeps every dropdown within Discord limits for each month", () => {
  for (let month = 1; month <= 12; month++) {
    const date = `2026-${String(month).padStart(2, "0")}-26`;
    const first = buildScheduleDatePicker("owner-1", date);
    const early = buildScheduleDatePicker("owner-1", selectScheduleDate({
      action: "early", date, userId: "owner-1"
    }));
    for (const picker of [first, early]) {
      assert.equal(picker.components.length, 4);
      for (const row of picker.components) {
        for (const component of row.toJSON().components) {
          assert.ok("custom_id" in component);
          assert.ok(component.custom_id && component.custom_id.length <= 100);
          if (component.type !== ComponentType.StringSelect) continue;
          assert.ok(component.options.length <= 25);
          assert.equal(component.options.filter(option => option.default).length, 1);
        }
      }
    }
    const day = first.components[2].toJSON().components[0];
    if (day.type !== ComponentType.StringSelect) throw new Error("Expected day dropdown");
    assert.equal(day.options[0].value, "26");
    assert.equal(day.options.at(-1)?.value, String(new Date(Date.UTC(2026, month, 0)).getUTCDate()));
  }
});

test("date selection clamps month-end days and handles leap years", () => {
  const change = (date: string, action: "year" | "month", value: string) =>
    selectScheduleDate({ action, date, userId: "owner-1" }, value);
  assert.equal(change("2026-01-31", "month", "2"), "2026-02-28");
  assert.equal(change("2028-01-31", "month", "2"), "2028-02-29");
  assert.equal(change("2028-02-29", "year", "2027"), "2027-02-28");
  assert.equal(change("2026-12-31", "year", "2027"), "2027-12-31");
});

test("date picker rejects invalid dates and out-of-menu values", () => {
  assert.equal(parseScheduleDatePicker("schedule:date:day:2026-02-31:owner-1"), undefined);
  assert.equal(parseScheduleDatePicker("schedule:date:unknown:2026-12-19:owner-1"), undefined);
  assert.deepEqual(parseScheduleDatePicker("schedule:date:day:2026-12-19:owner-1"), {
    action: "day", date: "2026-12-19", userId: "owner-1"
  });
  assert.throws(() => selectScheduleDate({ action: "day", date: "2026-12-19", userId: "owner-1" }, "31"));
  assert.throws(() => selectScheduleDate({ action: "month", date: "2026-12-19", userId: "owner-1" }, "13"));
});

test("schedule modal uses hour and five-minute dropdowns in labels", () => {
  const modal = buildScheduleModal("2027-01-01", "Asia/Seoul", new Date("2026-12-31T23:58:00Z")).toJSON();
  assert.equal(modal.custom_id, "schedule:add:2027-01-01");
  assert.equal(modal.components.length, 4);
  const labels = modal.components.filter(component => component.type === ComponentType.Label);
  assert.equal(labels.length, 4);
  const hour = labels[1].component;
  const minute = labels[2].component;
  if (hour.type !== ComponentType.StringSelect || minute.type !== ComponentType.StringSelect) {
    throw new Error("Expected time dropdowns");
  }
  assert.equal(hour.options.length, 24);
  assert.equal(minute.options.length, 12);
  assert.equal(hour.options.find(option => option.default)?.value, "08");
  assert.equal(minute.options.find(option => option.default)?.value, "55");
  assert.deepEqual(minute.options.map(option => option.value), ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]);
});

test("date picker cannot be operated by another user", async () => {
  const replies: string[] = [];
  await handleScheduleDatePickerInteraction({
    customId: "schedule:date:continue:2026-12-19:owner-1", user: { id: "other-user" },
    async reply(input: { content: string }) { replies.push(input.content); },
    async update() { throw new Error("Must not update another user's picker"); }
  } as never, config);
  assert.match(replies[0], /다른 사용자/);
});

test("date picker updates the message when the month changes", async () => {
  let content = "";
  await handleScheduleDatePickerInteraction({
    customId: "schedule:date:month:2026-01-31:owner-1", user: { id: "owner-1" }, values: ["2"],
    isButton: () => false, isStringSelectMenu: () => true,
    async update(input: { content: string }) { content = input.content; }
  } as never, config);
  assert.match(content, /2026-02-28/);
});

test("continue opens a modal for the selected date", async () => {
  let customId = "";
  await handleScheduleDatePickerInteraction({
    customId: "schedule:date:continue:2026-12-31:owner-1", user: { id: "owner-1" },
    isButton: () => true,
    async showModal(modal: ReturnType<typeof buildScheduleModal>) { customId = modal.toJSON().custom_id; }
  } as never, config);
  assert.equal(customId, "schedule:add:2026-12-31");
});

test("dropdown modal acknowledges and passes the selected date and time to Calendar", async () => {
  const calls: string[] = [];
  let captured: { localDate?: string; localTime?: string } = {};
  const interaction = dropdownInteraction("23", "55", calls);
  const runtime = { schedule: { async addEvent(input: typeof captured) {
    assert.equal(interaction.deferred, true);
    captured = input;
    calls.push("calendar");
    return { event: { title: "회의", startsAt: new Date("2026-12-31T14:55:00Z"), timezone: "Asia/Seoul" }, calendar: {} };
  } } };
  await handleGatewayModalSubmit(interaction as never, runtime as never, config, silentLogger);
  assert.equal(captured.localDate, "2026-12-31");
  assert.equal(captured.localTime, "23:55");
  assert.deepEqual(calls, ["defer", "calendar", "edit"]);
});

test("dropdown modal does not save invalid or missing time selections", async () => {
  for (const [hour, minute] of [["24", "00"], ["09", "13"], ["", "00"]]) {
    const calls: string[] = [];
    let calendarCalls = 0;
    const interaction = dropdownInteraction(hour, minute, calls);
    const runtime = { schedule: { async addEvent() { calendarCalls++; throw new Error("Must not call Calendar"); } } };
    await handleGatewayModalSubmit(interaction as never, runtime as never, config, silentLogger);
    assert.deepEqual(calls, ["defer", "edit"]);
    assert.equal(calendarCalls, 0);
  }
});

function dropdownInteraction(hour: string, minute: string, calls: string[]) {
  return {
    id: "modal-1", customId: "schedule:add:2026-12-31", deferred: false, replied: false,
    channelId: "channel-1", user: { id: "owner-1" },
    fields: {
      getTextInputValue(id: string) {
        if (id === "date" || id === "time") throw new Error("Date and time must not be typed");
        return id === "title" ? "회의" : "";
      },
      getStringSelectValues(id: string) { return [id === "hour" ? hour : minute]; }
    },
    async deferReply() { this.deferred = true; calls.push("defer"); },
    async editReply() { calls.push("edit"); }
  };
}
