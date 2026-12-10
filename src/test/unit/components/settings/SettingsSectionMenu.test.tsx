import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsSectionId } from "@/components/settings/SettingsSection";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const { SettingsSectionMenu } = await import("@/components/settings/SettingsSectionMenu");

const present: SettingsSectionId[] = ["appearance", "general", "sync"];

function renderMenu(onJump: (section: SettingsSectionId) => void) {
  return render(
    <div>
      <SettingsSectionMenu present={present} current="appearance" progress={0} onJump={onJump} />
      <h2 tabIndex={-1} data-settings-section="sync">
        Sync
      </h2>
    </div>
  );
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.tab();
  await user.keyboard("{Enter}");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SettingsSectionMenu", () => {
  it("jumps when the menu closes after an item is chosen, without waiting for animation frames", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const onJump = vi.fn((section: SettingsSectionId) => {
      document.querySelector<HTMLElement>(`[data-settings-section="${section}"]`)?.focus({
        preventScroll: true,
      });
    });
    const user = userEvent.setup();
    renderMenu(onJump);

    await openMenu(user);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onJump).toHaveBeenCalledTimes(1));
    expect(onJump).toHaveBeenCalledWith("sync");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sync" })).toHaveFocus();
  });

  it("does not jump when the menu is dismissed with Escape, and focus returns to the trigger", async () => {
    const onJump = vi.fn();
    const user = userEvent.setup();
    renderMenu(onJump);
    const trigger = screen.getByRole("button", { name: "settings.outline.jumpTo" });

    await openMenu(user);
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(onJump).not.toHaveBeenCalled();
  });
});
