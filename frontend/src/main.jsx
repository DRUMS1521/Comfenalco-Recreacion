import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App'
import { ThemeProvider } from './contexts/ThemeContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
    <BrowserRouter>
      <App />
      <Toaster
        position="top-center"
        gutter={10}
        containerClassName="island-toaster"
        containerStyle={{
          top: 16,
          left: '50%',
          right: 'auto',
          bottom: 'auto',
          transform: 'translateX(-50%)',
          zIndex: 80,
          pointerEvents: 'none',
        }}
        toastOptions={{
          duration: 3500,
          style: {
            background: 'transparent',
            boxShadow: 'none',
            padding: 0,
            maxWidth: '28rem',
          },
        }}
      />
    </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>
)
