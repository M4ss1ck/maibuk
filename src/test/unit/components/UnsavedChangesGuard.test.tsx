import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, RouterProvider, createMemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSetCloseGuard, mockPlatform } = vi.hoisted(() => ({
  mockSetCloseGuard: vi.fn(),
  mockPlatform: { isWeb: false },
}));

vi.mock("@/lib/window/closeHandler", () => ({ setCloseGuard: mockSetCloseGuard }));
vi.mock("@/lib/platform", () => ({
  get IS_WEB() {
    return mockPlatform.isWeb;
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

import { UnsavedChangesGuard } from "@/components/ui/UnsavedChangesGuard";

type User = ReturnType<typeof userEvent.setup>;

const triggers = [
  { name: "Go to B", role: "link" as const },
  { name: "Back", role: "button" as const },
];

function NavigationButtons() {
  const navigate = useNavigate();
  return (
    <>
      <Link to="/b">Go to B</Link>
      <button type="button" onClick={() => navigate("/b")}>
        Back
      </button>
    </>
  );
}

function renderGuard({
  dirty = true,
  onSave = vi.fn().mockResolvedValue(true),
}: {
  dirty?: boolean;
  onSave?: () => Promise<boolean>;
} = {}) {
  const router = createMemoryRouter(
    [
      {
        path: "/a",
        element: (
          <>
            <h1>Page A</h1>
            <UnsavedChangesGuard dirty={dirty} onSave={onSave} />
            <NavigationButtons />
          </>
        ),
      },
      { path: "/b", element: <h1>Page B</h1> },
    ],
    { initialEntries: ["/a"] }
  );
  return { ...render(<RouterProvider router={router} />), onSave };
}

async function leave(user: User, trigger: (typeof triggers)[number]) {
  const control = await screen.findByRole(trigger.role, { name: trigger.name });
  control.focus();
  await user.keyboard("{Enter}");
}

async function choose(user: User, name: string) {
  const dialog = await screen.findByRole("dialog", { name: "common.unsavedChangesTitle" });
  const button = screen.getByRole("button", { name });
  expect(dialog.contains(button)).toBe(true);
  button.focus();
  await user.keyboard("{Enter}");
}

async function expectStayedOnA() {
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByText("Page A")).toBeInTheDocument();
  expect(screen.queryByText("Page B")).not.toBeInTheDocument();
}

beforeEach(() => {
  mockPlatform.isWeb = false;
  mockSetCloseGuard.mockClear();
});

describe.each(triggers)("UnsavedChangesGuard blocks $name navigation", (trigger) => {
  it("saves and leaves when Save resolves true", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });

    await leave(user, trigger);
    await choose(user, "common.save");

    await screen.findByText("Page B");
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("stays when Save resolves false", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(false);
    renderGuard({ onSave });

    await leave(user, trigger);
    await choose(user, "common.save");

    await expectStayedOnA();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("leaves without saving on Discard", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });

    await leave(user, trigger);
    await choose(user, "common.discard");

    await screen.findByText("Page B");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("closes the dialog and stays on Cancel", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });

    await leave(user, trigger);
    await choose(user, "common.cancel");

    await expectStayedOnA();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("closes the dialog and stays on Escape", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });

    await leave(user, trigger);
    await screen.findByRole("dialog", { name: "common.unsavedChangesTitle" });
    await user.keyboard("{Escape}");

    await expectStayedOnA();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("navigates without asking when not dirty", async () => {
    const user = userEvent.setup();
    renderGuard({ dirty: false });

    await leave(user, trigger);

    await screen.findByText("Page B");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("UnsavedChangesGuard desktop close", () => {
  function installedGuard(): () => Promise<boolean> {
    const guard = mockSetCloseGuard.mock.calls.at(-1)?.[0];
    expect(guard).toEqual(expect.any(Function));
    return guard as () => Promise<boolean>;
  }

  it("resolves true on Discard and shows the same dialog", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });
    const guard = installedGuard();

    const pending = guard();
    await choose(user, "common.discard");

    await expect(pending).resolves.toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("resolves false on Cancel", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    renderGuard({ onSave });
    const guard = installedGuard();

    const pending = guard();
    await screen.findByRole("dialog", { name: "common.unsavedChangesTitle" });
    await user.keyboard("{Escape}");

    await expect(pending).resolves.toBe(false);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("resolves by the Save result", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(false);
    renderGuard({ onSave });
    const guard = installedGuard();

    const pending = guard();
    await choose(user, "common.save");

    await expect(pending).resolves.toBe(false);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("removes the close guard when not dirty", () => {
    renderGuard({ dirty: false });
    expect(mockSetCloseGuard).toHaveBeenLastCalledWith(null);
  });
});

describe("UnsavedChangesGuard web window close", () => {
  it("asks before leaving only while dirty", () => {
    mockPlatform.isWeb = true;
    renderGuard({ dirty: false });
    const cleanEvent = new Event("beforeunload", { cancelable: true });
    expect(window.dispatchEvent(cleanEvent)).toBe(true);

    renderGuard({ dirty: true });
    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    expect(window.dispatchEvent(dirtyEvent)).toBe(false);
  });
});
