import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clearSession,
  fetchActiveOrders,
  fetchHistoryOrders,
  fetchStatusMeta,
  fetchComplaintCounts,
  fetchRiders,
  updateOrderStatus,
  fetchCounter,
  resetCounter,
} from '../api'
import useWakeLock from '../useWakeLock'
import { beep } from '../sound'
import { desktop, isDesktop, toastSummary } from '../desktop'
import AdminComplaints from './AdminComplaints'
import AdminRiders from './AdminRiders'
import AdminPrices from './AdminPrices'
import AdminUsers from './AdminUsers'
import OrderCard from './OrderCard'
import logo from '../logo-emblem.png'

const POLL_MS = 8000

/**
 * السؤال بيوقف لما الشاشة تكون مخفية أو المحل قافل.
 *
 * ليه؟ لأن كل سؤال بيصحّي قاعدة البيانات، والقاعدة بتتحاسب بالساعة
 * اللي بتفضل صاحية فيها. التابلت اللي بيسأل كل ٨ ثواني ٢٤ ساعة
 * بيخلّيها صاحية الشهر كله — وده بيخلّص الحصة في نص الشهر ويوقف
 * كل حاجة.
 *
 * الأوردرات مبتيجيش وإحنا قافلين، فمفيش حاجة بنفوّتها.
 */
const shouldPoll = () => {
  /* أبلكيشن الكمبيوتر شغال في الخلفية ورا سيستم الكاشير — لازم يفضل يسأل
     حتى والنافذة مخفية، وإلا الطلب الجديد مش هيطلع له إشعار */
  if (!isDesktop && typeof document !== 'undefined' && document.hidden) return false
  try {
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        hour: '2-digit',
        hour12: false,
      }).format(new Date())
    ) % 24
    /* مقفولين من ١ لـ ٦ — بنسأل كل شوية بس عشان لو حد فتح بدري */
    return !(hour >= 1 && hour < 6)
  } catch {
    return true
  }
}

/* التبويبات — "الكل" و"جديد" و"في الشغل" و"جاهز" والسجل */
const TABS = [
  { id: 'all', label: 'الكل النشط', statuses: ['PENDING', 'ACCEPTED', 'PREPARING', 'READY'] },
  { id: 'new', label: 'جديد', statuses: ['PENDING'] },
  { id: 'working', label: 'قيد التنفيذ', statuses: ['ACCEPTED', 'PREPARING'] },
  { id: 'ready', label: 'جاهز', statuses: ['READY'] },
  { id: 'history', label: 'السجل', statuses: ['COMPLETED', 'CANCELLED'] },
]


export default function Board({ user, onLogout }) {
  const [orders, setOrders] = useState([])
  const [history, setHistory] = useState([])
  const [meta, setMeta] = useState(null) // labels + transitions من السيرفر
  const [tab, setTab] = useState('all')
  const [connected, setConnected] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [flash, setFlash] = useState(null) // رسالة قصيرة بعد أي عملية

  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('tablet.sound') !== 'off')
  /* منع الشاشة من النوم — مفتوح افتراضيًا، والموظف يقدر يقفله لو حب */
  const [keepAwake, setKeepAwake] = useState(
    () => localStorage.getItem('tablet.awake') !== 'off'
  )
  const wakeLock = useWakeLock(keepAwake)
  /* 'orders' = الأوردرات | 'prices' = الأسعار | 'complaints' = الشكاوي
     التنتين الأخيرين للأدمن بس */
  const [view, setView] = useState('orders')
  /* عدد الشكاوي الجديدة — بيظهر كشارة على زرار الشكاوي */
  const [newComplaints, setNewComplaints] = useState(0)
  /* المناديب الشغالين — بيتعرضوا وقت "خرج من المطعم" */
  const [riders, setRiders] = useState([])
  const [counter, setCounter] = useState(null)   // رقم التذكرة الجاي
  const [resetting, setResetting] = useState(false)

  /* بنفتكر الأوردرات اللي شفناها — عشان نعرف الجديد ونضرب النغمة */
  const seenIds = useRef(null)

  /* ------------------------- التحميل والتحديث الدوري ------------------------- */

  const loadActive = useCallback(async () => {
    try {
      const result = await fetchActiveOrders()
      const list = result.data

      /* أوردر PENDING جديد مشفناهوش قبل كده → نغمة */
      if (seenIds.current) {
        const fresh = list.filter(
          (order) => order.status === 'PENDING' && !seenIds.current.has(order.id)
        )
        /* على الكمبيوتر: إشعار فوق أي برنامج (والصوت جوّاه). على التابلت: النغمة */
        if (fresh.length && desktop) desktop.notifyNewOrders(fresh.map(toastSummary))
        else if (fresh.length && localStorage.getItem('tablet.sound') !== 'off') beep()
      } else if (desktop) {
        /* البرنامج لسه فاتح وفيه طلبات مستنية من قبل — تطلع لها إشعارات برضه.
           بس اللي من آخر ٣ ساعات: الأقدم من كده أكيد اتعامل معاه بالتليفون
           ومش هنغرق الشاشة بيه. */
        const recent = Date.now() - 3 * 60 * 60 * 1000
        const waiting = list.filter(
          (order) => order.status === 'PENDING' && new Date(order.createdAt).getTime() > recent
        )
        if (waiting.length) desktop.notifyNewOrders(waiting.map(toastSummary))
      }
      seenIds.current = new Set(list.map((order) => order.id))

      setOrders(list)
      setConnected(true)
    } catch {
      /* السيرفر وقع؟ بنعلّم إن الاتصال مقطوع وبنفضل نحاول */
      setConnected(false)
    }
  }, [])

  const loadHistory = useCallback(async () => {
    try {
      const result = await fetchHistoryOrders()
      setHistory(result.data)
    } catch {
      /* السجل مش حرج — التحديث الجاي هيجيبه */
    }
  }, [])

  useEffect(() => {
    fetchStatusMeta()
      .then((result) => setMeta(result.data))
      .catch(() => {})
    loadActive()

    const timer = setInterval(() => shouldPoll() && loadActive(), POLL_MS)
    /* أول ما التابلت يرجع للتطبيق نحدّث فورًا بدل انتظار الدورة */
    const onFocus = () => loadActive()
    window.addEventListener('focus', onFocus)
    /* رجع للتابلت بعد ما كان مخفي؟ نحدّث على طول مننتظرش الدورة */
    const onVisible = () => document.visibilityState === 'visible' && loadActive()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadActive])

  useEffect(() => {
    if (tab === 'history') loadHistory()
  }, [tab, loadHistory])

  /* عدّاد الشكاوي — للأدمن بس، وبوتيرة أهدى من الأوردرات
     (الشكوى مش حاجة بتتحل في ثواني زي الأوردر) */
  /* المناديب — بيتحمّلوا مرة واحدة، وبيتحدّثوا لو الأدمن ضاف حد */
  const loadCounter = useCallback(
    () => fetchCounter().then((r) => setCounter(r.data)).catch(() => {}),
    []
  )

  const loadRiders = useCallback(
    () => fetchRiders().then((r) => setRiders(r.data ?? [])).catch(() => {}),
    []
  )
  useEffect(() => { loadRiders() }, [loadRiders])
  useEffect(() => { loadCounter() }, [loadCounter])

  /* تصفير أرقام التذاكر — خطوتين عشان متتداسش بالغلط وسط الزحمة */
  const doReset = async () => {
    if (!resetting) { setResetting(true); return }
    try {
      const r = await resetCounter()
      setCounter(r.data)
      setFlash({ kind: 'ok', text: `الأرقام اتصفّرت — الأوردر الجاي #${r.data.next}` })
    } catch (error) {
      setFlash({ kind: 'err', text: error.message })
    } finally {
      setResetting(false)
    }
  }

  useEffect(() => {
    if (user?.role !== 'ADMIN') return
    const read = () =>
      fetchComplaintCounts()
        .then((result) => setNewComplaints(result.newCount ?? 0))
        .catch(() => {})
    read()
    const timer = setInterval(() => shouldPoll() && read(), POLL_MS * 5)
    return () => clearInterval(timer)
  }, [user, view])

  /* نافذة الطلب أو الإشعار غيّروا حاجة (استقبال، رقم البون) → نحدّث القايمة */
  useEffect(() => desktop?.onRefresh?.(() => loadActive()), [loadActive])

  /* الكارت سجّل رقم البون من التابلت نفسه */
  const handleUpdated = useCallback((updated) => {
    setOrders((current) => current.map((o) => (o.id === updated.id ? updated : o)))
  }, [])

  /* ------------------------------ تغيير الحالة ------------------------------ */

  const handleStatus = useCallback(
    async (order, status, extra = {}) => {
      setBusyId(order.id)

      try {
        const result = await updateOrderStatus(order.id, status, extra)
        const updated = result.data

        /* على الكمبيوتر: أول ما يستقبل، نافذة الطلب تطلع فوق سيستم الكاشير */
        if (desktop && updated.status === 'ACCEPTED') desktop.openOverlay(updated.id)

        setOrders((current) =>
          ['COMPLETED', 'CANCELLED'].includes(updated.status)
            ? current.filter((o) => o.id !== updated.id)
            : current.map((o) => (o.id === updated.id ? updated : o))
        )
        setFlash({
          kind: 'ok',
          text: `أوردر #${updated.orderNumber} → ${meta?.labels?.[updated.status] ?? updated.status}`,
        })
      } catch (error) {
        setFlash({ kind: 'err', text: error.message })
        /* ممكن حد تاني غيّر الحالة قبلنا — نحدّث عشان نشوف الواقع */
        loadActive()
      } finally {
        setBusyId(null)
        setTimeout(() => setFlash(null), 3500)
      }
    },
    [meta, loadActive]
  )

  /* ------------------------------ العدادات ------------------------------ */

  const counts = useMemo(() => {
    const byTab = {}
    for (const t of TABS) {
      byTab[t.id] =
        t.id === 'history'
          ? null
          : orders.filter((order) => t.statuses.includes(order.status)).length
    }
    return byTab
  }, [orders])

  const shown = useMemo(() => {
    const active = TABS.find((t) => t.id === tab)
    if (tab === 'history') return history
    return orders.filter((order) => active.statuses.includes(order.status))
  }, [tab, orders, history])

  const toggleAwake = () => {
    const next = !keepAwake
    setKeepAwake(next)
    localStorage.setItem('tablet.awake', next ? 'on' : 'off')
  }

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    localStorage.setItem('tablet.sound', next ? 'on' : 'off')
    if (next) beep()
  }

  const handleLogout = () => {
    clearSession()
    onLogout()
  }

  /* ================================ العرض ================================ */

  return (
    <div className="board">
      {/* ------------------------------ الهيدر ------------------------------ */}
      <header className="topbar">
        <div className="topbar__brand">
          <img src={logo} alt="" width="40" height="40" />
          <div>
            <b>أوردرات بشندي</b>
            <small>{user?.name}</small>
          </div>
        </div>

        {view === 'orders' ? (
        <nav className="tabs" aria-label="فلترة الأوردرات">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab ${tab === t.id ? 'is-on' : ''} ${
                t.id === 'new' && counts.new > 0 ? 'tab--alert' : ''
              }`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {counts[t.id] !== null ? <span className="tab__count">{counts[t.id]}</span> : null}
            </button>
          ))}
        </nav>
        ) : (
          <div className="tabs" aria-hidden="true" />
        )}

        <div className="topbar__tools">
          {/* الأسعار والشكاوي — للأدمن الأساسي بس */}
          {user?.role === 'ADMIN' ? (
            <>
              <button
                type="button"
                className={`tool tool--wide ${view === 'complaints' ? 'is-on' : ''} ${
                  newComplaints > 0 ? 'tool--alert' : ''
                }`}
                onClick={() => setView(view === 'complaints' ? 'orders' : 'complaints')}
              >
                {view === 'complaints' ? '📋 الأوردرات' : '📣 الشكاوي'}
                {newComplaints > 0 && view !== 'complaints' ? (
                  <span className="tool__count">{newComplaints}</span>
                ) : null}
              </button>
              <button
                type="button"
                className={`tool tool--wide ${view === 'prices' ? 'is-on' : ''}`}
                onClick={() => setView(view === 'prices' ? 'orders' : 'prices')}
              >
                {view === 'prices' ? '📋 الأوردرات' : '💰 الأسعار'}
              </button>
              <button
                type="button"
                className={`tool tool--wide ${view === 'users' ? 'is-on' : ''}`}
                onClick={() => setView(view === 'users' ? 'orders' : 'users')}
              >
                {view === 'users' ? '📋 الأوردرات' : '👤 الحسابات'}
              </button>
            </>
          ) : null}

          {/* المناديب متاحة لأي موظف: «حاضر/غايب» بيتغيّر كل شيفت.
              الإضافة والإيقاف جوه الشاشة لسه للأدمن بس. */}
          <button
            type="button"
            className={`tool tool--wide ${view === 'riders' ? 'is-on' : ''}`}
            onClick={() => setView(view === 'riders' ? 'orders' : 'riders')}
          >
            {view === 'riders' ? '📋 الأوردرات' : '🛵 المناديب'}
          </button>
          <button
            type="button"
            className={`tool ${soundOn ? 'is-on' : ''}`}
            onClick={toggleSound}
            title="نغمة الأوردر الجديد"
          >
            {soundOn ? '🔔' : '🔕'}
          </button>

          {/* الشاشة متفضلش نايمة — بيختفي لو المتصفح مش داعمها */}
          {wakeLock.supported ? (
            <button
              type="button"
              className={`tool ${keepAwake ? 'is-on' : ''}`}
              onClick={toggleAwake}
              title={
                keepAwake
                  ? wakeLock.active
                    ? 'الشاشة مش هتنام'
                    : 'مفعّل — بيرجع يشتغل أول ما الشاشة تبان'
                  : 'الشاشة هتنام عادي'
              }
            >
              {keepAwake ? '☀️' : '🌙'}
            </button>
          ) : null}
          <button type="button" className="tool tool--exit" onClick={handleLogout} title="خروج">
            خروج
          </button>
        </div>
      </header>

      {/* -------------------------- تنبيهات الحالة -------------------------- */}
      {!connected ? (
        <div className="alert alert--offline">⚠️ مش قادر أوصل للسيرفر — بحاول تاني…</div>
      ) : null}

      {flash ? <div className={`alert alert--${flash.kind}`}>{flash.text}</div> : null}

      {/* ---------------------- لوحات الأدمن ---------------------- */}
      {view === 'prices' ? (
        <AdminPrices onFlash={setFlash} />
      ) : view === 'complaints' ? (
        <AdminComplaints onFlash={setFlash} />
      ) : view === 'users' ? (
        <AdminUsers me={user} onFlash={setFlash} />
      ) : view === 'riders' ? (
        <AdminRiders user={user} onFlash={setFlash} onChange={loadRiders} />
      ) : (
      <>
      <div className="ticket">
        <span className="ticket__label">الأوردر الجاي</span>
        <b className="ticket__num">#{counter?.next ?? '—'}</b>
        {resetting ? (
          <>
            <button type="button" className="ticket__go" onClick={doReset}>
              أكيد؟ صفّر
            </button>
            <button type="button" className="ticket__no" onClick={() => setResetting(false)}>
              لأ
            </button>
          </>
        ) : (
          <button type="button" className="ticket__reset" onClick={doReset}>
            صفّر الأرقام
          </button>
        )}
        {counter?.resetAt ? (
          <small className="ticket__when">
            آخر تصفير: {new Date(counter.resetAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
            {counter.resetBy ? ` · ${counter.resetBy}` : ''}
          </small>
        ) : null}
      </div>

      <main className="grid">
        {shown.length === 0 ? (
          <div className="empty">
            {tab === 'history' ? 'مفيش أوردرات في السجل لسه' : 'مفيش أوردرات هنا دلوقتي ✨'}
          </div>
        ) : (
          shown.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              labels={meta?.labels}
              transitions={meta?.transitions}
              onStatus={handleStatus}
              onUpdated={handleUpdated}
              busyId={busyId}
              riders={riders}
            />
          ))
        )}
      </main>
      </>
      )}
    </div>
  )
}
