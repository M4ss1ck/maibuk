export interface PluginLaunchSeam {
  readonly completed: boolean;
  readonly done: Promise<void>;
}

declare global {
  interface Window {
    __maibukPluginLaunchSeam?: PluginLaunchSeam;
  }
}

let completed = false;
let resolveDone: () => void = () => {};
const done = new Promise<void>((resolve) => {
  resolveDone = resolve;
});

function markLaunchComplete(): void {
  if (completed) return;
  completed = true;
  resolveDone();
}

export function installPluginLaunchSeam(): PluginLaunchSeam {
  const seam: PluginLaunchSeam = {
    get completed() {
      return completed;
    },
    done,
  };
  (globalThis as unknown as Window).__maibukPluginLaunchSeam = seam;
  return seam;
}

export async function trackPluginLaunch(load: () => Promise<void>): Promise<void> {
  try {
    await load();
  } finally {
    markLaunchComplete();
  }
}
