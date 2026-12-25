import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutNames } from "@/features/presentations/slides";

export function useSlideNames(): LayoutNames {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      title: t("presentations.placeholders.title"),
      subtitle: t("presentations.placeholders.subtitle"),
      body: t("presentations.placeholders.body"),
      quote: t("presentations.placeholders.quote"),
      attribution: t("presentations.placeholders.attribution"),
      caption: t("presentations.placeholders.caption"),
      frame: t("presentations.placeholders.frame"),
    }),
    [t]
  );
}
