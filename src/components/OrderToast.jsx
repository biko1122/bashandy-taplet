import { useCallback, useEffect, useState } from 'react'
import { fetchOrder, updateOrderStatus } from '../api'
import { desktop } from '../desktop'
import { beep } from '../sound'

/* الصوت بيتكرر كل كام ثانية لحد ما حد يستقبل */
const RING_MS = 4000

/**
 * إشعار «طلب جديد» في ركن الشاشة — فوق أي برنامج مفتوح.
 * «استقبل» بيقبل الطلب ويفتح نافذته فوق الكاشير. لو حد تاني استقبله
 * (من التابلت أو جهاز تاني) الإشعار بيقفل لوحده.
 */
export default function OrderToast({ orderId }) {
  const [order, setOrder] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const check = useCallback(async () => {
    try {
      const result = await fetchOrder(orderId)
      if (result.data.status !== 'PENDING') {
        desktop?.closeSelf()
        return
      }
      setOrder(result.data)
    } catch {
      /* النت قطع لحظة — هنحاول تاني في الدورة الجاية */
    }
  }, [orderId])

  useEffect(() => {
    check()
    const poll = setInterval(check, RING_MS)
    const ring = setInterval(() => {
      if (localStorage.getItem('tablet.sound') !== 'off') beep()
    }, RING_MS)
    if (localStorage.getItem('tablet.sound') !== 'off') beep()
    return () => {
      clearInterval(poll)
      clearInterval(ring)
    }
  }, [check])

  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      await updateOrderStatus(orderId, 'ACCEPTED')
      desktop?.orderUpdated()
      desktop?.openOverlay(orderId)
      desktop?.closeSelf()
    } catch (err) {
      setError(err.message)
      setBusy(false)
      check()
    }
  }

  const count = order?.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0

  return (
    <div className="toast">
      <div className="toast__head">
        <b>طلب جديد {order ? `#${order.orderNumber}` : ''}</b>
        <button type="button" className="toast__x" onClick={() => desktop?.focusMain()} title="افتح القايمة">
          ⤢
        </button>
      </div>
      {order ? (
        <p className="toast__info">
          {count} {count === 1 ? 'صنف' : 'أصناف'} · {order.total} ج.م ·{' '}
          {order.type === 'DELIVERY' ? 'توصيل' : 'استلام'}
        </p>
      ) : (
        <p className="toast__info">…</p>
      )}
      {error ? <p className="toast__error">{error}</p> : null}
      <button type="button" className="toast__accept" onClick={accept} disabled={busy || !order}>
        {busy ? '…' : 'استقبل'}
      </button>
    </div>
  )
}
