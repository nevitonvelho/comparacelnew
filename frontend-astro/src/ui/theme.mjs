// Shared by the React provider and scripts/build-antd-css.mjs: the CSS is extracted
// at build time (zeroRuntime), so both sides must use exactly this configuration.
export const theme = {
  // Brand guide 2026-12. #1f6be0 is Azul Vibrante (#2878f0) one step darker: white text on it reaches AA contrast.
  zeroRuntime: true,
  hashed: false,
  cssVar: { key: 'cc' },
  token: {
    colorPrimary: '#1f6be0', colorInfo: '#1f6be0', colorLink: '#1f6be0', colorLinkHover: '#173b67',
    colorSuccess: '#0c7d57', colorWarning: '#a35b00', colorError: '#b3261e',
    colorTextBase: '#202938', colorTextSecondary: '#414c5e', colorTextTertiary: '#586274', colorTextPlaceholder: '#586274',
    colorBgLayout: '#f3f6fb', colorBorder: '#c9d4e4', colorBorderSecondary: '#dfe6f0',
    fontFamily: "'Inter', system-ui, sans-serif", fontSize: 15, controlHeight: 44, controlHeightLG: 52, controlHeightSM: 34,
    borderRadius: 12, borderRadiusLG: 20, borderRadiusSM: 8, controlOutline: 'rgba(91,155,255,.3)',
  },
  components: {
    Button: { fontWeight: 600, primaryShadow: 'none', defaultShadow: 'none', borderRadius: 12, borderRadiusLG: 14, borderRadiusSM: 10, paddingInline: 20 },
    Card: { bodyPadding: 20, bodyPaddingSM: 14 },
    Tag: { borderRadiusSM: 8 },
    Segmented: { itemSelectedBg: '#173b67', itemSelectedColor: '#ffffff', trackBg: '#e3eaf4', borderRadius: 12, borderRadiusSM: 9, trackPadding: 4 },
    Tabs: { inkBarColor: '#1f6be0' },
  },
};
/** Only these components ship styles. Add a name here when a new one is used. */
export const components = ['Alert', 'Avatar', 'Badge', 'Breadcrumb', 'Button', 'Card', 'Checkbox', 'Drawer', 'Empty', 'Input', 'InputNumber', 'Modal', 'Pagination', 'Progress', 'Radio', 'Segmented', 'Select', 'Skeleton', 'Space', 'Switch', 'Tabs', 'Tag'];
