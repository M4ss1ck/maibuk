import { memo, useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { SettingsOutline } from "@/components/settings/SettingsOutline";
import { SettingsSectionMenu } from "@/components/settings/SettingsSectionMenu";
import { useSettingsOutline } from "@/components/settings/useSettingsOutline";

const WIDE_REM = 58;
const MENU_BAR_PX = 46;
const MemoizedSettingsOutline = memo(SettingsOutline);

function measureIsWide(scroller: HTMLElement) {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return scroller.clientWidth >= WIDE_REM * rem;
}

function useIsWide(scrollerRef: RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth === 0) return;
    setWide(measureIsWide(scroller));
  }, [scrollerRef]);
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => setWide(measureIsWide(scroller)));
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
  const { present, selection, progress, jumpTo, jumping } = useSettingsOutline(
    scrollerRef,
    isWide ? 0 : MENU_BAR_PX
  );

  return (
    <>
      {!isWide && (
        <SettingsSectionMenu
          present={present}
          current={selection.section}
          progress={progress}
          onJump={(section) => jumpTo(section)}
        />
      )}
      <div className="relative z-10 flex items-start justify-center">
        {children}
        {isWide && (
          <MemoizedSettingsOutline
            present={present}
            selection={selection}
            jumping={jumping}
            onJump={jumpTo}
          />
        )}
      </div>
    </>
  );
}
