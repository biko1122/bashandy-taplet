import { useEffect, useRef, useState } from 'react'
import { fetchOrder, registerOnPos } from '../api'
import { desktop } from '../desktop'

/* رقم الزبون زي ما بيتكتب في الكاشير: 2010… → 010… */
const localPhone = (phone) => (phone?.startsWith('20') ? `0${phone.slice(2)}` : phone ?? '')

/** زرار صغير بينسخ القيمة — عشان الموظف يلزقها في سيستم الكاشير */
function Copy({ value }) {
  const [done, setDone] = useState(false)
  if (!value) return null
  return (
    <button
      type="button"
      className="ov__copy"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        })
      }}
    >
      {done ? 'اتنسخ' : 'انسخ'}
    </button>
  )
}

/**
 * نافذة الطلب — بتفضل فوق سيستم الكاشير وهو بيسجّل.
 * فيها كل اللي محتاجه عشان يكتبه، وتحت رقم البون + «تم التسجيل».
 */
export default function OrderOverlay({ orderId }) {
  const [order, setOrder] = useState(null)
  const [error, setError] = useState(null)
  const [ticket, setTicket] = useState('')
  const [saving, setSaving] = useState(false)
  const input = useRef(null)

  useEffect(() => {
    fetchOrder(orderId)
      .then((result) => {
        setOrder(result.data)
        setTicket(result.data.posTicketNumber ?? '')
      })
      .catch((err) => setError(err.message))
  }, [orderId])

  const save = async (event) => {
    event.preventDefault()
    const clean = ticket.trim()
    if (!clean) {
      setError('اكتب رقم البون اللي طلع من الكاشير')
      input.current?.focus()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await registerOnPos(orderId, clean)
      desktop?.orderUpdated()
      desktop?.closeSelf()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  if (!order) {
    return (
      <div className="ov">
        <header className="ov__bar">
          <b>طلب</b>
          <button type="button" className="ov__x" onClick={() => desktop?.closeSelf()} aria-label="اقفل">
            ✕
          </button>
        </header>
        <p className="ov__loading">{error ?? 'بنجيب الطلب…'}</p>
      </div>
    )
  }

  const phone = localPhone(order.customer?.phone)

  return (
    <div className="ov">
      <header className="ov__bar">
        <b>
          طلب #{order.orderNumber} · {order.type === 'DELIVERY' ? 'توصيل' : 'استلام'}
        </b>
        <button
          type="button"
          className="ov__x"
          onClick={() => desktop?.closeSelf()}
          aria-label="اقفل (الطلب بيفضل في القايمة)"
          title="اقفل — تقدر تفتحه تاني من القايمة"
        >
          ✕
        </button>
      </header>

      <div className="ov__body">
        <section className="ov__who">
          <p className="ov__row">
            <span className="ov__label">الاسم</span>
            <b>{order.customer?.name}</b>
            <Copy value={order.customer?.name} />
          </p>
          <p className="ov__row">
            <span className="ov__label">التليفون</span>
            <b dir="ltr">{phone}</b>
            <Copy value={phone} />
          </p>
          {order.deliveryArea ? (
            <p className="ov__row">
              <span className="ov__label">المنطقة</span>
              <b className="ov__area">{order.deliveryArea}</b>
              <Copy value={order.deliveryArea} />
            </p>
          ) : null}
          {order.deliveryAddress ? (
            <p className="ov__row ov__row--wrap">
              <span className="ov__label">العنوان</span>
              <b>{order.deliveryAddress}</b>
              <Copy value={order.deliveryAddress} />
            </p>
          ) : null}
        </section>

        <ul className="ov__items">
          {order.items.map((item) => (
            <li key={item.id}>
              <span className="ov__qty">{item.quantity}×</span>
              <span className="ov__name">
                {item.productName}
                {item.options.length ? (
                  <em>{item.options.map((option) => option.choiceName).join(' · ')}</em>
                ) : null}
                {item.note ? <strong className="ov__note">📝 {item.note}</strong> : null}
              </span>
              <span className="ov__price">{item.lineTotal}</span>
            </li>
          ))}
        </ul>

        {order.note ? <p className="ov__order-note">📝 {order.note}</p> : null}

        <p className="ov__total">
          <span>الإجمالي</span>
          <b>{order.total} ج.م</b>
        </p>

        <form className="ov__form" onSubmit={save}>
          <label htmlFor="ov-ticket">رقم البون في الكاشير</label>
          <input
            id="ov-ticket"
            ref={input}
            value={ticket}
            inputMode="numeric"
            dir="ltr"
            autoComplete="off"
            maxLength={20}
            onChange={(e) => {
              setTicket(e.target.value)
              setError(null)
            }}
            placeholder="مثلًا 1847"
          />
          {error ? <p className="ov__error">{error}</p> : null}
          <button type="submit" className="ov__done" disabled={saving}>
            {saving ? 'بنسجّل…' : order.posTicketNumber ? 'عدّل رقم البون' : 'تم التسجيل — دخل المطبخ'}
          </button>
        </form>
      </div>
    </div>
  )
}
