"use client";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";

const theme = createTheme({
  palette: { primary: { main: "#473bf0" }, secondary: { main: "#d2fa52", contrastText: "#081b30" }, text: { primary: "#081b30", secondary: "#617084" } },
  typography: { fontFamily: 'var(--font-inter), Arial, sans-serif', button: { textTransform: "none" } },
  shape: { borderRadius: 8 },
  components: { MuiTextField: { defaultProps: { size: "small", variant: "outlined" } }, MuiButton: { defaultProps: { disableElevation: true } } },
});
export function MaterialProvider({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
