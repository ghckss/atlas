import { Pool } from "pg";
import { createHash, createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await runMigration();
}

export async function runMigration() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const limit = parseLimit(process.argv.slice(2));
  const databaseUrl = requireEnv("DATABASE_URL");
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim() || "primary";
  const defaultDurationMinutes = parsePositiveInteger(
    process.env.GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES || "60",
    "GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES"
  );
  const pool = new Pool({
    connectionString: databaseUrl
  });

  try {
    const rows = await loadLegacyScheduleRows(pool, limit);
    const syncedRows = rows.filter((row) => row.external_calendar_event_id);
    const pendingRows = rows.filter((row) => !row.external_calendar_event_id);

    console.log(
      JSON.stringify(
        {
          dryRun,
          totalActiveRows: rows.length,
          alreadySyncedRows: syncedRows.length,
          pendingRows: pendingRows.length,
          limit
        },
        null,
        2
      )
    );

    if (dryRun || pendingRows.length === 0) {
      if (pendingRows.length > 0) {
        console.log(
          "Dry run only. Re-run without --dry-run to create Google Calendar events."
        );
      }
      process.exitCode = 0;
      return;
    }

    const google = createGoogleCalendarClient({
      authentication: loadGoogleCalendarAuthentication(calendarId),
      calendarId,
      defaultDurationMinutes
    });
    let migratedRows = 0;

    for (const row of pendingRows) {
      const created = await google.createEvent(row);
      await attachGoogleCalendarEvent(pool, row.id, created);
      migratedRows += 1;
      console.log(
        `migrated schedule_event id=${row.id} googleEventId=${created.externalEventId}`
      );
    }

    console.log(
      JSON.stringify(
        {
          migratedRows,
          skippedRows: syncedRows.length
        },
        null,
        2
      )
    );
  } finally {
    await pool.end();
  }
}

async function loadLegacyScheduleRows(pool, limit) {
  const result = await pool.query(
    `
      SELECT
        id,
        title,
        starts_at,
        timezone,
        notes,
        external_calendar_event_id
      FROM schedule_events
      WHERE status = 'active'
      ORDER BY starts_at ASC, created_at ASC
      ${limit ? "LIMIT $1" : ""}
    `,
    limit ? [limit] : []
  );

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    startsAt: new Date(row.starts_at),
    timezone: row.timezone,
    notes: row.notes ?? undefined,
    external_calendar_event_id: row.external_calendar_event_id ?? undefined
  }));
}

async function attachGoogleCalendarEvent(pool, id, event) {
  await pool.query(
    `
      UPDATE schedule_events
      SET
        external_calendar_provider = 'google',
        external_calendar_event_id = $2,
        external_calendar_url = $3,
        updated_at = now()
      WHERE id = $1
    `,
    [id, event.externalEventId, event.url ?? null]
  );
}

export function createGoogleCalendarClient(options) {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async createEvent(row) {
      const accessToken = await fetchAccessToken(options, fetchImpl);
      const response = await fetchImpl(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          options.calendarId
        )}/events`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json"
          },
          body: JSON.stringify(toGoogleCalendarEventBody(row, options))
        }
      );
      const responseText = await response.text();

      if (response.status === 409) {
        return loadExistingMigrationEvent(
          row,
          options,
          accessToken,
          fetchImpl
        );
      }

      if (!response.ok) {
        throw new Error(
          `Google Calendar event request failed with ${response.status}: ${responseText.slice(0, 500)}`
        );
      }

      const body = responseText ? JSON.parse(responseText) : {};

      if (typeof body.id !== "string") {
        throw new Error("Google Calendar event response did not include an event id.");
      }

      return {
        externalEventId: body.id,
        url: typeof body.htmlLink === "string" ? body.htmlLink : undefined
      };
    }
  };
}

async function fetchAccessToken(options, fetchImpl) {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body: createAccessTokenRequestBody(options.authentication)
  });
  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Google OAuth token request failed with ${response.status}: ${responseText.slice(0, 500)}`
    );
  }

  const body = responseText ? JSON.parse(responseText) : {};

  if (typeof body.access_token !== "string") {
    throw new Error("Google OAuth token response did not include an access token.");
  }

  return body.access_token;
}

async function loadExistingMigrationEvent(
  row,
  options,
  accessToken,
  fetchImpl
) {
  const expectedId = createLegacyScheduleGoogleEventId(row.id);
  const response = await fetchImpl(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      options.calendarId
    )}/events/${expectedId}`,
    {
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    }
  );
  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Google Calendar existing event lookup failed with ${response.status}: ${responseText.slice(0, 500)}`
    );
  }

  const body = responseText ? JSON.parse(responseText) : {};
  const legacyId =
    body.extendedProperties?.private?.hermesLegacyScheduleEventId;

  if (body.id !== expectedId || legacyId !== row.id) {
    throw new Error(
      "Google Calendar event id conflict did not match the legacy schedule row."
    );
  }

  return {
    externalEventId: body.id,
    url: typeof body.htmlLink === "string" ? body.htmlLink : undefined
  };
}

function loadGoogleCalendarAuthentication(calendarId) {
  const authType = process.env.GOOGLE_CALENDAR_AUTH_TYPE?.trim() || "oauth";

  if (authType === "oauth") {
    return {
      type: "oauth",
      clientId: requireEnv("GOOGLE_CALENDAR_CLIENT_ID"),
      clientSecret: requireEnv("GOOGLE_CALENDAR_CLIENT_SECRET"),
      refreshToken: requireEnv("GOOGLE_CALENDAR_REFRESH_TOKEN")
    };
  }

  if (authType !== "service-account" && authType !== "service_account") {
    throw new Error(
      "GOOGLE_CALENDAR_AUTH_TYPE must be oauth or service-account."
    );
  }

  if (calendarId === "primary") {
    throw new Error(
      "GOOGLE_CALENDAR_ID must be the shared calendar's actual ID for service account authentication."
    );
  }

  const keyFile = requireEnv("GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE");
  let credentials;

  try {
    credentials = JSON.parse(readFileSync(keyFile, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read Google service account key file: ${message}`);
  }

  if (
    credentials?.type !== "service_account" ||
    typeof credentials.client_email !== "string" ||
    typeof credentials.private_key !== "string"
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

function createAccessTokenRequestBody(authentication) {
  if (authentication.type === "oauth") {
    return new URLSearchParams({
      client_id: authentication.clientId,
      client_secret: authentication.clientSecret,
      refresh_token: authentication.refreshToken,
      grant_type: "refresh_token"
    }).toString();
  }

  return new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: createServiceAccountAssertion(authentication)
  }).toString();
}

function createServiceAccountAssertion(authentication) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encodeBase64UrlJson({ alg: "RS256", typ: "JWT" });
  const claims = encodeBase64UrlJson({
    iss: authentication.clientEmail,
    scope: GOOGLE_CALENDAR_EVENTS_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 60 * 60
  });
  const unsignedToken = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsignedToken);
  signer.end();

  return `${unsignedToken}.${signer
    .sign(authentication.privateKey)
    .toString("base64url")}`;
}

function encodeBase64UrlJson(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function toGoogleCalendarEventBody(row, options) {
  const endsAt = new Date(
    row.startsAt.getTime() + options.defaultDurationMinutes * 60 * 1000
  );

  return {
    id: createLegacyScheduleGoogleEventId(row.id),
    summary: row.title,
    description: row.notes,
    start: {
      dateTime: toGoogleDateTime(row.startsAt, row.timezone),
      timeZone: row.timezone
    },
    end: {
      dateTime: toGoogleDateTime(endsAt, row.timezone),
      timeZone: row.timezone
    },
    extendedProperties: {
      private: {
        hermesLegacyScheduleEventId: row.id,
        migratedFrom: "schedule_events"
      }
    }
  };
}

export function createLegacyScheduleGoogleEventId(rowId) {
  const digest = createHash("sha256")
    .update(String(rowId), "utf8")
    .digest("hex")
    .slice(0, 32);

  return `atlas${digest}`;
}

function toGoogleDateTime(date, timezone) {
  if (timezone !== "Asia/Seoul") {
    throw new Error("Google Calendar migration currently supports Asia/Seoul schedules only.");
  }

  const local = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = local.getUTCFullYear();
  const month = pad(local.getUTCMonth() + 1);
  const day = pad(local.getUTCDate());
  const hour = pad(local.getUTCHours());
  const minute = pad(local.getUTCMinutes());

  return `${year}-${month}-${day}T${hour}:${minute}:00+09:00`;
}

function parseLimit(values) {
  const index = values.indexOf("--limit");

  if (index < 0) {
    return undefined;
  }

  return parsePositiveInteger(values[index + 1], "--limit");
}

function parsePositiveInteger(value, name) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function requireEnv(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
}

function pad(value) {
  return value.toString().padStart(2, "0");
}
