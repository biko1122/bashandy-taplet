import { useEffect } from 'react'
import { getToken } from '../api'
import OrderOverlay from './OrderOverlay'
import OrderToast from './OrderToast'

/** النوافذ الصغيرة بتاعة أبلكيشن الكمبيوتر — بتستخدم نفس تسجيل دخول الشاشة الرئيسية */
export default function DesktopWindow({ kind, orderId }) {
  useEffect(() => {
    document.documentElement.classList.add(`is-${kind}`)
  }, [kind])

  if (!getToken()) {
    return <p className="ov__loading">سجّل دخول من الشاشة الرئيسية الأول.</p>
  }
  return kind === 'toast' ? <OrderToast orderId={orderId} /> : <OrderOverlay orderId={orderId} />
}
