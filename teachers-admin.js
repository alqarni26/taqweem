// إدارة حسابات المعلمين — تعمل داخل لوحة التحكم بعد دخول المسؤول
(() => {
  const cfg = window.TAQWEEM_CONFIG || {};
  if (!window.supabase || !cfg.supabaseUrl) return;
  const $ = id => document.getElementById(id);
  // نفس جلسة المسؤول (مشتركة عبر المتصفح)
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  // عميل منفصل لإنشاء الحساب حتى لا تُستبدل جلسة المسؤول بجلسة المعلم
  const signupClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'taqweem-signup' }
  });
  let teachers = [], lastCreated = null, loaded = false;

  function status(msg, kind = '') { const el = $('teacherStatus'); el.textContent = msg; el.className = 'admin-status full ' + kind; }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function arabicError(m = '') {
    if (/already registered|already been registered/i.test(m)) return 'هذا البريد مسجّل مسبقًا.';
    if (/password/i.test(m)) return 'كلمة المرور ضعيفة أو قصيرة.';
    if (/email/i.test(m) && /invalid/i.test(m)) return 'صيغة البريد غير صحيحة.';
    if (/signups not allowed|signup.*disabled/i.test(m)) return 'إنشاء الحسابات معطّل في إعدادات Supabase. فعّل «Allow new users to sign up».';
    if (/rate limit/i.test(m)) return 'محاولات كثيرة متتالية. انتظر دقيقة ثم أعد المحاولة.';
    return m || 'خطأ غير معروف';
  }

  async function load() {
    const { data, error } = await sb.from('teachers').select('*').order('created_at', { ascending: false });
    if (error) { $('teacherRows').innerHTML = '<tr><td colspan="4">تعذّر تحميل الحسابات. تأكد من تشغيل ملف teachers-access.sql.</td></tr>'; return; }
    teachers = data || [];
    $('teacherRows').innerHTML = teachers.length
      ? teachers.map(t => `<tr><td>${esc(t.full_name)}</td><td dir="ltr" style="text-align:right">${esc(t.email)}</td><td>${t.active ? '<span style="color:#16855f">مفعّل</span>' : '<span style="color:#a67a2e">موقوف</span>'}</td><td><button class="table-action ${t.active ? 'delete-action' : 'edit-action'}" data-toggle="${esc(t.user_id)}">${t.active ? 'إيقاف' : 'تفعيل'}</button></td></tr>`).join('')
      : '<tr><td colspan="4">لا توجد حسابات بعد. أنشئ أول حساب من النموذج أعلاه.</td></tr>';
  }

  $('genPass').addEventListener('click', () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const rnd = crypto.getRandomValues(new Uint32Array(10));
    $('tPass').value = Array.from(rnd, n => chars[n % chars.length]).join('');
  });

  $('teacherForm').addEventListener('submit', async e => {
    e.preventDefault();
    const full_name = $('tName').value.trim(), email = $('tEmail').value.trim().toLowerCase(), password = $('tPass').value;
    const btn = $('tSave'); btn.disabled = true; status('جارٍ إنشاء الحساب…'); $('tCopy').classList.add('hidden');
    try {
      const { data, error } = await signupClient.auth.signUp({ email, password, options: { data: { full_name } } });
      if (error) throw error;
      if (!data.user || (data.user.identities && data.user.identities.length === 0)) throw new Error('already registered');
      await signupClient.auth.signOut({ scope: 'local' });
      const { error: insErr } = await sb.from('teachers').insert({ user_id: data.user.id, full_name, email });
      if (insErr) throw insErr;
      lastCreated = { full_name, email, password };
      status(data.session
        ? 'تم إنشاء الحساب وتفعيله. يمكنك نسخ بيانات الدخول وإرسالها للمعلم.'
        : 'تم إنشاء الحساب، لكن خيار «تأكيد البريد» مفعّل في Supabase؛ لن يستطيع المعلم الدخول قبل تأكيد بريده. يُفضّل إيقاف هذا الخيار.',
        data.session ? 'success' : 'error');
      $('tCopy').classList.remove('hidden');
      $('teacherForm').reset();
      await load();
    } catch (err) {
      status('لم يُنشأ الحساب: ' + arabicError(err.message), 'error');
    } finally { btn.disabled = false; }
  });

  $('tCopy').addEventListener('click', async () => {
    if (!lastCreated) return;
    const link = location.href.replace(/admin\.html.*$/, '');
    const text = `مرحبًا ${lastCreated.full_name}\nتم إنشاء حسابك في مكتبة «مجموعة التقويم التربوي»\nالرابط: ${link}\nالبريد: ${lastCreated.email}\nكلمة المرور: ${lastCreated.password}`;
    try { await navigator.clipboard.writeText(text); status('تم النسخ. الصقها في رسالة للمعلم.', 'success'); }
    catch { prompt('انسخ النص التالي:', text); }
  });

  $('teacherRows').addEventListener('click', async e => {
    const b = e.target.closest('[data-toggle]'); if (!b) return;
    const t = teachers.find(x => x.user_id === b.dataset.toggle); if (!t) return;
    if (t.active && !confirm(`إيقاف حساب «${t.full_name}»؟ لن يستطيع دخول المكتبة حتى تعيد تفعيله.`)) return;
    b.disabled = true;
    const { error } = await sb.from('teachers').update({ active: !t.active }).eq('user_id', t.user_id);
    if (error) status('تعذّر تحديث الحالة: ' + error.message, 'error');
    await load();
  });

  // حمّل القائمة عند دخول المسؤول
  function maybeLoad(session) { if (session && !loaded) { loaded = true; load(); } if (!session) loaded = false; }
  sb.auth.getSession().then(({ data }) => maybeLoad(data.session));
  sb.auth.onAuthStateChange((_e, session) => maybeLoad(session));
  // احتياط: عند ظهور لوحة التحكم بعد تسجيل الدخول
  const dash = $('dashboardView');
  new MutationObserver(() => {
    if (dash.classList.contains('hidden')) { loaded = false; return; }
    sb.auth.getSession().then(({ data }) => maybeLoad(data.session));
  }).observe(dash, { attributes: true, attributeFilter: ['class'] });
})();
