import { memo, useEffect, useState, type ReactNode, type RefObject } from "react";
import { SettingsOutline } from "@/components/settings/SettingsOutline";
import { SettingsSectionMenu } from "@/components/settings/SettingsSectionMenu";
import { useSettingsOutline } from "@/components/settings/useSettingsOutline";

const WIDE_REM = 58;
const MENU_BAR_PX = 46;
const MemoizedSettingsOutline = memo(SettingsOutline);

function useIsWide(scrollerRef: RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setWide(scroller.clientWidth >= WIDE_REM * rem);
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scrollerRef]);
  return wide;
}

export function SettingsOutlineLayout({
  scrollerRef,
  children,
}: {
  scrollerRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const isWide = useIsWide(scrollerRef);
  const { present, selection, progress, jumpTo } = useSettingsOutline(
    scrollerRef,
    isWide ? 0 : MENU_BAR_PX
  );

  return (
    <>
      <SettingsSectionMenu
        present={present}
        current={selection.section}
        progress={progress}
        onJump={(section) => jumpTo(section)}
      />
      <div className="relative z-10 flex items-start">
        {children}
        <MemoizedSettingsOutline present={present} selection={selection} onJump={jumpTo} />
      </div>
    </>
  );
}
