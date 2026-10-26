import assert from "node:assert/strict";
import test from "node:test";

import {
  createGoogleCalendarClient,
  createLegacyScheduleGoogleEventId,
  toGoogleCalendarEventBody
} from "../scripts/migrate-schedules-to-google-calendar.mjs";

const row = {
  id: "schedule-42",
  title: "Design review",
  startsAt: new Date("2026-10-26T01:00:00.000Z"),
  timezone: "Asia/Seoul",
  notes: "Atlas"
};

test("calendar migration uses a stable Google event id for each legacy row", () => {
  const first = createLegacyScheduleGoogleEventId(row.id);
  const second = createLegacyScheduleGoogleEventId(row.id);
  const body = toGoogleCalendarEventBody(row, {
    defaultDurationMinutes: 60
  });

  assert.equal(first, second);
  assert.match(first, /^[0-9a-v]{5,1024}$/);
  assert.equal(body.id, first);
  assert.equal(
    body.extendedProperties.private.hermesLegacyScheduleEventId,
    row.id
  );
});

test("calendar migration recovers an existing event after a retry conflict", async () => {
  const eventId = createLegacyScheduleGoogleEventId(row.id);
  const requests = [];
  const responses = [
    new Response(JSON.stringify({ access_token: "token" }), { status: 200 }),
    new Response(JSON.stringify({ error: "duplicate" }), { status: 409 }),
    new Response(
      JSON.stringify({
        id: eventId,
        htmlLink: "https://calendar.google.com/event?eid=existing",
        extendedProperties: {
          private: {
            hermesLegacyScheduleEventId: row.id
          }
        }
      }),
      { status: 200 }
    )
  ];
  const client = createGoogleCalendarClient({
    authentication: {
      type: "oauth",
      clientId: "client",
      clientSecret: "secret",
      refreshToken: "refresh"
    },
    calendarId: "primary",
    defaultDurationMinutes: 60,
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), method: init?.method });
      return responses.shift();
    }
  });

  const created = await client.createEvent(row);

  assert.deepEqual(created, {
    externalEventId: eventId,
    url: "https://calendar.google.com/event?eid=existing"
  });
  assert.deepEqual(
    requests.map(({ method }) => method),
    ["POST", "POST", "GET"]
  );
  assert.match(requests[2].url, new RegExp(`/events/${eventId}$`));
});
