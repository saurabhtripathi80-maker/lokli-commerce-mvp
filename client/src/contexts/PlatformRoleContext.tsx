import { createContext, ReactNode, useContext, useEffect, useState } from "react";

export type PlatformRole = "manufacturer" | "retailer" | "customer" | "admin" | "supplier";

type PlatformRoleContextValue = {
  activeRole: PlatformRole | null;
  selectRole: (role: PlatformRole) => void;
  clearRole: () => void;
};

const PlatformRoleContext = createContext<PlatformRoleContextValue | null>(null);
const STORAGE_KEY = "lokli:active-platform-role";

export function PlatformRoleProvider({ children }: { children: ReactNode }) {
  const [activeRole, setActiveRole] = useState<PlatformRole | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "manufacturer" || saved === "retailer" || saved === "customer" || saved === "admin" || saved === "supplier" ? saved : null;
  });

  useEffect(() => {
    if (activeRole) window.localStorage.setItem(STORAGE_KEY, activeRole);
    else window.localStorage.removeItem(STORAGE_KEY);
  }, [activeRole]);

  return <PlatformRoleContext.Provider value={{ activeRole, selectRole: setActiveRole, clearRole: () => setActiveRole(null) }}>{children}</PlatformRoleContext.Provider>;
}

export function usePlatformRole() {
  const context = useContext(PlatformRoleContext);
  if (!context) throw new Error("usePlatformRole must be used inside PlatformRoleProvider");
  return context;
}
