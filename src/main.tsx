import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'

const appEnvironment = (import.meta as ImportMeta & { env: { PROD: boolean; BASE_URL: string } }).env

if (appEnvironment.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register(`${appEnvironment.BASE_URL}service-worker.js`)
    .catch(() => {})
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
