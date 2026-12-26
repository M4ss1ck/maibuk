import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BackupSection } from "@/components/settings/BackupSection";
import { toast } from "@/components/ui/Toast";
import { useDataTableViewStore } from "@/features/data-table";
import { formatBackupDate } from "@/features/backup/utils";
import { useSettingsStore } from "@/features/settings/store";
import type { BackupAdapter, BackupEntry } from "@/lib/platform/types";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const {
  mockAdapter,
  mockTranslate,
  platformState,
  mockPickBackupDirectory,
  mockRequestBackupDirectory,
  mockForgetBackupDirectory,
  i18nState,
  mockGetDefaultBackupDirectory,
  mockCreateBackup,
} = vi.hoisted(() => ({
  mockAdapter: {
    location: "memory",
    saveBackup: vi.fn(),
    listBackups: vi.fn().mockResolvedValue([]),
    listBackupsPage: vi.fn().mockResolvedValue({
      entries: [],
      totalCount: 0,
      totalSizeBytes: 0,
      page: 1,
      pageSize: 10,
    }),
    readBackup: vi.fn(),
    deleteBackup: vi.fn(),
  } satisfies BackupAdapter,
  mockTranslate: vi.fn((key: string, options?: Record<string, unknown>) => {
    if (key.startsWith("backup.trigger.")) return key.replace("backup.trigger.", "");
    if (options && Object.keys(options).length > 0)
      return `${key}:${Object.values(options).join(":")}`;
    return key;
  }),
  i18nState: { language: "en" },
  platformState: { isDesktop: true, defaultDirectory: "/home/author/.config/maibuk/backups" },
  mockPickBackupDirectory: vi.fn(),
  mockRequestBackupDirectory: vi.fn(),
  mockForgetBackupDirectory: vi.fn(),
  mockCreateBackup: vi.fn(),
  mockGetDefaultBackupDirectory: vi.fn(),
}));

vi.mock("../../../../lib/platform", () => ({
  BACKUP_DIRECTORY_NOT_APPROVED: "BACKUP_DIRECTORY_NOT_APPROVED",
  createBackup: mockCreateBackup,
  pickBackupDirectory: mockPickBackupDirectory,
  requestBackupDirectory: mockRequestBackupDirectory,
  forgetBackupDirectory: mockForgetBackupDirectory,
  getOS: vi.fn().mockResolvedValue({ locale: vi.fn().mockResolvedValue("en-US") }),
  getDefaultBackupDirectory: mockGetDefaultBackupDirectory,
  IS_ANDROID: false,
  IS_TAURI: true,
  get IS_DESKTOP() {
    return platformState.isDesktop;
  },
}));

vi.mock("../../../../i18n", () => ({
  default: {
    language: "en",
    changeLanguage: vi.fn(),
    use: vi.fn().mockReturnThis(),
    init: vi.fn(),
  },
  detectSystemLocale: vi.fn().mockResolvedValue("en"),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({
    t: mockTranslate,
    i18n: i18nState,
  }),
}));

const MANUAL = "maibuk-backup-manual-2026-03-15T14-30-00.sql";
const DAILY = "maibuk-backup-daily-2026-03-14T09-05-03.sql";
const CLOSE = "maibuk-backup-close-2026-03-13T18-00-00.sql";

function entry(
  filename: string,
  trigger: BackupEntry["trigger"],
  createdAt: Date,
  sizeBytes = 1024
): BackupEntry {
  return { filename, trigger, createdAt, sizeBytes, checksum: "hash" };
}

function threeBackups(): BackupEntry[] {
  return [
    entry(MANUAL, "manual", new Date(2026, 2, 15, 14, 30, 0), 2048),
    entry(DAILY, "daily", new Date(2026, 2, 14, 9, 5, 3), 512),
    entry(CLOSE, "close", new Date(2026, 2, 13, 18, 0, 0), 1024),
  ];
}

function sixBackups(): BackupEntry[] {
  return Array.from({ length: 6 }, (_, index) =>
    entry(
      `maibuk-backup-manual-2026-03-${String(15 - index).padStart(2, "0")}T12-00-00.sql`,
      "manual",
      new Date(2026, 2, 15 - index, 12, 0, 0)
    )
  );
}

function eightBackups(): BackupEntry[] {
  const daily = Array.from({ length: 6 }, (_, index) =>
    entry(
      `maibuk-backup-daily-2026-03-${String(15 - index).padStart(2, "0")}T09-00-00.sql`,
      "daily",
      new Date(2026, 2, 15 - index, 9, 0, 0)
    )
  );
  return [
    ...daily,
    entry(MANUAL, "manual", new Date("2026-03-15T14:30:00.000Z")),
    entry(CLOSE, "close", new Date("2026-03-13T18:00:00.000Z")),
  ];
}

const BACKUPS_TABLE_ID = "settings.backups";

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 4000, width: 900 });
});
afterAll(() => {
  restoreVirtualizer();
});

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: "backup.title" });
}

function bodyRows(grid: HTMLElement): HTMLElement[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1")
    .sort(
      (left, right) =>
        Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
    );
}

function dataHeaders(grid: HTMLElement): HTMLElement[] {
  return within(grid)
    .getAllByRole("columnheader")
    .filter((header) => header.getAttribute("aria-label") !== "dataTable.rowActions");
}

function columnTexts(grid: HTMLElement, columnIndex: number): string[] {
  return bodyRows(grid).map(
    (row) => within(row).getAllByRole("gridcell")[columnIndex]?.textContent ?? ""
  );
}

async function focusCell(
  grid: HTMLElement,
  rowIndex: number,
  columnIndex: number
): Promise<HTMLElement> {
  const cell = within(bodyRows(grid)[rowIndex] as HTMLElement).getAllByRole("gridcell")[
    columnIndex
  ] as HTMLElement;
  cell.focus();
  await waitFor(() => expect(cell).toHaveAttribute("tabindex", "0"));
  return cell;
}

async function focusHeader(grid: HTMLElement, dataIndex: number): Promise<HTMLElement> {
  const header = dataHeaders(grid)[dataIndex] as HTMLElement;
  header.focus();
  await waitFor(() => expect(header).toHaveAttribute("tabindex", "0"));
  return header;
}

async function openRowMenu(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement,
  rowIndex: number
): Promise<HTMLElement> {
  const row = bodyRows(grid)[rowIndex] as HTMLElement;
  await user.click(within(row).getByRole("button", { name: "dataTable.rowActions" }));
  return screen.findByRole("menu", { name: "dataTable.rowActions" });
}

function rowCheckboxes(): HTMLElement[] {
  return screen.getAllByRole("checkbox", { name: "dataTable.selectRow" });
}

function selectAllCheckbox(): HTMLElement {
  return screen.getByRole("checkbox", { name: "dataTable.selectPage" });
}

function bulkBar(): HTMLElement {
  return screen.getByRole("region", { name: "dataTable.selectionBar" });
}

function bulkDeleteButton(): HTMLElement {
  return within(bulkBar()).getByRole("button", { name: "backup.deleteBackup" });
}

async function confirmBulkDelete(
  user: ReturnType<typeof userEvent.setup>,
  count: number
): Promise<void> {
  await user.click(bulkDeleteButton());
  expect(bulkBar()).toHaveTextContent(`dataTable.confirmBulk:backup.deleteBackup:${count}`);
  expect(mockAdapter.deleteBackup).not.toHaveBeenCalled();
  await user.click(within(bulkBar()).getByRole("button", { name: "dataTable.confirm" }));
}

describe("BackupSection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useDataTableViewStore.setState({ views: {} });
    i18nState.language = "en";
    platformState.isDesktop = true;
    mockCreateBackup.mockResolvedValue(mockAdapter);
    mockGetDefaultBackupDirectory.mockResolvedValue(platformState.defaultDirectory);
    mockPickBackupDirectory.mockResolvedValue(null);
    mockRequestBackupDirectory.mockResolvedValue(true);
    mockForgetBackupDirectory.mockResolvedValue(undefined);
    mockAdapter.listBackups.mockResolvedValue([]);
    mockAdapter.deleteBackup.mockResolvedValue(undefined);
    useSettingsStore.setState({
      backupRetention: 20,
      backupDirectory: null,
      backupListPage: 1,
      backupListPageSize: 10,
    });
  });

  it("pages through backups with the Data Table pager and keeps the page-size Select in the settings store", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ backupListPageSize: 5 });
    mockAdapter.listBackups.mockResolvedValue(sixBackups());
    render(<BackupSection />);
    const grid = await findGrid();

    expect(bodyRows(grid)).toHaveLength(5);
    expect(screen.getByText("dataTable.pagerPage:1:2")).toBeInTheDocument();

    const next = screen.getByRole("button", { name: "dataTable.pagerNext" });
    next.focus();
    await user.keyboard("{Enter}");

    expect(bodyRows(grid)).toHaveLength(1);
    expect(screen.getByText("dataTable.pagerPage:2:2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /backup\.itemsPerPage/ }));
    await user.click(screen.getByRole("option", { name: "10" }));

    await waitFor(() => expect(useSettingsStore.getState().backupListPageSize).toBe(10));
    expect(bodyRows(grid)).toHaveLength(6);
    expect(screen.getByText("dataTable.pagerPage:1:1")).toBeInTheDocument();
  });

  it("warns when the total backup size computed client-side exceeds the threshold", async () => {
    mockAdapter.listBackups.mockResolvedValue([
      entry(MANUAL, "manual", new Date(2026, 2, 15, 14, 30, 0), 300 * 1024 * 1024),
      entry(DAILY, "daily", new Date(2026, 2, 14, 9, 5, 3), 300 * 1024 * 1024),
    ]);
    render(<BackupSection />);

    await findGrid();
    await screen.findByText("backup.sizeWarning");
  });

  it("renders a close backup with its localized trigger", async () => {
    platformState.isDesktop = true;
    mockAdapter.listBackups.mockResolvedValueOnce([
      entry(
        "maibuk-backup-close-2026-03-15T14-30-00.sql",
        "close",
        new Date("2026-03-15T14:30:00.000Z")
      ),
    ]);

    render(<BackupSection />);

    await screen.findByText("close");
    expect(mockTranslate).toHaveBeenCalledWith("backup.trigger.close");
  });

  it("hides custom backup directory controls on Android", async () => {
    platformState.isDesktop = false;
    render(<BackupSection />);
    await screen.findByRole("button", { name: "backup.createBackup" });

    expect(screen.queryByLabelText("backup.directoryLabel")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "backup.chooseDirectory" })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "backup.createBackup" })).toBeInTheDocument();
  });

  it("opens the directory picker from the keyboard on desktop", async () => {
    platformState.isDesktop = true;
    const user = userEvent.setup();
    render(<BackupSection />);
    const choose = await screen.findByRole("button", {
      name: "backup.chooseDirectory",
    });
    choose.focus();
    await user.keyboard("{Enter}");
    expect(mockPickBackupDirectory).toHaveBeenCalledOnce();
  });

  it("renders backups in the Data Table grid", async () => {
    mockAdapter.listBackups.mockResolvedValue(threeBackups());
    render(<BackupSection />);

    const grid = await findGrid();
    expect(bodyRows(grid)).toHaveLength(3);
    expect(columnTexts(grid, 2)).toEqual(["manual", "daily", "close"]);
  });

  it("stacks the directory input and choose button on narrow containers", async () => {
    platformState.isDesktop = true;
    render(<BackupSection />);

    const choose = await screen.findByRole("button", { name: "backup.chooseDirectory" });
    const row = choose.parentElement;
    expect(row).not.toBeNull();
    expect(row).toHaveClass("flex-col", "@sm:flex-row");
  });

  describe("backup directory", () => {
    beforeEach(() => {
      vi.spyOn(document, "hasFocus").mockReturnValue(true);
    });

    async function renderWithDirectoryField() {
      const user = userEvent.setup();
      render(<BackupSection />);
      const input = await screen.findByLabelText("backup.directoryLabel");
      const shown = useSettingsStore.getState().backupDirectory ?? platformState.defaultDirectory;
      await waitFor(() => expect(input).toHaveValue(shown));
      await waitFor(() => expect(mockGetDefaultBackupDirectory).toHaveBeenCalled());
      await act(async () => {});
      return { user, input };
    }

    async function typeDirectory(
      user: ReturnType<typeof userEvent.setup>,
      input: HTMLElement,
      path: string
    ) {
      input.focus();
      await user.clear(input);
      if (path) await user.type(input, path);
    }

    it("shows the directory backups are saved in when no custom one is set", async () => {
      const { input } = await renderWithDirectoryField();

      expect(input).toHaveValue(platformState.defaultDirectory);
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
    });

    it("opens the folder picker at the custom directory", async () => {
      useSettingsStore.setState({ backupDirectory: "/mnt/backups" });
      const user = userEvent.setup();
      render(<BackupSection />);

      const choose = await screen.findByRole("button", { name: "backup.chooseDirectory" });
      choose.focus();
      await user.keyboard("{Enter}");

      await waitFor(() => expect(mockPickBackupDirectory).toHaveBeenCalledWith("/mnt/backups"));
    });

    it("opens the folder picker at the default directory when none is set", async () => {
      const { user } = await renderWithDirectoryField();
      const choose = screen.getByRole("button", { name: "backup.chooseDirectory" });
      choose.focus();
      await user.keyboard("{Enter}");

      await waitFor(() =>
        expect(mockPickBackupDirectory).toHaveBeenCalledWith(platformState.defaultDirectory)
      );
    });

    it("moving from a typed path to Choose folder starts the picker there without saving it", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      await user.tab();
      expect(screen.getByRole("button", { name: "backup.chooseDirectory" })).toHaveFocus();
      await user.keyboard("{Enter}");

      await waitFor(() => expect(mockPickBackupDirectory).toHaveBeenCalledWith("/mnt/typed"));
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
    });

    it("commits the typed path once focus leaves Choose folder too", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      await user.tab();
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
      await user.tab();

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/typed"));
      expect(mockRequestBackupDirectory).toHaveBeenCalledOnce();
    });

    it("keeps the draft when a native window takes focus", async () => {
      vi.spyOn(document, "hasFocus").mockReturnValue(false);
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      input.blur();

      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
      expect(input).toHaveValue("/mnt/typed");
    });

    it("returns to the typed path when the picker is cancelled", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      await user.click(screen.getByRole("button", { name: "backup.chooseDirectory" }));

      await waitFor(() => expect(input).toHaveFocus());
      expect(input).toHaveValue("/mnt/typed");
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
    });

    it("keeps focus while typing and asks for approval only on Enter", async () => {
      i18nState.language = "es";
      const { user, input } = await renderWithDirectoryField();

      input.focus();
      await user.keyboard("x");
      expect(input).toHaveFocus();

      await typeDirectory(user, input, "/mnt/custom backups");
      expect(input).toHaveFocus();
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
      expect(mockGetDefaultBackupDirectory).toHaveBeenCalledTimes(1);

      await user.keyboard("{Enter}");

      expect(mockRequestBackupDirectory).toHaveBeenCalledWith("/mnt/custom backups", "es");
      await waitFor(() =>
        expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/custom backups")
      );
      await waitFor(() => expect(mockCreateBackup).toHaveBeenLastCalledWith("/mnt/custom backups"));
      expect(input).toHaveFocus();
      expect(screen.getByRole("button", { name: "backup.createBackup" })).toBeInTheDocument();
    });

    it("commits the typed path on Enter but not while an IME is composing", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      fireEvent.keyDown(input, { key: "Enter", isComposing: true });
      fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
      expect(input).toHaveValue("/mnt/typed");

      await user.keyboard("{Enter}");
      await waitFor(() =>
        expect(mockRequestBackupDirectory).toHaveBeenCalledWith("/mnt/typed", "en")
      );
    });

    it("asks for approval when the field loses focus", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      input.blur();

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/typed"));
      expect(mockRequestBackupDirectory).toHaveBeenCalledOnce();
    });

    it("asks once when the native confirmation blurs the field mid-commit", async () => {
      let answer: ((approved: boolean) => void) | undefined;
      mockRequestBackupDirectory.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            answer = resolve;
          })
      );
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/typed");
      await user.keyboard("{Enter}");
      input.blur();
      answer?.(true);

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/typed"));
      expect(mockRequestBackupDirectory).toHaveBeenCalledOnce();
    });

    it("changes nothing when the author declines the native confirmation", async () => {
      mockRequestBackupDirectory.mockResolvedValue(false);
      useSettingsStore.setState({ backupDirectory: "/mnt/current" });
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/home/author/.ssh");
      await user.keyboard("{Enter}");

      await waitFor(() => expect(input).toHaveValue("/mnt/current"));
      expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/current");
      expect(screen.queryByText("backup.directoryAccessFailed")).not.toBeInTheDocument();
    });

    it.each(["backups", "~/Backups", "./backups"])(
      "rejects the relative path %s without asking or saving",
      async (path) => {
        const { user, input } = await renderWithDirectoryField();

        await typeDirectory(user, input, path);
        await user.keyboard("{Enter}");

        expect(input).toHaveAccessibleDescription("backup.directoryNotAbsolute");
        expect(input).toBeInvalid();
        expect(input).toHaveValue(path);
        expect(input).toHaveFocus();
        expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
        expect(useSettingsStore.getState().backupDirectory).toBeNull();

        await typeDirectory(user, input, "/mnt/fixed");
        expect(input).not.toBeInvalid();
      }
    );

    it("shows an error when approval fails", async () => {
      mockRequestBackupDirectory.mockRejectedValue(new Error("BACKUP_DIRECTORY_INVALID"));
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/");
      await user.keyboard("{Enter}");

      await waitFor(() =>
        expect(input).toHaveAccessibleDescription("backup.directoryAccessFailed")
      );
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
    });

    it("falls back to the default directory and forgets the approval when the field is cleared", async () => {
      useSettingsStore.setState({ backupDirectory: "/mnt/custom" });
      const { user, input } = await renderWithDirectoryField();
      expect(input).toHaveValue("/mnt/custom");

      await typeDirectory(user, input, "");
      await user.keyboard("{Enter}");

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBeNull());
      expect(input).toHaveValue(platformState.defaultDirectory);
      await waitFor(() => expect(mockCreateBackup).toHaveBeenLastCalledWith(null));
      expect(mockForgetBackupDirectory).toHaveBeenCalledOnce();
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
    });

    it.each([
      ["typed back in", (dir: string) => dir],
      ["with a trailing slash", (dir: string) => `${dir}/`],
    ])("treats the default directory %s as the default", async (_label, variant) => {
      useSettingsStore.setState({ backupDirectory: "/mnt/custom" });
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, variant(platformState.defaultDirectory));
      await user.keyboard("{Enter}");

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBeNull());
      await waitFor(() => expect(mockCreateBackup).toHaveBeenLastCalledWith(null));
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
    });

    it("does not ask again for the current directory with a trailing slash", async () => {
      useSettingsStore.setState({ backupDirectory: "/mnt/custom" });
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "/mnt/custom/");
      await user.keyboard("{Enter}");

      expect(input).toHaveValue("/mnt/custom");
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
    });

    it("reverts an uncommitted draft and its error on Escape", async () => {
      const { user, input } = await renderWithDirectoryField();

      await typeDirectory(user, input, "relative");
      await user.keyboard("{Enter}");
      expect(input).toBeInvalid();
      await user.keyboard("{Escape}");

      expect(input).toHaveValue(platformState.defaultDirectory);
      expect(input).not.toBeInvalid();
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
    });

    it("updates the field and the store when a folder is picked", async () => {
      mockPickBackupDirectory.mockResolvedValue("/picked/backups");
      const user = userEvent.setup();
      render(<BackupSection />);

      await user.click(await screen.findByRole("button", { name: "backup.chooseDirectory" }));

      await waitFor(() =>
        expect(useSettingsStore.getState().backupDirectory).toBe("/picked/backups")
      );
      expect(await screen.findByLabelText("backup.directoryLabel")).toHaveValue("/picked/backups");
      expect(mockRequestBackupDirectory).not.toHaveBeenCalled();
    });

    it("picking the default folder goes back to the default", async () => {
      useSettingsStore.setState({ backupDirectory: "/mnt/custom" });
      mockPickBackupDirectory.mockResolvedValue(platformState.defaultDirectory);
      const { user } = await renderWithDirectoryField();

      await user.click(screen.getByRole("button", { name: "backup.chooseDirectory" }));

      await waitFor(() => expect(useSettingsStore.getState().backupDirectory).toBeNull());
      expect(mockForgetBackupDirectory).toHaveBeenCalledOnce();
    });

    describe("a saved directory this device never approved", () => {
      beforeEach(() => {
        useSettingsStore.setState({ backupDirectory: "/mnt/old" });
        mockCreateBackup.mockImplementation(async (dir: string | null) => {
          if (dir === "/mnt/old" && !mockRequestBackupDirectory.mock.calls.length) {
            throw new Error("BACKUP_DIRECTORY_NOT_APPROVED");
          }
          return mockAdapter;
        });
      });

      it("says so on the field and disables Create", async () => {
        const { input } = await renderWithDirectoryField();

        await waitFor(() =>
          expect(input).toHaveAccessibleDescription("backup.directoryNeedsApproval")
        );
        expect(screen.getByRole("button", { name: "backup.createBackup" })).toBeDisabled();
        expect(screen.queryByText("backup.loadFailed")).not.toBeInTheDocument();
      });

      it("asks again on Enter in the unchanged field, then reloads the Backups", async () => {
        const { user, input } = await renderWithDirectoryField();
        await waitFor(() => expect(input).toBeInvalid());

        input.focus();
        await user.keyboard("{Enter}");

        expect(mockRequestBackupDirectory).toHaveBeenCalledWith("/mnt/old", "en");
        await waitFor(() => expect(input).not.toBeInvalid());
        await waitFor(() =>
          expect(screen.getByRole("button", { name: "backup.createBackup" })).toBeEnabled()
        );
        expect(useSettingsStore.getState().backupDirectory).toBe("/mnt/old");
      });
    });

    it("shows a loading state instead of unmounting the controls while the directory changes", async () => {
      let resolveEntries: (() => void) | undefined;
      const { user, input } = await renderWithDirectoryField();

      mockAdapter.listBackups.mockImplementationOnce(
        () =>
          new Promise<BackupEntry[]>((resolve) => {
            resolveEntries = () => resolve(threeBackups());
          })
      );

      await typeDirectory(user, input, "/mnt/slow");
      await user.keyboard("{Enter}");

      await screen.findByText("common.loading");
      expect(screen.getByLabelText("backup.directoryLabel")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "backup.createBackup" })).toBeInTheDocument();

      resolveEntries?.();
      await findGrid();
    });
  });

  describe("Date column", () => {
    it("formats dates in the app language, not the browser's", async () => {
      i18nState.language = "es";
      mockAdapter.listBackups.mockResolvedValueOnce(threeBackups());
      render(<BackupSection />);

      const created = new Date(2026, 2, 14, 9, 5, 3);
      const shown = (language: string) => formatBackupDate(created, language).replace(/\s+/g, " ");
      await screen.findByText(shown("es"));
      expect(screen.queryByText(shown("en"))).not.toBeInTheDocument();
    });
  });

  describe("selecting backups", () => {
    let remaining: BackupEntry[];

    beforeEach(() => {
      remaining = threeBackups();
      mockAdapter.listBackups.mockImplementation(async () => [...remaining]);
      mockAdapter.deleteBackup.mockImplementation(async (filename: string) => {
        remaining = remaining.filter((backup) => backup.filename !== filename);
      });
    });

    it("gives each row a checkbox and shows no selection bar at first", async () => {
      render(<BackupSection />);
      const grid = await findGrid();

      expect(bodyRows(grid)).toHaveLength(3);
      expect(rowCheckboxes()).toHaveLength(3);
      expect(screen.getByRole("checkbox", { name: "dataTable.selectPage" })).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "dataTable.selectionBar" })
      ).not.toBeInTheDocument();
    });

    it("puts the checkbox column first in the header and in every row", async () => {
      render(<BackupSection />);
      const grid = await findGrid();

      const header = dataHeaders(grid)[0] as HTMLElement;
      expect(within(header).getByRole("checkbox")).toBeInTheDocument();
      for (const row of bodyRows(grid)) {
        const firstCell = within(row).getAllByRole("gridcell")[0] as HTMLElement;
        expect(within(firstCell).getByRole("checkbox")).toBeInTheDocument();
      }
    });

    it("selects a row with Space and shows the count with an inline Delete", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusCell(grid, 1, 0);
      await user.keyboard(" ");

      expect(rowCheckboxes()[1]).toBeChecked();
      expect(bulkBar()).toHaveTextContent("dataTable.selected:1");
      expect(bulkDeleteButton()).toBeInTheDocument();

      await user.keyboard(" ");
      expect(
        screen.queryByRole("region", { name: "dataTable.selectionBar" })
      ).not.toBeInTheDocument();
    });

    it("selects and clears the whole page from the header checkbox", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusHeader(grid, 0);
      await user.keyboard(" ");
      expect(rowCheckboxes().every((box) => (box as HTMLInputElement).checked)).toBe(true);
      expect(bulkBar()).toHaveTextContent("dataTable.selected:3");

      await user.keyboard(" ");
      expect(rowCheckboxes().some((box) => (box as HTMLInputElement).checked)).toBe(false);
      expect(
        screen.queryByRole("region", { name: "dataTable.selectionBar" })
      ).not.toBeInTheDocument();
    });

    it("shows the header checkbox as mixed when only some rows are selected", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusCell(grid, 0, 0);
      await user.keyboard(" ");

      expect(selectAllCheckbox()).toBePartiallyChecked();
    });

    it("asks before deleting; Escape cancels and returns focus to Delete", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();
      await focusHeader(grid, 0);
      await user.keyboard(" ");

      bulkDeleteButton().focus();
      await user.keyboard("{Enter}");

      expect(bulkBar()).toHaveTextContent("dataTable.confirmBulk:backup.deleteBackup:3");
      const confirm = within(bulkBar()).getByRole("button", { name: "dataTable.confirm" });
      await waitFor(() => expect(confirm).toHaveFocus());

      await user.keyboard("{Escape}");

      await waitFor(() =>
        expect(
          within(bulkBar()).queryByRole("button", { name: "dataTable.confirm" })
        ).not.toBeInTheDocument()
      );
      expect(bulkDeleteButton()).toHaveFocus();
      expect(mockAdapter.deleteBackup).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("deletes every selected backup from the keyboard, then clears the selection", async () => {
      const success = vi.spyOn(toast, "success");
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusCell(grid, 0, 0);
      await user.keyboard(" ");
      await focusCell(grid, 2, 0);
      await user.keyboard(" ");
      expect(bulkBar()).toHaveTextContent("dataTable.selected:2");

      bulkDeleteButton().focus();
      await user.keyboard("{Enter}");
      expect(bulkBar()).toHaveTextContent("dataTable.confirmBulk:backup.deleteBackup:2");
      expect(mockAdapter.deleteBackup).not.toHaveBeenCalled();
      const confirm = within(bulkBar()).getByRole("button", { name: "dataTable.confirm" });
      await waitFor(() => expect(confirm).toHaveFocus());
      await user.keyboard("{Enter}");

      await waitFor(() =>
        expect(mockAdapter.deleteBackup.mock.calls.map(([name]) => name)).toEqual([MANUAL, CLOSE])
      );
      expect(success).toHaveBeenCalledWith("backup.deletedCount:2");
      await waitFor(() =>
        expect(
          screen.queryByRole("region", { name: "dataTable.selectionBar" })
        ).not.toBeInTheDocument()
      );
      expect(mockAdapter.listBackups.mock.calls.length).toBeGreaterThan(1);
    });

    it("keeps deleting after a failure, reports the failures, and keeps them selected", async () => {
      const success = vi.spyOn(toast, "success");
      vi.spyOn(console, "error").mockImplementation(() => {});
      mockAdapter.deleteBackup.mockImplementation(async (filename: string) => {
        if (filename === DAILY) throw new Error("EACCES");
        remaining = remaining.filter((backup) => backup.filename !== filename);
      });
      const user = userEvent.setup();
      render(<BackupSection />);
      await findGrid();
      await user.click(selectAllCheckbox());

      await confirmBulkDelete(user, 3);

      await screen.findByText("backup.deleteSomeFailed:1");
      expect(mockAdapter.deleteBackup).toHaveBeenCalledTimes(3);
      expect(success).toHaveBeenCalledWith("backup.deletedCount:2");

      const errorDialog = screen.getByRole("dialog");
      await user.click(within(errorDialog).getByRole("button", { name: "backup.ok" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      expect(bulkBar()).toHaveTextContent("dataTable.selected:1");
      expect(rowCheckboxes()).toHaveLength(1);
      expect(rowCheckboxes()[0]).toBeChecked();
    });

    it("drops a selected backup that is deleted by a refresh", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusCell(grid, 0, 0);
      await user.keyboard(" ");
      expect(bulkBar()).toHaveTextContent("dataTable.selected:1");

      const menu = await openRowMenu(user, grid, 0);
      await user.click(within(menu).getByRole("menuitem", { name: "backup.deleteBackup" }));

      await waitFor(() => expect(columnTexts(grid, 2)).toEqual(["daily", "close"]));
      await waitFor(() =>
        expect(
          screen.queryByRole("region", { name: "dataTable.selectionBar" })
        ).not.toBeInTheDocument()
      );
    });
  });

  describe("row actions", () => {
    let remaining: BackupEntry[];

    beforeEach(() => {
      remaining = threeBackups();
      mockAdapter.listBackups.mockImplementation(async () => [...remaining]);
      mockAdapter.deleteBackup.mockImplementation(async (filename: string) => {
        remaining = remaining.filter((backup) => backup.filename !== filename);
      });
    });

    it("opens the restore confirm dialog from the row menu without restoring yet", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      const menu = await openRowMenu(user, grid, 0);
      await user.click(within(menu).getByRole("menuitem", { name: "backup.restoreBackup" }));

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("backup.restoreConfirm")).toBeInTheDocument();
      expect(mockAdapter.readBackup).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("button", { name: "backup.cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("deletes one backup from the row menu with the keyboard", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await focusCell(grid, 1, 4);
      await user.keyboard("{Enter}");
      const menu = await screen.findByRole("menu", { name: "dataTable.rowActions" });
      const deleteItem = within(menu).getByRole("menuitem", { name: "backup.deleteBackup" });
      for (let step = 0; step < 10 && document.activeElement !== deleteItem; step += 1) {
        await user.keyboard("{ArrowDown}");
      }
      expect(deleteItem).toHaveFocus();
      await user.keyboard("{Enter}");

      await waitFor(() => expect(mockAdapter.deleteBackup).toHaveBeenCalledWith(DAILY));
      await waitFor(() => expect(columnTexts(grid, 2)).toEqual(["manual", "close"]));
    });
  });

  describe("sorting", () => {
    beforeEach(() => {
      mockAdapter.listBackups.mockResolvedValue(threeBackups());
    });

    it("sorts by Date from the keyboard on the column header", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      const header = await focusHeader(grid, 1);
      await user.keyboard("{Enter}");
      expect(header).toHaveAttribute("aria-sort", "ascending");
      expect(columnTexts(grid, 1)).toEqual([
        formatBackupDate(new Date(2026, 2, 13, 18, 0, 0), "en"),
        formatBackupDate(new Date(2026, 2, 14, 9, 5, 3), "en"),
        formatBackupDate(new Date(2026, 2, 15, 14, 30, 0), "en"),
      ]);

      await user.keyboard("{Enter}");
      expect(header).toHaveAttribute("aria-sort", "descending");
      expect(columnTexts(grid, 1)).toEqual([
        formatBackupDate(new Date(2026, 2, 15, 14, 30, 0), "en"),
        formatBackupDate(new Date(2026, 2, 14, 9, 5, 3), "en"),
        formatBackupDate(new Date(2026, 2, 13, 18, 0, 0), "en"),
      ]);
    });

    it("sorts by Trigger from the keyboard on the column header", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      const header = await focusHeader(grid, 2);
      await user.keyboard("{Enter}");

      expect(header).toHaveAttribute("aria-sort", "ascending");
      expect(columnTexts(grid, 2)).toEqual(["close", "daily", "manual"]);
      expect(useDataTableViewStore.getState().views[BACKUPS_TABLE_ID]?.sort).toEqual([
        { columnId: "trigger", direction: "asc" },
      ]);
    });

    it("sorts by Size from the keyboard on the column header", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      const header = await focusHeader(grid, 3);
      await user.keyboard("{Enter}");

      expect(header).toHaveAttribute("aria-sort", "ascending");
      expect(columnTexts(grid, 3)).toEqual(["512 B", "1 KB", "2 KB"]);
      expect(useDataTableViewStore.getState().views[BACKUPS_TABLE_ID]?.sort).toEqual([
        { columnId: "sizeBytes", direction: "asc" },
      ]);
    });
  });

  describe("filtering", () => {
    beforeEach(() => {
      mockAdapter.listBackups.mockResolvedValue([
        entry(MANUAL, "manual", new Date("2026-03-15T14:30:00.000Z")),
        entry(DAILY, "daily", new Date("2026-03-14T09:05:03.000Z")),
        entry(CLOSE, "close", new Date("2026-03-13T18:00:00.000Z")),
      ]);
    });

    it("filters by Trigger with the facet in the Filters dialog from the keyboard", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await user.click(screen.getByRole("button", { name: "dataTable.filters" }));
      const dialog = await screen.findByRole("dialog", { name: "dataTable.filters" });
      const listbox = within(dialog).getByRole("listbox", { name: "backup.columnTrigger" });
      for (let step = 0; step < 10 && !listbox.contains(document.activeElement); step += 1) {
        await user.tab();
      }
      const daily = within(dialog).getByRole("option", { name: /daily/ });
      for (let step = 0; step < 10 && document.activeElement !== daily; step += 1) {
        await user.keyboard("{ArrowDown}");
      }
      expect(daily).toHaveFocus();
      await user.keyboard(" ");

      await user.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "dataTable.filters" })).not.toBeInTheDocument()
      );

      expect(columnTexts(grid, 2)).toEqual(["daily"]);
      expect(
        useDataTableViewStore.getState().views[BACKUPS_TABLE_ID]?.filter.columns.trigger
      ).toEqual({
        kind: "facet",
        values: ["daily"],
      });
    });

    it("filters by a date range typed into the Filters dialog", async () => {
      const user = userEvent.setup();
      render(<BackupSection />);
      const grid = await findGrid();

      await user.click(screen.getByRole("button", { name: "dataTable.filters" }));
      const dialog = await screen.findByRole("dialog", { name: "dataTable.filters" });
      const from = within(dialog).getByLabelText("dataTable.dateFrom:backup.columnDate");
      const to = within(dialog).getByLabelText("dataTable.dateTo:backup.columnDate");
      await user.click(from);
      await user.type(from, "2026-03-14");
      await user.click(to);
      await user.type(to, "2026-03-15");

      await user.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "dataTable.filters" })).not.toBeInTheDocument()
      );

      expect(columnTexts(grid, 2)).toEqual(["daily"]);
      expect(
        useDataTableViewStore.getState().views[BACKUPS_TABLE_ID]?.filter.columns.createdAt
      ).toEqual({ kind: "date-range", from: "2026-03-14", to: "2026-03-15" });
    });
  });

  describe("bulk delete of all matching backups", () => {
    it("shows the matching count in the bulk bar confirm before deleting them", async () => {
      const success = vi.spyOn(toast, "success");
      const user = userEvent.setup();
      let remaining = eightBackups();
      const dailyFilenames = remaining
        .filter((backup) => backup.trigger === "daily")
        .map((backup) => backup.filename);
      mockAdapter.listBackups.mockImplementation(async () => [...remaining]);
      mockAdapter.deleteBackup.mockImplementation(async (filename: string) => {
        remaining = remaining.filter((backup) => backup.filename !== filename);
      });
      useSettingsStore.setState({ backupListPageSize: 5 });
      render(<BackupSection />);
      const grid = await findGrid();

      await user.click(screen.getByRole("button", { name: "dataTable.filters" }));
      const dialog = await screen.findByRole("dialog", { name: "dataTable.filters" });
      await user.click(within(dialog).getByRole("option", { name: /daily/ }));
      await user.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "dataTable.filters" })).not.toBeInTheDocument()
      );
      expect(bodyRows(grid)).toHaveLength(5);

      await user.click(selectAllCheckbox());
      const offer = screen.getByRole("button", { name: "dataTable.selectAllMatching:6" });
      await user.click(offer);
      expect(bulkBar()).toHaveTextContent("dataTable.allMatchingSelected:6");

      await user.click(bulkDeleteButton());
      expect(bulkBar()).toHaveTextContent("dataTable.confirmBulk:backup.deleteBackup:6");
      expect(mockAdapter.deleteBackup).not.toHaveBeenCalled();

      await user.click(within(bulkBar()).getByRole("button", { name: "dataTable.confirm" }));

      await waitFor(() =>
        expect(mockAdapter.deleteBackup.mock.calls.map(([name]) => name)).toEqual(dailyFilenames)
      );
      expect(success).toHaveBeenCalledWith("backup.deletedCount:6");
      expect(screen.queryByText("backup.noBackups")).not.toBeInTheDocument();
    });
  });
});
