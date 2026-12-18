import { useEffect } from 'react'

/* كل قد إيه نشوف فيه نسخة جديدة من الصفحة ولا لأ */
const CHECK_MS = 5 * 60 * 1000

/* اسم ملف الجافاسكريبت الأساسي — بيتغيّر مع كل رفع (index-AbC123.js) */
const entryOf = (html) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null

/**
 * الشاشة بتفضل مفتوحة أيام (التابلت وأبلكيشن الكمبيوتر)، فمبتشوفش أي تعديل
 * بنرفعه لحد ما حد يقفلها ويفتحها. ده حصل بجد: أبلكيشن الكمبيوتر اتفتح قبل
 * التحديث بدقيقتين وفضل شغال على الصفحة القديمة من غير نافذة الطلب.
 *
 * الحل: كل ٥ دقايق بنسأل السيرفر عن الصفحة، ولو ملف الجافاسكريبت اتغيّر
 * بنعمل reload — بس لما محدش بيكتب حاجة، عشان منقطعش على الموظف.
 */
export default function useAutoUpdate() {
  useEffect(() => {
    if (import.meta.env.DEV) return undefined
    const current = [...document.scripts].map((s) => s.src).find((src) => /\/assets\/index-/.test(src))
    const mine = current ? new URL(current).pathname : null
    if (!mine) return undefined

    let pending = false

    const busy = () => {
      const el = document.activeElement
      return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
    }

    const check = async () => {
      try {
        if (!pending) {
          const res = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' })
          const latest = entryOf(await res.text())
          if (latest && latest !== mine) pending = true
        }
        if (pending && !busy()) window.location.reload()
      } catch {
        /* النت قطع — نجرّب الدورة الجاية */
      }
    }

    const timer = setInterval(check, CHECK_MS)
    /* أول ما الشاشة ترجع قدام الموظف نشوف على طول */
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
