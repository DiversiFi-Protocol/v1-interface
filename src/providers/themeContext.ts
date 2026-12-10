import { createContext, useContext } from 'react';

/** The app's theme, from ThemeProvider; kept apart so the provider file exports only components. */
export type ThemeContextType = {
  theme: 'light' | 'dark';
  toggleTheme: (setTo: 'light' | 'dark') => void;
};

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
};
