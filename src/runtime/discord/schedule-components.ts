import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle
} from "discord.js";
import { formatLocalDateTime } from "../../application";

type DateAction = "year" | "month" | "day" | "early" | "late" | "continue";

export interface ScheduleDatePickerState {
  action: DateAction;
  date: string;
  userId: string;
}

export function buildScheduleDatePicker(userId: string, date: string) {
  const { year, month, day } = parseDate(date);
  const lastDay = daysInMonth(year, month);
  const firstDay = day > 25 ? 26 : 1;
  const lastVisibleDay = day > 25 ? lastDay : 25;
  const firstYear = Math.max(1000, Math.min(9975, year - 12));
  const customId = (action: DateAction) => `schedule:date:${action}:${date}:${userId}`;
  const yearSelect = new StringSelectMenuBuilder()
    .setCustomId(customId("year"))
    .setPlaceholder("연도")
    .addOptions(Array.from({ length: 25 }, (_, index) => {
      const value = firstYear + index;
      return { label: `${value}년`, value: String(value), default: value === year };
    }));
  const monthSelect = new StringSelectMenuBuilder()
    .setCustomId(customId("month"))
    .setPlaceholder("월")
    .addOptions(Array.from({ length: 12 }, (_, index) => ({
      label: `${index + 1}월`, value: String(index + 1), default: index + 1 === month
    })));
  const daySelect = new StringSelectMenuBuilder()
    .setCustomId(customId("day"))
    .setPlaceholder("일")
    .addOptions(Array.from({ length: lastVisibleDay - firstDay + 1 }, (_, index) => {
      const value = firstDay + index;
      return {
        label: `${value}일 (${weekday(toDate(year, month, value))})`,
        value: String(value), default: value === day
      };
    }));

  return {
    content: `일정 날짜: ${date} (${weekday(date)})`,
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(yearSelect),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(monthSelect),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(daySelect),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(customId("early"))
          .setLabel("1-25일").setStyle(ButtonStyle.Secondary).setDisabled(day <= 25),
        new ButtonBuilder().setCustomId(customId("late"))
          .setLabel(`26-${lastDay}일`).setStyle(ButtonStyle.Secondary).setDisabled(day > 25),
        new ButtonBuilder().setCustomId(customId("continue"))
          .setLabel("다음").setStyle(ButtonStyle.Primary)
      )
    ]
  };
}

export function parseScheduleDatePicker(customId: string): ScheduleDatePickerState | undefined {
  const match = /^schedule:date:(year|month|day|early|late|continue):(\d{4}-\d{2}-\d{2}):([^:]+)$/.exec(customId);
  if (!match) return undefined;

  try {
    parseDate(match[2]);
    return { action: match[1] as DateAction, date: match[2], userId: match[3] };
  } catch {
    return undefined;
  }
}

export function selectScheduleDate(state: ScheduleDatePickerState, value?: string): string {
  let { year, month, day } = parseDate(state.date);
  if (state.action === "early") day = 1;
  else if (state.action === "late") day = 26;
  else if (state.action !== "continue") {
    if (!value || !/^\d+$/.test(value)) throw new Error("날짜를 다시 선택해주세요.");
    const selected = Number(value);
    if (state.action === "year") {
      const firstYear = Math.max(1000, Math.min(9975, year - 12));
      if (selected < firstYear || selected > firstYear + 24) throw new Error("연도를 다시 선택해주세요.");
      year = selected;
    } else if (state.action === "month") {
      if (selected < 1 || selected > 12) throw new Error("월을 다시 선택해주세요.");
      month = selected;
    } else {
      const firstDay = day > 25 ? 26 : 1;
      const lastDay = day > 25 ? daysInMonth(year, month) : 25;
      if (selected < firstDay || selected > lastDay) throw new Error("일을 다시 선택해주세요.");
      day = selected;
    }
  }

  return toDate(year, month, Math.min(day, daysInMonth(year, month)));
}

export function buildScheduleModal(date: string, timezone: string, now = new Date()): ModalBuilder {
  parseDate(date);
  const local = formatLocalDateTime(now, timezone);
  const [currentHour, currentMinute] = local.time.split(":").map(Number);
  const title = new TextInputBuilder().setCustomId("title")
    .setPlaceholder("예: 병원 예약").setRequired(true).setMaxLength(100)
    .setStyle(TextInputStyle.Short);
  const hour = new StringSelectMenuBuilder().setCustomId("hour").setPlaceholder("시")
    .setRequired(true).setMinValues(1).setMaxValues(1)
    .addOptions(Array.from({ length: 24 }, (_, value) => ({
      label: `${pad(value)}시`, value: pad(value), default: value === currentHour
    })));
  const minute = new StringSelectMenuBuilder().setCustomId("minute").setPlaceholder("분")
    .setRequired(true).setMinValues(1).setMaxValues(1)
    .addOptions(Array.from({ length: 12 }, (_, index) => {
      const value = index * 5;
      return {
        label: `${pad(value)}분`, value: pad(value),
        default: value === Math.floor(currentMinute / 5) * 5
      };
    }));
  const notes = new TextInputBuilder().setCustomId("notes")
    .setPlaceholder("선택 입력").setRequired(false).setMaxLength(300)
    .setStyle(TextInputStyle.Paragraph);

  return new ModalBuilder().setCustomId(`schedule:add:${date}`)
    .setTitle(`일정 추가 (${date})`)
    .addLabelComponents(
      new LabelBuilder().setLabel("일정").setTextInputComponent(title),
      new LabelBuilder().setLabel("시").setDescription(timezone).setStringSelectMenuComponent(hour),
      new LabelBuilder().setLabel("분").setStringSelectMenuComponent(minute),
      new LabelBuilder().setLabel("메모").setTextInputComponent(notes)
    );
}

function parseDate(date: string): { year: number; month: number; day: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("날짜가 올바르지 않습니다.");
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("날짜가 올바르지 않습니다.");
  }
  const [year, month, day] = date.split("-").map(Number);
  if (year < 1000) throw new Error("연도가 올바르지 않습니다.");
  return { year, month, day };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function weekday(date: string): string {
  return new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00.000Z`));
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
