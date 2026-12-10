import { Outlet } from "react-router-dom";

export function FullPageScreen() {
  return (
    <div
      data-testid="full-page-screen"
      className="h-dvh bg-background text-foreground pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <Outlet />
    </div>
  );
}
