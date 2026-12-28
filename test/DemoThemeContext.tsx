export type DemoTheme = 'light' | 'dark' | 'system' | 'high-contrast';
export interface DemoThemeContextValue {
  theme: DemoTheme;
  setTheme: (theme: DemoTheme) => void;
}
import { createContext, useContext } from 'react';
export const DemoThemeContext = createContext<DemoThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
});
export const useDemoTheme = () => useContext(DemoThemeContext);
