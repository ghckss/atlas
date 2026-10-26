import type {
  CalendarEvent,
  CalendarEventDraft,
  CalendarEventRange,
  CalendarEventSink,
  CalendarEventSource,
  CreatedCalendarEvent
} from "../../application";
import { formatLocalDateTime, parseLocalDateTime } from "../../application";
import { createSign } from "node:crypto";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

export type GoogleCalendarAuthentication =
  | {
      type: "oauth";
      clientId: string;
      clientSecret: string;
      refreshToken: string;
    }
  | {
      type: "service-account";
      clientEmail: string;
      privateKey: string;
    };

export interface GoogleCalendarEventSinkOptions {
  authentication: GoogleCalendarAuthentication;
  calendarId: string;
  defaultDurationMinutes: number;
  fetch?: typeof fetch;
  now?: () => number;
}

export class GoogleCalendarEventSink implements CalendarEventSink, CalendarEventSource {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: GoogleCalendarEventSinkOptions) {
    this.fetchFn = options.fetch ?? fetch;
  }

  async createEvent(draft: CalendarEventDraft): Promise<CreatedCalendarEvent> {
    const accessToken = await this.fetchAccessToken();
    const response = await this.fetchFn(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        this.options.calendarId
      )}/events`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json"
        },
        body: JSON.stringify(toGoogleCalendarEventBody(draft, this.options))
      }
    );
    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(
        `Google Calendar event request failed with ${response.status}: ${responseText.slice(0, 500)}`
      );
    }

    const body = responseText ? JSON.parse(responseText) : {};
    const id = typeof body.id === "string" ? body.id : undefined;

    if (!id) {
      throw new Error("Google Calendar event response did not include an event id.");
    }

    return {
      provider: "google",
      externalEventId: id,
      url: typeof body.htmlLink === "string" ? body.htmlLink : undefined
    };
  }

  async listEvents(range: CalendarEventRange): Promise<readonly CalendarEvent[]> {
    assertGoogleCalendarTimezone(range.timezone);

    const accessToken = await this.fetchAccessToken();
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;

    do {
      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          this.options.calendarId
        )}/events`
      );
      url.searchParams.set("timeMin", range.startsAtFrom.toISOString());
      url.searchParams.set("timeMax", range.startsAtTo.toISOString());
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("orderBy", "startTime");
      url.searchParams.set("showDeleted", "false");
      url.searchParams.set("maxResults", "2500");
      url.searchParams.set("timeZone", range.timezone);

      if (pageToken) {
        url.searchParams.set("pageToken", pageToken);
      }

      const response = await this.fetchFn(url.toString(), {
        method: "GET",
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      });
      const responseText = await response.text();

      if (!response.ok) {
        throw new Error(
          `Google Calendar events request failed with ${response.status}: ${responseText.slice(0, 500)}`
        );
      }

      const body = responseText ? JSON.parse(responseText) : {};
      const items = Array.isArray(body.items) ? body.items : [];

      for (const item of items) {
        const event = parseGoogleCalendarEvent(item, range.timezone);

        if (
          event &&
          event.startsAt >= range.startsAtFrom &&
          event.startsAt < range.startsAtTo
        ) {
          events.push(event);
        }
      }

      pageToken = typeof body.nextPageToken === "string" ? body.nextPageToken : undefined;
    } while (pageToken);

    return events.sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());
  }

  private async fetchAccessToken(): Promise<string> {
    const response = await this.fetchFn(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded"
      },
      body: this.createAccessTokenRequestBody()
    });
    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(
        `Google OAuth token request failed with ${response.status}: ${responseText.slice(0, 500)}`
      );
    }

    const body = responseText ? JSON.parse(responseText) : {};
    const accessToken = typeof body.access_token === "string" ? body.access_token : undefined;

    if (!accessToken) {
      throw new Error("Google OAuth token response did not include an access token.");
    }

    return accessToken;
  }

  private createAccessTokenRequestBody(): string {
    const authentication = this.options.authentication;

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
      assertion: createServiceAccountAssertion(
        authentication,
        this.options.now?.() ?? Date.now()
      )
    }).toString();
  }
}

function createServiceAccountAssertion(
  authentication: Extract<
    GoogleCalendarAuthentication,
    { type: "service-account" }
  >,
  nowMs: number
): string {
  const issuedAt = Math.floor(nowMs / 1000);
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
  const signature = signer.sign(authentication.privateKey).toString("base64url");

  return `${unsignedToken}.${signature}`;
}

function encodeBase64UrlJson(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function toGoogleCalendarEventBody(
  draft: CalendarEventDraft,
  options: GoogleCalendarEventSinkOptions
): Record<string, unknown> {
  const endsAt = new Date(
    draft.startsAt.getTime() + options.defaultDurationMinutes * 60 * 1000
  );

  return {
    summary: draft.title,
    description: draft.notes,
    start: {
      dateTime: toGoogleDateTime(draft.startsAt, draft.timezone),
      timeZone: draft.timezone
    },
    end: {
      dateTime: toGoogleDateTime(endsAt, draft.timezone),
      timeZone: draft.timezone
    },
    extendedProperties: {
      private: {
        hermesScheduleEventId: draft.sourceId
      }
    }
  };
}

function toGoogleDateTime(date: Date, timezone: string): string {
  assertGoogleCalendarTimezone(timezone);

  const local = formatLocalDateTime(date, timezone);
  return `${local.date}T${local.time}:00+09:00`;
}

function parseGoogleCalendarEvent(
  value: unknown,
  timezone: string
): CalendarEvent | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const event = value as {
    id?: unknown;
    status?: unknown;
    summary?: unknown;
    description?: unknown;
    htmlLink?: unknown;
    start?: {
      dateTime?: unknown;
      date?: unknown;
    };
  };

  if (event.status === "cancelled" || typeof event.id !== "string") {
    return undefined;
  }

  const startsAt = parseGoogleEventStart(event.start, timezone);

  if (!startsAt) {
    return undefined;
  }

  return {
    provider: "google",
    externalEventId: event.id,
    title: typeof event.summary === "string" && event.summary.trim()
      ? event.summary.trim()
      : "(제목 없음)",
    startsAt,
    timezone,
    notes: typeof event.description === "string" && event.description.trim()
      ? event.description.trim()
      : undefined,
    url: typeof event.htmlLink === "string" ? event.htmlLink : undefined
  };
}

function parseGoogleEventStart(
  start: { dateTime?: unknown; date?: unknown } | undefined,
  timezone: string
): Date | undefined {
  if (!start) {
    return undefined;
  }

  if (typeof start.dateTime === "string") {
    const parsed = new Date(start.dateTime);

    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }

  if (typeof start.date === "string") {
    try {
      return parseLocalDateTime({
        localDate: start.date,
        localTime: "00:00",
        timezone
      });
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function assertGoogleCalendarTimezone(timezone: string): void {
  if (timezone !== "Asia/Seoul") {
    throw new Error("Google Calendar sync currently supports Asia/Seoul schedules only.");
  }
}
