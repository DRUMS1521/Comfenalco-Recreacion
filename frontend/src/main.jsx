import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <Toaster
        position="top-right"
        gutter={10}
        containerStyle={{ top: 16, right: 16, left: 16, bottom: 16 }}
        toastOptions={{ duration: 3500 }}
      />
    </BrowserRouter>
  </React.StrictMode>
)
