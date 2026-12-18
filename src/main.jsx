import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import DesktopWindow from './components/DesktopWindow'
import './styles.css'

/* أبلكيشن الكمبيوتر بيفتح نوافذ صغيرة من نفس الصفحة:
   #/toast/<id>  → إشعار طلب جديد في ركن الشاشة
   #/overlay/<id> → نافذة الطلب فوق سيستم الكاشير */
const desktopWindow = window.location.hash.match(/^#\/(toast|overlay)\/([\w-]+)/)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {desktopWindow ? <DesktopWindow kind={desktopWindow[1]} orderId={desktopWindow[2]} /> : <App />}
  </StrictMode>
)
