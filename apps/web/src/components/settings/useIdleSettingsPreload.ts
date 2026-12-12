import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { SETTINGS_SECTION_LABELS, type SettingsPath } from "./settingsSearch";

const START_DELAY_MS = 3000;
const STEP_DELAY_MS = 150;

/**
 * Loads every settings section's route chunk while the app is idle. Touch devices have no hover,
 * so intent preloading alone leaves the fetch and parse on the tap that opens the section.
 */
export function useIdleSettingsPreload() {
  const router = useRouter();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedules one-off chunk loads on timers after mount; the timers are cleared on unmount
  useEffect(() => {
    const paths = Object.keys(SETTINGS_SECTION_LABELS) as SettingsPath[];
    const timers = paths.map((to, index) =>
      window.setTimeout(
        () => void router.loadRouteChunk(router.routesById[`/_chat${to}`]),
        START_DELAY_MS + index * STEP_DELAY_MS,
      ),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [router]);
}
