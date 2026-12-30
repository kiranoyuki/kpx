import type { ThemeConfig } from 'antd'

/** AntD in the clinic's colours and font, so dialogs and the older pages match `clinic.css`. */
export const CLINIC_THEME: ThemeConfig = {
  token: {
    colorPrimary: '#2b56e0',
    colorInfo: '#2b56e0',
    colorLink: '#2b56e0',
    colorError: '#b8281f',
    colorSuccess: '#1a7443',
    colorWarning: '#825500',
    colorWarningBg: '#fff1d1',
    colorWarningBorder: '#e3c06a',
    colorText: '#1a1d21',
    colorTextSecondary: '#4f565f',
    colorBorder: '#ced2d9',
    colorBorderSecondary: '#e4e6ea',
    colorBgLayout: '#fff',
    borderRadius: 6,
    fontSize: 13.5,
    // The smallest words stay readable: made from the size above they would be under 12.
    fontSizeSM: 12.5,
    fontFamily: '"Inter Variable", "Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", sans-serif',
  },
  components: { Segmented: { trackBg: '#eceef2' } },
}
