import { randomBytes, randomUUID } from "node:crypto";
import type { Locator, Page, Route } from "@playwright/test";
import { isFocusWithin, pressUntilFocused, tabTo } from "./keyboard";
import { type LibrarySeed, prepareDevice, seedSettings } from "./storage";
import { expect, launchOnFreshProfile, makeHermetic, test as base } from "./test";

export interface SyncAccount {
  email: string;
  password: string;
  passphrase: string;
}

interface SyncWorkerFixtures {
  syncServer: { url: string; superuserToken: string };
}

interface SyncFixtures {
  autoSync: boolean;
  syncUrl: string;
  account: SyncAccount;
  openDevice: (options?: { library?: LibrarySeed }) => Promise<Page>;
}

async function api(
  url: string,
  init: RequestInit & { token?: string; ignoreStatus?: number } = {}
): Promise<Response> {
  const { token, ignoreStatus, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: token } : {}),
    },
  });
  if (!res.ok && res.status !== ignoreStatus) {
    throw new Error(
      `sync server: ${rest.method ?? "GET"} ${new URL(url).pathname} -> ${res.status}`
    );
  }
  return res;
}

export async function deleteSyncAccount(
  syncServerUrl: string,
  superuserToken: string,
  accountId: string
): Promise<void> {
  await api(`${syncServerUrl}/api/collections/users/records/${accountId}`, {
    method: "DELETE",
    token: superuserToken,
    ignoreStatus: 404,
  });
}

export const test = base.extend<SyncFixtures, SyncWorkerFixtures>({
  syncServer: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this destructuring; it has none.
    async ({}, use) => {
      const url = process.env.E2E_SYNC_URL;
      const email = process.env.E2E_SYNC_SUPERUSER_EMAIL;
      const password = process.env.E2E_SYNC_SUPERUSER_PASSWORD;
      if (!url || !email || !password) {
        throw new Error("No sync server: run the Sync lane with `pnpm test:e2e:sync`");
      }
      const res = await api(`${url}/api/collections/_superusers/auth-with-password`, {
        method: "POST",
        body: JSON.stringify({ identity: email, password }),
      });
      const { token } = (await res.json()) as { token: string };
      await use({ url, superuserToken: token });
    },
    { scope: "worker" },
  ],

  autoSync: [false, { option: true }],

  page: async ({ page, autoSync }, use) => {
    await seedSettings(page, { autoSync }, { once: true });
    await use(page);
  },

  syncUrl: async ({ syncServer }, use) => {
    await use(syncServer.url);
  },

  account: async ({ syncServer }, use) => {
    const account: SyncAccount = {
      email: `author-${randomUUID().slice(0, 12)}@maibuk.test`,
      password: randomBytes(12).toString("base64url"),
      passphrase: `pass-${randomBytes(9).toString("base64url")}`,
    };
    const res = await api(`${syncServer.url}/api/collections/users/records`, {
      method: "POST",
      token: syncServer.superuserToken,
      body: JSON.stringify({
        email: account.email,
        password: account.password,
        passwordConfirm: account.password,
        verified: true,
      }),
    });
    const { id } = (await res.json()) as { id: string };
    await use(account);
    await deleteSyncAccount(syncServer.url, syncServer.superuserToken, id);
  },

  openDevice: async (
    {
      browser,
      browserName,
      persistentContext,
      autoSync,
      baseURL,
      viewport,
      locale,
      timezoneId,
      userAgent,
      deviceScaleFactor,
      isMobile,
      hasTouch,
    },
    use
  ) => {
    const closers: (() => Promise<void>)[] = [];
    await use(async ({ library = "empty" } = {}) => {
      const options = {
        baseURL,
        viewport,
        locale,
        timezoneId,
        userAgent,
        deviceScaleFactor,
        isMobile,
        hasTouch,
      };
      const device =
        persistentContext && browserName === "webkit"
          ? await launchOnFreshProfile(browser.browserType(), options)
          : await browser
              .newContext(options)
              .then((context) => ({ context, close: () => context.close() }));
      closers.push(device.close);
      const { context } = device;
      await makeHermetic(context);
      const page = await context.newPage();
      await prepareDevice(page, { library, tutorial: "dismissed" });
      await seedSettings(page, { autoSync }, { once: true });
      return page;
    });
    for (const close of closers) await close();
  },
});

export { expect };

async function typeOver(page: Page, text: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
}

export const syncSection = (page: Page): Locator =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: "Sync", level: 2 }) });

export const loginButton = (page: Page): Locator =>
  syncSection(page).getByRole("button", { name: "Log In", exact: true });

export const authDialog = (page: Page, title = "Log In"): Locator =>
  page.getByRole("dialog", { name: title });

export const syncButton = (page: Page): Locator =>
  syncSection(page).getByRole("button", { name: /^(Sync|Syncing\.\.\.)$/ });

export const passphraseDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "Enter Passphrase" });

export const logHeader = (scope: Page | Locator): Locator =>
  scope.getByRole("button", { name: /^Sync log/ });

export const logEntries = (scope: Page | Locator): Locator =>
  logHeader(scope).locator("xpath=..").locator("p");

export async function openSettings(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}

export async function gotoSettingsInApp(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.keyboard.press("s");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}

export async function fillAuthDialog(
  page: Page,
  syncUrl: string,
  { email, password }: Pick<SyncAccount, "email" | "password">,
  title = "Log In"
): Promise<void> {
  const dialog = authDialog(page, title);
  await expect(dialog).toBeVisible();
  await tabTo(page, dialog.getByRole("textbox", { name: "Server URL" }), { max: 10 });
  await typeOver(page, syncUrl);
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("textbox", { name: "Email" })).toBeFocused();
  await typeOver(page, email);
  await page.keyboard.press("Tab");
  await expect(dialog.getByLabel("Password", { exact: true })).toBeFocused();
  await typeOver(page, password);
  await tabTo(page, dialog.getByRole("button", { name: title, exact: true }), { max: 10 });
  await page.keyboard.press("Enter");
}

export async function signIn(page: Page, syncUrl: string, account: SyncAccount): Promise<void> {
  await openSettings(page);
  await tabTo(page, loginButton(page), { max: 80 });
  await page.keyboard.press("Enter");
  await fillAuthDialog(page, syncUrl, account);
  await expect(authDialog(page)).toBeHidden();
  await expect(syncSection(page).getByText(`Logged in as ${account.email}`)).toBeVisible();
}

export async function enterPassphrase(page: Page, passphrase: string): Promise<void> {
  const dialog = passphraseDialog(page);
  await expect(dialog).toBeVisible();
  const field = dialog.getByLabel("Encryption Passphrase");
  await expect(field).toBeFocused();
  await page.keyboard.type(passphrase);
  await page.keyboard.press("Enter");
  const close = dialog.getByRole("button", { name: "Close", exact: true }).last();
  await tabTo(page, close, { max: 10 });
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

export async function syncFromSettings(
  page: Page,
  { passphrase, until }: { passphrase?: string; until?: string | RegExp } = {}
): Promise<void> {
  await tabTo(page, syncButton(page), { max: 80 });
  await page.keyboard.press("Enter");
  if (passphrase) await enterPassphrase(page, passphrase);
  await expect(syncButton(page)).toHaveText("Sync", { timeout: 20_000 });
  if (until)
    await expect(logEntries(syncSection(page)).filter({ hasText: until }).first()).toBeVisible();
}

export async function signInAndSync(
  page: Page,
  syncUrl: string,
  account: SyncAccount,
  until?: string | RegExp
): Promise<void> {
  await signIn(page, syncUrl, account);
  await syncFromSettings(page, { passphrase: account.passphrase, until });
}

export async function chooseSyncOption(
  page: Page,
  select: "Scope" | "Direction",
  option: string
): Promise<void> {
  const trigger = syncSection(page).getByRole("button", { name: new RegExp(`${select}$`) });
  const backwards = await isFocusWithin(syncButton(page));
  await tabTo(page, trigger, { max: 80, backwards });
  await page.keyboard.press("Enter");
  const target = page.getByRole("option", { name: option, exact: true });
  await pressUntilFocused(page, "ArrowDown", target, { max: 8 }).catch(async () => {
    await pressUntilFocused(page, "ArrowUp", target, { max: 8 });
  });
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText(option);
}

const objectsRoute = (syncUrl: string) => `${syncUrl}/api/collections/objects/**`;

export async function failObjectsApi(
  page: Page,
  syncUrl: string,
  status = 503
): Promise<() => Promise<void>> {
  const handler = (route: Route) =>
    route.fulfill({ status, contentType: "text/plain", body: "Service Unavailable" });
  await page.context().route(objectsRoute(syncUrl), handler);
  return () => page.context().unroute(objectsRoute(syncUrl), handler);
}

export async function holdObjectsApi(
  page: Page,
  syncUrl: string
): Promise<{ held: Promise<void>; release: () => Promise<void> }> {
  let releaseAll!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseAll = resolve;
  });
  let arrived!: () => void;
  const held = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const handler = async (route: Route) => {
    arrived();
    await gate;
    await route.continue();
  };
  await page.context().route(objectsRoute(syncUrl), handler);
  return {
    held,
    release: async () => {
      releaseAll();
      await page.context().unroute(objectsRoute(syncUrl), handler);
    },
  };
}

export function countObjectsRequests(page: Page, syncUrl: string): () => number {
  let count = 0;
  page.context().on("request", (request) => {
    if (request.url().startsWith(`${syncUrl}/api/collections/objects/`)) count++;
  });
  return () => count;
}

export const bookCard = (page: Page, title: string): Locator =>
  page.getByRole("grid", { name: "Books" }).getByRole("row", { name: title });

export const chapterText = (page: Page): Locator =>
  page.getByRole("textbox", { name: /^Text of / });

export async function openHome(page: Page): Promise<void> {
  await openSettings(page);
  await page.keyboard.press("g");
  await page.keyboard.press("b");
  await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
}

export async function openFirstBook(page: Page, title: string, expected: string): Promise<void> {
  await openHome(page);
  await expect(bookCard(page, title)).toBeVisible();
  await page.keyboard.press("1");
  await expect(bookCard(page, title)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(chapterText(page)).toBeFocused();
  await expect(chapterText(page)).toContainText(expected);
}

export async function appendAndSave(page: Page, text: string): Promise<void> {
  await expect(chapterText(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

export async function deleteOpenBook(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const trigger = page.getByRole("button", { name: "Book Settings" });
  await tabTo(page, trigger, { max: 80, backwards: true });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Book Settings" });
  await expect(dialog.getByRole("textbox", { name: "Book Title" })).toBeFocused();
  await tabTo(page, dialog.getByRole("button", { name: "Danger Zone" }));
  await page.keyboard.press("Enter");
  await tabTo(page, dialog.getByRole("button", { name: "Delete Book" }));
  await page.keyboard.press("Enter");
  const confirm = dialog.getByRole("group", { name: /Are you sure you want to delete this book/ });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirm.getByRole("button", { name: "Yes, delete book" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
}
