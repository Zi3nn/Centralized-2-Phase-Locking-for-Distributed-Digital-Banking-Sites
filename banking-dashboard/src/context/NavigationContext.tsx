"use client";

import { createContext, useContext, useState, ReactNode } from "react";

export type PageId = "dashboard" | "topology" | "terminal" | "control";

interface NavigationContextType {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
}

const NavigationContext = createContext<NavigationContextType>({
  activePage: "dashboard",
  setActivePage: () => {},
});

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  return (
    <NavigationContext.Provider value={{ activePage, setActivePage }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation() {
  return useContext(NavigationContext);
}
