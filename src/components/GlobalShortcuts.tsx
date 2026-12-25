import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { useShortcuts } from "@/lib/shortcuts";
import { useFocusCommands } from "@/lib/focus-commands";
import { cyclePanes, installArrowNavigation } from "@/lib/arrow-navigation";
import { ShortcutsHelpDialog } from "@/components/ShortcutsHelpDialog";
import { ShortcutEditorDialog } from "@/components/shortcuts/ShortcutEditorDialog";
import { PassphraseDialog } from "@/components/sync/PassphraseDialog";
import { ReleaseNotesDialog } from "@/components/releases/ReleaseNotesDialog";
import { noticeMessage } from "@/components/dictation/dictation-messages";
import { toast } from "@/components/ui/Toast";
import { getDictation } from "@/features/dictation/runtime";
import { cycleDictationLanguage } from "@/features/dictation/language";
import { useDictationStore } from "@/features/dictation/store";
import { useCommandPaletteStore } from "@/features/command-palette";
import { useReleaseStore } from "@/features/releases/store";
import { canStartUpdate, useUpdateStore } from "@/features/update/store";
import { useThemeStore, getCycledTheme } from "@/features/theme";
import { useSettingsStore } from "@/features/settings/store";
import { useSyncStore } from "@/features/sync/store";
import { useNoteStore } from "@/features/notes";
import { useSyncFlow } from "@/features/sync/useSyncFlow";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import { IS_DESKTOP } from "@/lib/platform";
import { requestTutorial } from "@/features/tutorial/controller";
import { sectionForPath } from "@/features/tutorial/sections";

export function GlobalShortcuts() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const bundleType = useUpdateStore((state) => state.bundleType);
  const hasNewerRelease = useReleaseStore((state) => state.newerReleases.length > 0);
  const updatePossible = bundleType !== "unknown" && hasNewerRelease;
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [showShortcutEditor, setShowShortcutEditor] = useState(false);
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const hideKeyboardHints = useSettingsStore((state) => state.hideKeyboardHints);
  const setHideKeyboardHints = useSettingsStore((state) => state.setHideKeyboardHints);
  const alwaysOnTop = useSettingsStore((state) => state.alwaysOnTop);
  const setAlwaysOnTop = useSettingsStore((state) => state.setAlwaysOnTop);
  const dictationSupported = useDictationStore((state) => state.support?.supported === true);
  const dictationEnabled = useDictationStore((state) => state.enabled);

  const {
    showPassphraseDialog,
    closePassphraseDialog,
    completePassphraseFlow,
    syncAllWithSessionPassphrase,
    syncBookWithSessionPassphrase,
    syncNoteWithSessionPassphrase,
  } = useSyncFlow();

  useFocusCommands();

  useEffect(() => installArrowNavigation(), []);

  useEffect(() => {
    if (useDictationStore.getState().support?.supported === false) return;
    let cancelled = false;
    void getDictation()
      .then((runtime) => {
        if (cancelled) return;
        runtime.setNotifier((notice) => {
          const message = noticeMessage(notice, t);
          if (message.toast) toast[message.toast.variant](message.toast.text);
          if (message.announce) useDictationStore.setState({ announcement: message.announce });
        });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to install the Dictation notifier:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  useShortcuts([
    {
      id: "global.gotoProjects",
      onTrigger: () => {
        if (location.pathname !== "/") {
          navigate("/");
        }
      },
    },
    {
      id: "global.gotoSettings",
      onTrigger: () => {
        if (location.pathname !== "/settings") {
          navigate("/settings");
        }
      },
    },
    {
      id: "global.gotoMetrics",
      onTrigger: () => {
        if (location.pathname !== "/metrics") {
          navigate("/metrics");
        }
      },
    },
    {
      id: "global.gotoNotes",
      onTrigger: () => {
        if (location.pathname !== "/notes") {
          navigate("/notes");
        }
      },
    },
    {
      id: "global.gotoCanvas",
      onTrigger: () => {
        if (location.pathname !== "/canvas") {
          navigate("/canvas");
        }
      },
    },
    {
      id: "global.gotoPresentations",
      onTrigger: () => {
        if (location.pathname !== "/presentations") {
          navigate("/presentations");
        }
      },
    },
    {
      id: "global.gotoEphemeral",
      onTrigger: () => {
        if (location.pathname !== "/ephemeral") {
          navigate("/ephemeral");
        }
      },
    },
    {
      id: "global.toggleTheme",
      onTrigger: () => {
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        setTheme(getCycledTheme(theme, prefersDark));
      },
    },
    {
      id: "global.themeLight",
      onTrigger: () => {
        setTheme("light");
      },
    },
    {
      id: "global.themeDark",
      onTrigger: () => {
        setTheme("dark");
      },
    },
    {
      id: "global.toggleEinkMode",
      onTrigger: () => {
        const { eink, setEink } = useThemeStore.getState();
        setEink(!eink);
      },
    },
    {
      id: "global.themeSystem",
      onTrigger: () => {
        setTheme("system");
      },
    },
    {
      id: "global.toggleShortcutHints",
      onTrigger: () => {
        setHideKeyboardHints(!hideKeyboardHints);
      },
    },
    {
      id: "global.toggleAlwaysOnTop",
      allowInInput: true,
      enabled: IS_DESKTOP,
      onTrigger: () => {
        setAlwaysOnTop(!alwaysOnTop);
      },
    },
    {
      id: "global.syncNow",
      allowInInput: true,
      onTrigger: () => {
        const { authStatus, syncStatus } = useSyncStore.getState();
        if (authStatus !== "logged-in" || isTutorialLibraryActive()) return;
        if (syncStatus === "syncing" || syncStatus === "awaiting-confirmation") return;

        const bookMatch = location.pathname.match(/^\/book\/([^/]+)$/);
        const currentNote = location.pathname.startsWith("/notes/")
          ? useNoteStore.getState().currentNote
          : null;
        const run = bookMatch
          ? syncBookWithSessionPassphrase(bookMatch[1])
          : currentNote
            ? syncNoteWithSessionPassphrase(currentNote.id)
            : syncAllWithSessionPassphrase();
        run.catch(() => {});
      },
    },
    {
      id: "global.cyclePanesForward",
      allowInInput: true,
      onTrigger: () => cyclePanes(true),
    },
    {
      id: "global.cyclePanesBackward",
      allowInInput: true,
      onTrigger: () => cyclePanes(false),
    },
    {
      id: "global.showHelp",
      onTrigger: () => {
        setShowShortcutsHelp(true);
      },
    },
    {
      id: "global.openReleaseNotes",
      onTrigger: () => useReleaseStore.getState().openNotes(),
    },
    ...(updatePossible
      ? [
          {
            id: "global.updateMaibuk" as const,
            onTrigger: () => {
              const { state, start } = useUpdateStore.getState();
              if (canStartUpdate(state)) {
                const newest = useReleaseStore.getState().newerReleases[0];
                if (newest) void start(newest.number);
              }
              useReleaseStore.getState().openNotes();
            },
          },
        ]
      : []),
    {
      id: "global.openPluginsSettings",
      onTrigger: () => {
        navigate("/settings#plugins");
      },
    },
    {
      id: "global.openCommandPalette",
      allowInInput: true,
      onTrigger: () => {
        useCommandPaletteStore.getState().open();
      },
    },
    {
      id: "global.searchLibrary",
      allowInInput: true,
      onTrigger: () => {
        useCommandPaletteStore.getState().open({ mode: "library" });
      },
    },
    {
      id: "dictation.toggle",
      allowInInput: true,
      enabled: dictationSupported && dictationEnabled,
      onTrigger: () =>
        void getDictation()
          .then((runtime) => runtime.session.toggle())
          .catch(() => {}),
    },
    {
      id: "dictation.cycleLanguage",
      allowInInput: true,
      enabled: dictationSupported && dictationEnabled,
      onTrigger: () => void cycleDictationLanguage(t).catch(() => {}),
    },
  ]);

  return (
    <>
      <ShortcutsHelpDialog
        isOpen={showShortcutsHelp}
        onClose={() => setShowShortcutsHelp(false)}
        onCustomize={() => {
          setShowShortcutsHelp(false);
          setShowShortcutEditor(true);
        }}
        onStartTutorial={() =>
          requestTutorial({
            section: sectionForPath(location.pathname),
            origin: "help",
            returnTo: location.pathname + location.search,
          })
        }
      />
      <ShortcutEditorDialog
        isOpen={showShortcutEditor}
        onClose={() => {
          setShowShortcutEditor(false);
          setShowShortcutsHelp(true);
        }}
      />
      <ReleaseNotesDialog />
      <PassphraseDialog
        isOpen={showPassphraseDialog}
        onClose={closePassphraseDialog}
        onSuccess={async () => {
          await completePassphraseFlow();
        }}
      />
    </>
  );
}
