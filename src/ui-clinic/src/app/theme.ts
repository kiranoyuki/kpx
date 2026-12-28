import type { ThemeConfig } from 'antd'

/** AntD in the clinic's ink and paper, so dialogs and the older pages match `clinic.css`. */
export const CLINIC_THEME: ThemeConfig = {
  token: {
    colorPrimary: '#17202e',
    colorInfo: '#1f55b5',
    colorLink: '#1f55b5',
    colorError: '#b3261e',
    colorSuccess: '#1d6b3c',
    colorWarning: '#8a5a00',
    colorWarningBg: '#fff5dc',
    colorWarningBorder: '#e3c06a',
    colorText: '#17202e',
    colorTextSecondary: '#4b5768',
    colorBorder: '#c3cad4',
    colorBorderSecondary: '#dde1e7',
    colorBgLayout: '#eef0f3',
    // The chosen line of a list: made from the ink it would be dark under dark words.
    controlItemBgActive: '#e6e9ee',
    controlItemBgActiveHover: '#dde1e7',
    borderRadius: 6,
    fontFamily: '"Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", sans-serif',
  },
}
