import { createContext, useContext } from 'react';

export interface DemoThemeContextValue {
  darkMode: boolean;
  toggleDarkMode: () => void;
}

export const DemoThemeContext = createContext<DemoThemeContextValue>({
  darkMode: false,
  toggleDarkMode: () => {},
});

export function useDemoTheme(): DemoThemeContextValue {
  return useContext(DemoThemeContext);
}
