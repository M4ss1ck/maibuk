import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { runConformance } from "@/features/plugins/conformance/run";

type Status = "running" | "done" | "error";

export default function ConformancePage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>("running");

  useEffect(() => {
    let cancelled = false;
    runConformance().then(
      () => {
        if (!cancelled) setStatus("done");
      },
      () => {
        if (!cancelled) setStatus("error");
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return <p role="status">{t(`plugins.conformance.${status}`)}</p>;
}
