import { ConfigProvider } from 'antd'
import enUS from 'antd/locale/en_US'
import viVN from 'antd/locale/vi_VN'
import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { LangContext, savedLang, saveLang, type Lang } from './i18n'
import { PublicLayout } from './Layout'
import { Contact, Home, Services, Visit } from './pages/Info'
import { Portal } from './pages/Portal'
import { Book, Check } from './pages/Requests'
import { Welcome } from './pages/welcome/Welcome'

export function App() {
  const [lang, setLangState] = useState<Lang>(savedLang)
  const setLang = (l: Lang) => {
    saveLang(l)
    setLangState(l)
  }
  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <ConfigProvider locale={lang === 'vi' ? viVN : enUS} theme={{ token: { colorPrimary: '#0b5cad', fontSize: 15 } }}>
        <BrowserRouter>
          <Routes>
            {/* Its own screen, without the menu: a patient filling in a form has one thing to do. */}
            <Route path="welcome/:code" element={<Welcome />} />
            <Route element={<PublicLayout />}>
              <Route index element={<Home />} />
              <Route path="services" element={<Services />} />
              <Route path="book" element={<Book />} />
              <Route path="check" element={<Check />} />
              <Route path="visit" element={<Visit />} />
              <Route path="contact" element={<Contact />} />
              <Route path="portal" element={<Portal />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ConfigProvider>
    </LangContext.Provider>
  )
}
