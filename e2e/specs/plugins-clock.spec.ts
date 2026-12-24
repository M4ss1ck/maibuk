import type { FrameLocator, Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  expectTabContained,
  leaveFrame,
  pressUntilFocused,
  tabTo,
  tabToEither,
} from "../support/keyboard";
import { runPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Clock";
const PLUGIN_ID = "maibuk-clock";
const PAGE_ID = "clock";

const DESCRIPTION = "Time your work with a Pomodoro cycle, a Timer, a Stopwatch, and Alarms.";

const TOGGLE_COMMAND = "Start or pause the Timer";

const NOTIFICATIONS_OFF = "Notifications are off, so Alerts show only inside Maibuk.";

const LENGTH = "0:05";

const ENDED = "Timer ended";

const ALERT = "Clock: Timer. Your 0:05 Timer ended.";

const primaryNav = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });
const navOption = (page: Page, name: string) =>
  primaryNav(page).getByRole("option", { name: new RegExp(`^${name}`) });
const enableSwitch = (page: Page) =>
  page.getByRole("switch", { name: `Enable ${PLUGIN_NAME}`, exact: true });
const cardTrigger = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) });

const clockFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="page"] iframe');
const frameElement = (page: Page) => page.locator('[data-plugin-frame="page"] iframe');

const tabPanel = (page: Page, name: string) =>
  clockFrame(page).getByRole("tabpanel", { name: new RegExp(`^${name}`) });

const lengthField = (page: Page, name: string) =>
  clockFrame(page).getByRole("spinbutton", { name, exact: true });

const timerTime = (page: Page) => clockFrame(page).locator("#timer-time");

async function secondsShown(page: Page): Promise<number> {
  const text = await timerTime(page).textContent();
  return text === null || text === "" ? Number.POSITIVE_INFINITY : secondsOf(text);
}

function secondsOf(text: string): number {
  return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

const TOGGLE_POMODORO_COMMAND = "Start or pause the Pomodoro";

const SKIP_POMODORO_COMMAND = "Skip to the next Pomodoro or break";

const POMODORO_OF_CYCLE = "Pomodoro 1 of 4";

const POMODORO_LENGTH = "25:00";

const SHORT_BREAK_LENGTH = "5:00";

const POMODOROS_TODAY_NONE = "Pomodoros today: 0";
const POMODOROS_TODAY = "Pomodoros today: 1";

const POMODORO_SECONDS = 25 * 60;

const currentPhase = (page: Page) => clockFrame(page).locator(".cycle-step.now .step-label");

const pomodoroTime = (page: Page) => clockFrame(page).locator("#pomodoro-time");

async function secondsLeft(page: Page): Promise<number> {
  const text = await pomodoroTime(page).textContent();
  return text === null ? Number.POSITIVE_INFINITY : secondsOf(text);
}

const POMODORO_SETTINGS_COMMAND = "Pomodoro settings";

const settingsDialog = (page: Page) =>
  clockFrame(page).getByRole("dialog", { name: POMODORO_SETTINGS_COMMAND, exact: true });

const pomodoroLengthField = (page: Page) =>
  settingsDialog(page).getByRole("spinbutton", { name: "Pomodoro (minutes)", exact: true });

const MINUTES_RANGE = "Between 1 and 99 minutes";

const lengthsRow = (page: Page) =>
  clockFrame(page).getByRole("button", { name: /^Pomodoro settings, / });

const lengthsSummary = (minutes: number) => `${minutes} · 5 · 15 min`;

const TOGGLE_STOPWATCH_COMMAND = "Start or pause the Stopwatch";

const LAP_STOPWATCH_COMMAND = "Mark a Lap";

const lapsTable = (page: Page) => clockFrame(page).getByRole("table");

const lapRows = (page: Page) => lapsTable(page).locator("tbody tr");

const elapsedTime = (page: Page) => clockFrame(page).locator("#stopwatch-digits");

async function elapsedSeconds(page: Page): Promise<number> {
  const text = await elapsedTime(page).textContent();
  return text === null ? 0 : secondsOf(text);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function clockTime(hour: number, minute: number, hourCycle: 12 | 24 = 24): string {
  const mm = String(minute).padStart(2, "0");
  if (hourCycle === 24) return `${String(hour).padStart(2, "0")}:${mm}`;
  const hours = hour % 12 === 0 ? 12 : hour % 12;
  return `${hours}:${mm} ${hour < 12 ? "AM" : "PM"}`;
}

const NOW = new Date();

const AHEAD = new Date(NOW.getTime() + 2 * 60_000);
const ALARM_HOUR = AHEAD.getHours();
const ALARM_MINUTE = AHEAD.getMinutes();
const ALARM_TIME = clockTime(ALARM_HOUR, ALARM_MINUTE);

const EDITED_MINUTE = ALARM_MINUTE === 59 ? 58 : ALARM_MINUTE + 1;
const EDITED_TIME = clockTime(ALARM_HOUR, EDITED_MINUTE);

const ALARM_WEEKDAY = WEEKDAYS[(NOW.getDay() + 3) % 7];

const ALARM_LABEL = "Wake up";

const NO_ALARMS = "No alarms yet.";

const addAlarmButton = (page: Page) =>
  clockFrame(page).getByRole("button", { name: "Add alarm", exact: true });

const alarmForm = (page: Page, name: "Add alarm" | `Edit ${string}`) =>
  clockFrame(page).getByRole("dialog", { name, exact: true });

const HOUR_RANGE = "Between 0 and 23";

const deleteConfirm = (page: Page) =>
  clockFrame(page).getByRole("alertdialog", { name: "Delete this alarm?", exact: true });

const alarmSwitch = (page: Page, time: string) =>
  clockFrame(page).getByRole("switch", { name: `Alarm ${time}`, exact: true });

async function setAlarmNumber(page: Page, field: Locator, value: number): Promise<void> {
  await tabToEither(page, field, { max: 20 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(String(value));
  await page.keyboard.press("Tab");
}

async function runHostCommand(page: Page, label: string): Promise<void> {
  await leaveFrame(page, frameElement(page));
  await runPaletteCommand(page, label);
}

async function openPluginsSection(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tree = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
  const pluginsEntry = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
  await expect(tree).toBeVisible();
  await tabTo(page, tree.getByRole("row").first(), { max: 12, backwards: true });
  await expectFocusWithin(tree);
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function turnOn(page: Page): Promise<void> {
  await openPluginsSection(page);
  const trigger = cardTrigger(page);
  await expect(trigger).toBeVisible();
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(page.getByText(DESCRIPTION)).toBeVisible();
  const toggle = enableSwitch(page);
  await tabTo(page, toggle, { max: 12 });
  await page.keyboard.press("Space");
  await expect(toggle).toBeChecked();
  await expect(page.getByRole("dialog", { name: "Review access" })).toHaveCount(0);
  await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 20_000 });
}

async function openClockPage(
  page: Page,
  opensOn = "Pomodoro",
  shot: string | null = null
): Promise<void> {
  await runPaletteCommand(page, "Open Clock");
  await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/${PAGE_ID}$`));
  await expect(page.getByRole("heading", { name: PLUGIN_NAME, level: 1 })).toBeVisible();
  const tabs = clockFrame(page).getByRole("tablist", { name: "Clock sections" });
  await expect(tabs).toBeVisible();
  if (shot !== null) await capture(page, shot);
  await expect(tabs.getByRole("tab", { name: opensOn, exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
    { timeout: 15_000 }
  );
  await expect(tabPanel(page, opensOn)).toBeVisible({ timeout: 15_000 });
}

async function openTimerTab(page: Page): Promise<void> {
  const tabList = clockFrame(page).getByRole("tablist", { name: "Clock sections" });
  const pomodoroTab = tabList.getByRole("tab", { name: "Pomodoro", exact: true });
  const timerTab = tabList.getByRole("tab", { name: "Timer", exact: true });
  await tabTo(page, pomodoroTab, { max: 60 });
  await page.keyboard.press("ArrowRight");
  await expect(timerTab).toHaveAttribute("aria-selected", "true");
  await expect(lengthField(page, "Seconds")).toBeVisible({ timeout: 15_000 });
}

async function openStopwatchTab(page: Page): Promise<void> {
  const tabList = clockFrame(page).getByRole("tablist", { name: "Clock sections" });
  const pomodoroTab = tabList.getByRole("tab", { name: "Pomodoro", exact: true });
  const timerTab = tabList.getByRole("tab", { name: "Timer", exact: true });
  const stopwatchTab = tabList.getByRole("tab", { name: "Stopwatch", exact: true });
  await tabTo(page, pomodoroTab, { max: 60 });
  await page.keyboard.press("ArrowRight");
  await expect(timerTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(stopwatchTab).toHaveAttribute("aria-selected", "true");
  await expect(tabPanel(page, "Stopwatch")).toBeVisible({ timeout: 15_000 });
  await expect(elapsedTime(page)).toHaveText("00:00:00", { timeout: 15_000 });
}

async function openAlarmsTab(page: Page): Promise<void> {
  const tabList = clockFrame(page).getByRole("tablist", { name: "Clock sections" });
  const pomodoroTab = tabList.getByRole("tab", { name: "Pomodoro", exact: true });
  const alarmsTab = tabList.getByRole("tab", { name: "Alarms", exact: true });
  await tabTo(page, pomodoroTab, { max: 60 });
  await page.keyboard.press("End");
  await expect(alarmsTab).toHaveAttribute("aria-selected", "true");
  await expect(tabPanel(page, "Alarms")).toBeVisible({ timeout: 15_000 });
  await expect(clockFrame(page).getByText(NO_ALARMS, { exact: true })).toBeVisible({
    timeout: 15_000,
  });
}

async function setLength(page: Page, name: string, value: number): Promise<void> {
  const field = lengthField(page, name);
  await tabTo(page, field, { max: 60 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(String(value));
  await page.keyboard.press("Enter");
}

const SECTIONS = ["Pomodoro", "Timer", "Stopwatch", "Alarms"] as const;

const MIN_TAP = 44;

async function boxOf(
  target: Locator,
  name: string
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error(`${name} draws no box, so it is no tap target`);
  return box;
}

async function expectThumbSized(target: Locator, name: string): Promise<void> {
  const box = await boxOf(target, name);
  expect(box.width, `${name} width`).toBeGreaterThanOrEqual(MIN_TAP);
  expect(box.height, `${name} height`).toBeGreaterThanOrEqual(MIN_TAP);
}

test.use({
  library: "empty",
  plugins: [PLUGIN_ID],
  builtInPlugins: [{ id: PLUGIN_ID }],
});

test.describe("Clock Timer @wf:plugins-clock-timer @chromium-only", () => {
  test("a 5-second Timer starts, pauses and resumes from its Command, and ends with the announcement and the notice @sc:plugin.maibuk-clock.openClock @sc:plugin.maibuk-clock.toggleTimer", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page);
    await openTimerTab(page);

    await expect(clockFrame(page).getByText(NOTIFICATIONS_OFF, { exact: true })).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Allow notifications", exact: true })
    ).toBeVisible();
    await capture(page, "clock-timer-page");

    await setLength(page, "Minutes", 0);
    await setLength(page, "Seconds", 5);
    const start = clockFrame(page).getByRole("button", { name: `Start ${LENGTH}`, exact: true });
    await expect(start).toBeVisible();
    await tabTo(page, start, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(timerTime(page)).toHaveText("0:04", { timeout: 5_000 });
    await expect(clockFrame(page).getByText("1 minute left", { exact: true })).toBeVisible();

    await runHostCommand(page, TOGGLE_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Resume", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByText(ENDED, { exact: true })).toHaveCount(0);
    const paused = await timerTime(page).textContent();
    expect(paused).toMatch(/^0:0[0-4]$/);

    await runHostCommand(page, TOGGLE_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Pause", exact: true })
    ).toBeVisible();
    const pausedSeconds = secondsOf(paused ?? "");
    await expect
      .poll(() => secondsShown(page), { timeout: 5_000 })
      .toBeLessThanOrEqual(pausedSeconds);

    await expect(page.getByRole("status").filter({ hasText: ALERT })).toBeVisible({
      timeout: 10_000,
    });
    await expect(clockFrame(page).getByText(ENDED, { exact: true })).toBeVisible();
    await expect(clockFrame(page).getByText(NOTIFICATIONS_OFF, { exact: true })).toBeVisible();
    await expect(lengthField(page, "Seconds")).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: `Start ${LENGTH}`, exact: true })
    ).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Reset", exact: true })
    ).toBeVisible();
    await capture(page, "clock-timer-ended");
  });
});

test.describe("Clock Pomodoro @wf:plugins-clock-pomodoro @chromium-only", () => {
  test("the Pomodoro runs from its tab and pauses, resumes, skips and resets from its Commands @sc:plugin.maibuk-clock.togglePomodoro @sc:plugin.maibuk-clock.skipPomodoro", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page, "Pomodoro", "clock-opens-on");

    await expect(currentPhase(page)).toHaveText("Pomodoro");
    await expect(clockFrame(page).getByText(POMODORO_OF_CYCLE, { exact: true })).toBeVisible();
    await expect(pomodoroTime(page)).toHaveText(POMODORO_LENGTH);
    await expect(clockFrame(page).getByText(POMODOROS_TODAY_NONE, { exact: true })).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Start", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Skip", exact: true })).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Reset Cycle", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await capture(page, "clock-pomodoro-idle");

    await tabTo(page, clockFrame(page).getByRole("button", { name: "Start", exact: true }), {
      max: 12,
    });
    await page.keyboard.press("Enter");
    await expect(
      clockFrame(page).getByRole("button", { name: "Pause", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Start", exact: true })).toHaveCount(
      0
    );
    await expect.poll(() => secondsLeft(page), { timeout: 5_000 }).toBeLessThan(POMODORO_SECONDS);

    await runHostCommand(page, TOGGLE_POMODORO_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Resume", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    const paused = await secondsLeft(page);
    expect(paused).toBeLessThan(POMODORO_SECONDS);

    await runHostCommand(page, TOGGLE_POMODORO_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Pause", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await expect.poll(() => secondsLeft(page), { timeout: 5_000 }).toBeLessThan(paused);

    await runHostCommand(page, SKIP_POMODORO_COMMAND);
    await expect(currentPhase(page)).toHaveText("Short break");
    await expect(clockFrame(page).getByText(POMODORO_OF_CYCLE, { exact: true })).toBeVisible();
    await expect(pomodoroTime(page)).toHaveText(SHORT_BREAK_LENGTH);
    await expect(clockFrame(page).getByText(POMODOROS_TODAY, { exact: true })).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Start", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await capture(page, "clock-pomodoro-short-break");

    const reset = clockFrame(page).getByRole("button", { name: "Reset Cycle", exact: true });
    await tabTo(page, reset, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(currentPhase(page)).toHaveText("Pomodoro");
    await expect(clockFrame(page).getByText(POMODORO_OF_CYCLE, { exact: true })).toBeVisible();
    await expect(pomodoroTime(page)).toHaveText(POMODORO_LENGTH);
    await expect(clockFrame(page).getByText(POMODOROS_TODAY, { exact: true })).toBeVisible();
    await expect(
      clockFrame(page).getByRole("button", { name: "Start", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await capture(page, "clock-pomodoro-reset");
  });

  test("the Pomodoro settings dialog opens from the lengths row, refuses 100 minutes, saves 30, and reopens from its Command @sc:plugin.maibuk-clock.openPomodoroSettings", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page);

    await expect(lengthsRow(page)).toContainText(lengthsSummary(25));
    await tabToEither(page, lengthsRow(page), { max: 12 });
    await capture(page, "clock-pomodoro-settings-row");
    await page.keyboard.press("Enter");

    const settings = settingsDialog(page);
    await expect(settings).toBeVisible();
    await capture(page, "clock-pomodoro-settings-dialog");
    const minutes = pomodoroLengthField(page);
    await expect(minutes).toBeFocused();
    await expect(minutes).toHaveValue("25");
    await expectTabContained(page, settings);
    await tabToEither(page, minutes, { max: 20 });
    await expect(minutes).toBeFocused();

    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("100");
    const save = settings.getByRole("button", { name: "Save", exact: true });
    await tabToEither(page, save, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(settings.getByText(MINUTES_RANGE, { exact: true })).toBeVisible();
    await expect(settings).toBeVisible();
    await expect(minutes).toBeFocused();
    await capture(page, "clock-pomodoro-settings-error");

    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("30");
    await tabToEither(page, save, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(settings).toBeHidden();
    await expect(lengthsRow(page)).toBeFocused();
    await expect(lengthsRow(page)).toContainText(lengthsSummary(30));
    await expect(pomodoroTime(page)).toHaveText("30:00");

    await tabToEither(page, clockFrame(page).getByRole("tab", { name: "Pomodoro", exact: true }));
    await page.keyboard.press("ArrowRight");
    await expect(tabPanel(page, "Pomodoro")).toBeHidden();
    await runHostCommand(page, POMODORO_SETTINGS_COMMAND);
    await expect(tabPanel(page, "Pomodoro")).toBeVisible({ timeout: 15_000 });
    await expect(tabPanel(page, "Timer")).toBeHidden();
    await expect(settings).toBeVisible();
    await expect(minutes).toHaveValue("30");
    await expect(minutes).toBeFocused();
    await capture(page, "clock-pomodoro-settings-command");
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await expect(lengthsRow(page)).toBeFocused();
    await expect(pomodoroTime(page)).toHaveText("30:00");

    await page.setViewportSize({ width: 360, height: 760 });
    await page.keyboard.press("Enter");
    await expect(settings).toBeVisible();
    await capture(page, "clock-pomodoro-settings-narrow");
  });
});

test.describe("Clock Stopwatch @wf:plugins-clock-stopwatch @chromium-only", () => {
  test("the Stopwatch runs from its tab, marks Laps and pauses, resumes and resets from its Commands @sc:plugin.maibuk-clock.toggleStopwatch @sc:plugin.maibuk-clock.lapStopwatch", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page);
    await openStopwatchTab(page);

    const start = clockFrame(page).getByRole("button", { name: "Start", exact: true });
    await expect(elapsedTime(page)).toHaveText("00:00:00");
    await expect(start).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Lap", exact: true })).toHaveCount(0);
    await expect(clockFrame(page).getByRole("button", { name: "Reset", exact: true })).toHaveCount(
      0
    );
    await expect(lapsTable(page)).toHaveCount(0);
    await capture(page, "clock-stopwatch-idle");

    await tabTo(page, start, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(
      clockFrame(page).getByRole("button", { name: "Pause", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Start", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Lap", exact: true })).toBeVisible();
    await expect.poll(() => elapsedSeconds(page), { timeout: 10_000 }).toBeGreaterThan(0);

    const lap = clockFrame(page).getByRole("button", { name: "Lap", exact: true });
    await tabTo(page, lap, { max: 4, backwards: true });
    await page.keyboard.press("Enter");
    await expect(lapsTable(page)).toBeVisible();
    await expect(lapRows(page)).toHaveCount(1);

    await runHostCommand(page, TOGGLE_STOPWATCH_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Resume", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Pause", exact: true })).toHaveCount(
      0
    );
    await expect(clockFrame(page).getByRole("button", { name: "Lap", exact: true })).toHaveCount(0);
    const paused = (await elapsedTime(page).textContent()) ?? "";
    expect(secondsOf(paused)).toBeGreaterThan(0);
    await page.waitForTimeout(1_500);
    await expect(elapsedTime(page)).toHaveText(paused);

    await runHostCommand(page, TOGGLE_STOPWATCH_COMMAND);
    await expect(
      clockFrame(page).getByRole("button", { name: "Pause", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Resume", exact: true })).toHaveCount(
      0
    );
    await runHostCommand(page, LAP_STOPWATCH_COMMAND);
    await expect(lapRows(page)).toHaveCount(2);
    await capture(page, "clock-stopwatch-laps");

    await runHostCommand(page, TOGGLE_STOPWATCH_COMMAND);
    const reset = clockFrame(page).getByRole("button", { name: "Reset", exact: true });
    await expect(reset).toBeVisible();
    await tabTo(page, reset, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(elapsedTime(page)).toHaveText("00:00:00");
    await expect(
      clockFrame(page).getByRole("button", { name: "Start", exact: true })
    ).toBeVisible();
    await expect(clockFrame(page).getByRole("button", { name: "Reset", exact: true })).toHaveCount(
      0
    );
    await expect(lapsTable(page)).toHaveCount(0);
    await capture(page, "clock-stopwatch-reset");

    await page.reload();
    await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 20_000 });
    await openClockPage(page, "Stopwatch");
    await expect(elapsedTime(page)).toHaveText("00:00:00", { timeout: 15_000 });
  });
});

test.describe("Clock Alarms @wf:plugins-clock-alarms @chromium-only", () => {
  test("an Alarm added from its form, moved by Edit, switched off and on, and deleted returns the tab to empty", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page);
    await openAlarmsTab(page);

    await expect(addAlarmButton(page)).toBeVisible();
    await capture(page, "clock-alarms-empty");

    await tabToEither(page, addAlarmButton(page), { max: 30 });
    await page.keyboard.press("Enter");
    const add = alarmForm(page, "Add alarm");
    await expect(add).toBeVisible();
    await expectFocusWithin(add);
    await expect(add.getByRole("textbox", { name: "Label", exact: true })).toBeFocused();
    await expectTabContained(page, add);
    await tabToEither(page, add.getByRole("button", { name: "Save", exact: true }), { max: 20 });
    await page.keyboard.press("Tab");
    await expectFocusWithin(add);
    await page.keyboard.press("Tab");
    await expect(add.getByRole("spinbutton", { name: "Hour", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(add).toBeHidden();
    await expect(addAlarmButton(page)).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(add).toBeVisible();
    const hour = add.getByRole("spinbutton", { name: "Hour", exact: true });
    await setAlarmNumber(page, hour, 24);
    await tabToEither(page, add.getByRole("button", { name: "Save", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(add.getByText(HOUR_RANGE, { exact: true })).toBeVisible();
    await expect(add).toBeVisible();
    await expect(hour).toBeFocused();
    await expect(hour).toHaveValue("24");
    await capture(page, "clock-alarms-form-error");

    await setAlarmNumber(
      page,
      add.getByRole("spinbutton", { name: "Hour", exact: true }),
      ALARM_HOUR
    );
    await setAlarmNumber(
      page,
      add.getByRole("spinbutton", { name: "Minute", exact: true }),
      ALARM_MINUTE
    );
    await tabToEither(page, add.getByRole("textbox", { name: "Label", exact: true }), { max: 20 });
    await page.keyboard.type(ALARM_LABEL);
    const weekday = add.getByRole("checkbox", { name: ALARM_WEEKDAY, exact: true });
    await tabToEither(page, weekday, { max: 20 });
    await page.keyboard.press("Space");
    await expect(weekday).toBeChecked();
    await capture(page, "clock-alarms-form");

    await tabToEither(page, add.getByRole("button", { name: "Save", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(add).toBeHidden();
    await expect(clockFrame(page).getByText(ALARM_TIME, { exact: true })).toBeVisible();
    await expect(clockFrame(page).getByText(ALARM_LABEL, { exact: true })).toBeVisible();
    await expect(clockFrame(page).locator(".alarm-repeat")).toHaveAttribute(
      "aria-label",
      ALARM_WEEKDAY
    );
    await expect(clockFrame(page).getByText(NO_ALARMS, { exact: true })).toBeHidden();
    const toggle = alarmSwitch(page, ALARM_TIME);
    await expect(toggle).toBeChecked();
    await capture(page, "clock-alarms-added");

    const editButton = clockFrame(page).getByRole("button", {
      name: `Edit ${ALARM_TIME}`,
      exact: true,
    });
    await tabToEither(page, editButton, { max: 30 });
    await page.keyboard.press("Enter");
    const edit = alarmForm(page, `Edit ${ALARM_TIME}`);
    await expect(edit).toBeVisible();
    await expect(edit.getByRole("spinbutton", { name: "Hour", exact: true })).toHaveValue(
      String(ALARM_HOUR).padStart(2, "0")
    );
    await expect(edit.getByRole("spinbutton", { name: "Minute", exact: true })).toHaveValue(
      String(ALARM_MINUTE).padStart(2, "0")
    );
    await expect(edit.getByRole("textbox", { name: "Label", exact: true })).toHaveValue(
      ALARM_LABEL
    );
    await setAlarmNumber(
      page,
      edit.getByRole("spinbutton", { name: "Minute", exact: true }),
      EDITED_MINUTE
    );
    await tabToEither(page, edit.getByRole("button", { name: "Save", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(edit).toBeHidden();
    await expect(clockFrame(page).getByText(EDITED_TIME, { exact: true })).toBeVisible();
    await expect(clockFrame(page).getByText(ALARM_TIME, { exact: true })).toHaveCount(0);

    const editedToggle = alarmSwitch(page, EDITED_TIME);
    await expect(editedToggle).toBeChecked();
    await tabTo(page, editedToggle, { max: 4, backwards: true });
    await page.keyboard.press("Space");
    await expect(editedToggle).not.toBeChecked();
    await page.keyboard.press("Space");
    await expect(editedToggle).toBeChecked();
    await capture(page, "clock-alarms-edited");

    const removeButton = clockFrame(page).getByRole("button", {
      name: `Delete ${EDITED_TIME}`,
      exact: true,
    });
    await tabTo(page, removeButton, { max: 4 });
    await page.keyboard.press("Enter");
    const confirm = deleteConfirm(page);
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText(`Alarm ${EDITED_TIME} will be deleted.`);
    await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await capture(page, "clock-alarms-delete-confirm");
    await page.keyboard.press("Escape");
    await expect(confirm).toBeHidden();
    await expect(removeButton).toBeFocused();
    await expect(editedToggle).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(confirm).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(confirm.getByRole("button", { name: "Delete", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(confirm).toBeHidden();
    await expect(clockFrame(page).getByText(NO_ALARMS, { exact: true })).toBeVisible();
    await expect(editedToggle).toHaveCount(0);
    await expect(clockFrame(page).getByText(ALARM_LABEL, { exact: true })).toHaveCount(0);
    await capture(page, "clock-alarms-deleted");

    await expect(addAlarmButton(page)).toBeFocused();
    await page.setViewportSize({ width: 900, height: 560 });
    await page.keyboard.press("Enter");
    const shortForm = alarmForm(page, "Add alarm");
    await expect(shortForm).toBeVisible();
    await capture(page, "clock-alarms-form-short", { around: [shortForm] });
  });
});

test.describe("Clock 24-hour clock @wf:plugins-clock-alarms @chromium-only", () => {
  test("the 24-hour clock is on by default, its switches turn 12-hour times on in the tab and the editor, and a reload keeps the choice", async ({
    page,
  }) => {
    await turnOn(page);
    await openClockPage(page);
    await openAlarmsTab(page);

    const tabSwitch = clockFrame(page).locator("#alarms-hour-cycle");
    await expect(tabSwitch).toHaveAccessibleName("24-hour clock");
    await expect(tabSwitch).toBeChecked();
    await tabToEither(page, addAlarmButton(page), { max: 30 });
    await page.keyboard.press("Enter");
    const add = alarmForm(page, "Add alarm");
    await expect(add).toBeVisible();
    await setAlarmNumber(
      page,
      add.getByRole("spinbutton", { name: "Hour", exact: true }),
      ALARM_HOUR
    );
    await setAlarmNumber(
      page,
      add.getByRole("spinbutton", { name: "Minute", exact: true }),
      ALARM_MINUTE
    );
    const weekday = add.getByRole("checkbox", { name: ALARM_WEEKDAY, exact: true });
    await tabToEither(page, weekday, { max: 20 });
    await page.keyboard.press("Space");
    await tabToEither(page, add.getByRole("button", { name: "Save", exact: true }), { max: 20 });
    await page.keyboard.press("Enter");
    await expect(add).toBeHidden();
    const time24 = clockTime(ALARM_HOUR, ALARM_MINUTE, 24);
    const time12 = clockTime(ALARM_HOUR, ALARM_MINUTE, 12);
    await expect(clockFrame(page).getByText(time24, { exact: true })).toBeVisible();

    await tabToEither(page, tabSwitch, { max: 10 });
    await page.keyboard.press("Space");
    await expect(tabSwitch).not.toBeChecked();
    await expect(clockFrame(page).getByText(time12, { exact: true })).toBeVisible();
    await capture(page, "clock-alarms-12-hour");

    const editButton = clockFrame(page).getByRole("button", {
      name: `Edit ${time12}`,
      exact: true,
    });
    await tabToEither(page, editButton, { max: 30 });
    await page.keyboard.press("Enter");
    await expect(alarmForm(page, `Edit ${time12}`)).toBeVisible();
    const edit = clockFrame(page).getByRole("dialog");
    const hour = edit.getByRole("spinbutton", { name: "Hour", exact: true });
    await expect(hour).toHaveValue(String(ALARM_HOUR % 12 === 0 ? 12 : ALARM_HOUR % 12));
    const meridiem = ALARM_HOUR < 12 ? "AM" : "PM";
    await expect(edit.getByRole("radio", { name: meridiem, exact: true })).toBeChecked();
    await capture(page, "clock-alarms-form-12-hour");

    const editorSwitch = edit.getByRole("switch", { name: "24-hour clock", exact: true });
    await tabToEither(page, editorSwitch, { max: 20 });
    await page.keyboard.press("Space");
    await expect(editorSwitch).toBeChecked();
    await expect(hour).toHaveValue(String(ALARM_HOUR).padStart(2, "0"));
    await expect(edit.getByRole("radio")).toHaveCount(0);
    await expect(alarmForm(page, `Edit ${time24}`)).toBeVisible();
    await expect(tabSwitch).toBeChecked();

    await page.keyboard.press("Space");
    await expect(editorSwitch).not.toBeChecked();
    await page.keyboard.press("Escape");
    await expect(clockFrame(page).getByRole("dialog")).toHaveCount(0);
    await expect(tabSwitch).not.toBeChecked();

    await page.reload();
    await expect(navOption(page, PLUGIN_NAME)).toBeVisible({ timeout: 20_000 });
    await openClockPage(page, "Alarms");
    await expect(tabSwitch).not.toBeChecked({ timeout: 15_000 });
    await expect(clockFrame(page).getByText(time12, { exact: true })).toBeVisible();

    await page.setViewportSize({ width: 420, height: 800 });
    const nextAlarm = clockFrame(page).locator("#next-alarm");
    const format = clockFrame(page).locator(".alarms-format");
    const panel = tabPanel(page, "Alarms");
    await expect(nextAlarm).toBeVisible();
    await expect
      .poll(async () => {
        const [line, group] = await Promise.all([nextAlarm.boundingBox(), format.boundingBox()]);
        return line !== null && group !== null && group.y >= line.y + line.height - 1;
      })
      .toBe(true);
    const [group, box] = await Promise.all([format.boundingBox(), panel.boundingBox()]);
    expect(group).not.toBeNull();
    expect(box).not.toBeNull();
    if (group !== null && box !== null) {
      expect(Math.abs(group.x + group.width - (box.x + box.width))).toBeLessThanOrEqual(1);
    }
    await capture(page, "clock-alarms-12-hour-narrow");
  });
});

test.describe("Clock on a phone @touch @wf:plugins-clock-phone", () => {
  test.use({ pluginApprovals: [{ pluginId: PLUGIN_ID, granted: ["system-notifications"] }] });

  test("the Frame stacks its side card below the hero with thumb-sized targets @touch", async ({
    page,
  }) => {
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menu).toBeVisible({ timeout: 60_000 });
    await menu.tap();
    const navigation = page.getByRole("dialog", { name: "Primary navigation" });
    await navigation.getByRole("option", { name: /^Clock/ }).tap();
    await expect(page).toHaveURL(new RegExp(`/plugin/${PLUGIN_ID}/${PAGE_ID}$`));
    const tabs = clockFrame(page).getByRole("tablist", { name: "Clock sections" });
    await expect(tabs).toBeVisible({ timeout: 20_000 });

    await tabs.getByRole("tab", { name: "Pomodoro", exact: true }).tap();
    const pomodoro = tabPanel(page, "Pomodoro");
    await expect(pomodoro).toBeVisible({ timeout: 15_000 });
    const hero = await boxOf(pomodoro.locator(".hero"), "the hero");
    const side = await boxOf(pomodoro.locator(".side"), "the side card");
    expect(side.y).toBeGreaterThan(hero.y + hero.height);

    for (const name of SECTIONS) {
      await expectThumbSized(tabs.getByRole("tab", { name, exact: true }), name);
    }
    await expectThumbSized(pomodoro.getByRole("button", { name: "Start", exact: true }), "Start");
    await expectThumbSized(
      pomodoro.getByRole("button", { name: "Reset Cycle", exact: true }),
      "Reset Cycle"
    );
    await expectThumbSized(pomodoro.getByRole("button", { name: "Skip", exact: true }), "Skip");
    await capture(page, "clock-phone-pomodoro");

    const stopwatchTab = tabs.getByRole("tab", { name: "Stopwatch", exact: true });
    await stopwatchTab.tap();
    await expect(tabPanel(page, "Stopwatch")).toBeVisible();
    await expect(stopwatchTab).toHaveAttribute("aria-selected", "true");
    await expect(pomodoro).toBeHidden();
    await capture(page, "clock-phone-stopwatch");
  });
});
