import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

export const useThemeMode = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }) => {
  const [mode, setMode] = useState('dark');
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);
  const toggleTheme = () => setMode((m) => (m === 'dark' ? 'light' : 'dark'));
  return <ThemeContext.Provider value={{ mode, toggleTheme }}>{children}</ThemeContext.Provider>;
};
