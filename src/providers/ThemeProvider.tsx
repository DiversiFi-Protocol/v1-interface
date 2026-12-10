// Context provider for theme
import { useCallback, useEffect } from 'react';

import { useAppDispatch, useAppSelector } from '@/state/appTypes';
import { setTheme } from '@/state/theme';
import { selectTheme } from '@/state/themeSelector';

import { ThemeContext } from './themeContext';

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const theme = useAppSelector(selectTheme);
  const dispatch = useAppDispatch();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = useCallback(
    (setTo: 'light' | 'dark') => {
      dispatch(setTheme(setTo));
    },
    [dispatch]
  );

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
};
