"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { initPwa, syncPush } from "@/lib/pwa";

/** Registers the service worker once and keeps this device's push subscription on the server. */
export function PwaInit() {
  const path = usePathname();
  useEffect(() => {
    initPwa();
  }, []);
  useEffect(() => {
    if (path !== "/auth") void syncPush();
  }, [path]);
  return null;
}
