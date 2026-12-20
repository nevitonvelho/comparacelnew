import type { ReactNode } from 'react';
import ConfigProvider from 'antd/es/config-provider';
import ptBR from 'antd/es/locale/pt_BR';
import { theme } from './theme.mjs';
/** Every island and static block renders inside the same Ant Design theme. */
export default function Ui({ children }: { children: ReactNode }) {
  return <ConfigProvider theme={theme as object} locale={ptBR} wave={{ disabled: true }} virtual={false}>{children}</ConfigProvider>;
}
