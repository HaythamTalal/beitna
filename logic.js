// قواعد مشتركة بين التطبيق وقاعدة البيانات: التواريخ والجدولة وأوقات الصلاة.
const TZ = 180; // توقيت السعودية بالدقائق

function today(now) { return new Date((now || Date.now()) + TZ * 60000).toISOString().slice(0, 10); }
function nowMin(now) { const d = new Date((now || Date.now()) + TZ * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
function addDays(s, n) { return new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
function diffDays(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); }
function weekday(s) { return new Date(s + 'T00:00:00Z').getUTCDay(); }

// freq: d يومي، w أيام محددة، n كل عدد أيام، o مرة واحدة
function scheduled(t, day) {
  if (t.start && day < t.start) return false;
  if (t.freq === 'd') return true;
  if (t.freq === 'w') return (t.days || []).indexOf(weekday(day)) >= 0;
  if (t.freq === 'n') return diffDays(day, t.start) % Math.max(1, (t.days || [7])[0]) === 0;
  return day === t.start;
}

// حالة المهمة في يوم: null إن لم تكن مطلوبة، وإلا {done, late}
function taskState(t, day, logs, rest) {
  if (!t.active) return null;
  const mine = logs.filter((l) => l.task === t.id);
  const at = mine.find((l) => l.date === day);
  if (at && at.state === 'skip') return null;
  if (at) return { done: true, late: 0 };
  if ((rest || []).indexOf(weekday(day)) >= 0 && t.freq !== 'o') return null;
  if (t.freq === 'd') return scheduled(t, day) ? { done: false, late: 0 } : null;
  let due = null;
  for (let i = 0; i <= 60; i++) { const d = addDays(day, -i); if (t.start && d < t.start) break; if (scheduled(t, d)) { due = d; break; } }
  if (!due || mine.some((l) => l.date >= due && l.date < day)) return null;
  let late = 0; // لا نعد يوم الراحة تأخيرًا
  for (let d = due; d < day; d = addDays(d, 1)) if ((rest || []).indexOf(weekday(d)) < 0) late++;
  return { done: false, late };
}

// أيام رمضان حسب تقويم أم القرى: العشاء فيها بعد المغرب بساعتين
const RAMADAN = [['2026-02-18','2026-03-19'],['2027-02-08','2027-03-08'],['2028-01-28','2028-02-25'],['2029-01-16','2029-02-13'],['2030-01-05','2030-02-03'],['2030-12-26','2031-01-23'],['2031-12-16','2032-01-13'],['2032-12-04','2033-01-02'],['2033-11-23','2033-12-22'],['2034-11-12','2034-12-11'],['2035-11-01','2035-11-30'],['2036-10-21','2036-11-18'],['2037-10-10','2037-11-08'],['2038-09-30','2038-10-28'],['2039-09-19','2039-10-18']];

// أوقات الصلاة بتقويم أم القرى، بالدقائق منذ منتصف الليل
function prayerTimes(lat, lon, day) {
  const R = Math.PI / 180, sin = (x) => Math.sin(x * R), cos = (x) => Math.cos(x * R), tan = (x) => Math.tan(x * R);
  const acos = (x) => Math.acos(Math.max(-1, Math.min(1, x))) / R;
  const base = Date.parse(day + 'T00:00:00Z') / 864e5 + 2440587.5 - 2451545;
  const sun = (h) => {
    const D = base + h / 24, g = 357.529 + 0.98560028 * D, q = 280.459 + 0.98564736 * D;
    const L = q + 1.915 * sin(g) + 0.02 * sin(2 * g), e = 23.439 - 0.00000036 * D;
    let ra = Math.atan2(cos(e) * sin(L), cos(L)) / R / 15; ra = ((ra % 24) + 24) % 24;
    let eq = q / 15 - ra; eq = ((eq + 12) % 24 + 24) % 24 - 12;
    return { dec: Math.asin(sin(e) * sin(L)) / R, eq };
  };
  const noon = (h) => 12 - lon / 15 - sun(h).eq; // توقيت عالمي
  const arc = (alt, h) => { const d = sun(h).dec; return acos((sin(alt) - sin(lat) * sin(d)) / (cos(lat) * cos(d))) / 15; };
  const it = (f, h) => { for (let i = 0; i < 3; i++) h = f(h); return h; };
  const dhuhr = it(noon, 9), rise = it((h) => noon(h) - arc(-0.833, h), 3), set = it((h) => noon(h) + arc(-0.833, h), 15);
  const fajr = it((h) => noon(h) - arc(-18.5, h), 2);
  const asr = it((h) => noon(h) + arc(Math.atan(1 / (1 + Math.tan(Math.abs(lat - sun(h).dec) * R))) / R, h), 12);
  const ram = RAMADAN.some((r) => day >= r[0] && day <= r[1]);
  const m = (h) => Math.round(h * 60 + TZ), mg = m(set), night = 1440 + m(fajr) - mg;
  return { fajr: m(fajr), rise: m(rise), duha: m(rise) + 15, dhuhr: m(dhuhr), asr: m(asr), maghrib: mg, isha: mg + (ram ? 120 : 90), qiyam: Math.round(mg + night * 2 / 3) % 1440 };
}
function hm(min) { const h = Math.floor(min / 60) % 24, x = h % 12 || 12; return x + ':' + String(min % 60).padStart(2, '0'); }
