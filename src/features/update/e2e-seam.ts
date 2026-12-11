import { useReleaseStore } from "@/features/releases/store";
import { setSeamUpdater, useUpdateStore } from "@/features/update/store";
import {
  UpdateError,
  type BundleType,
  type UpdateFailureReason,
  type UpdaterAdapter,
} from "@/lib/platform/types";

export interface UpdateSeamScript {
  bundleType: BundleType;
  release: string;
  total?: number;
  steps?: number;
  stepMs?: number;
  unknownSize?: boolean;
  failure?: UpdateFailureReason;
}

declare global {
  interface Window {
    __maibukUpdateSeam?: { arm: (script: UpdateSeamScript) => Promise<void> };
  }
}

async function arm(script: UpdateSeamScript): Promise<void> {
  const { total = 100, steps = 4, stepMs = 20 } = script;
  const download: UpdaterAdapter["download"] = async (onProgress) => {
    onProgress({ kind: "started", total: script.unknownSize ? undefined : total });
    for (let step = 0; step < steps; step++) {
      onProgress({ kind: "progress", bytes: total / steps });
      await new Promise((resolve) => setTimeout(resolve, stepMs));
    }
    onProgress({ kind: "finished" });
    if (script.failure) throw new UpdateError(script.failure);
  };
  setSeamUpdater({
    bundleType: async () => script.bundleType,
    check: async () => ({ version: script.release }),
    downloadAndInstall: download,
    download,
    install: async () => {},
    close: async () => {},
  });
  useReleaseStore.getState().setNewerReleases([
    {
      number: script.release,
      date: "2099-01-01",
      url: `https://github.com/M4ss1ck/maibuk/releases/tag/v${script.release}`,
      sections: [{ kind: "fixed", items: [[{ kind: "text", text: "A scripted Release" }]] }],
    },
  ]);
  await useUpdateStore.getState().loadBundleType();
}

export function installUpdateSeam(): void {
  window.__maibukUpdateSeam = { arm };
}
