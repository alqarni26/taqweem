(() => {
  const cfg = window.TAQWEEM_CONFIG || {};
  const $ = id => document.getElementById(id);
  const state = { items: [], sb: null };
  $('year').textContent = new Date().getFullYear();

  // ---------- أدوات ----------
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2800); }
  function status(msg, kind = '') { const el = $('loginStatus'); el.textContent = msg; el.className = 'admin-status ' + kind; }
  function typeLabel(t) { return t === 'answer' ? 'نموذج إجابة' : t === 'guide' ? 'ملخص / مورد' : 'اختبار'; }
  function gradeLabel(g) { return g === 'other' || !g ? 'موارد أخرى' : 'الصف ' + ({ '5': 'الخامس', '6': 'السادس', '7': 'السابع', '8': 'الثامن', '9': 'التاسع', '10': 'العاشر' }[String(g)] || g); }
  function sizeLabel(n) { if (!n) return 'ملف'; if (n < 1024) return n + ' بايت'; if (n < 1048576) return (n / 1024).toFixed(0) + ' كيلوبايت'; return (n / 1048576).toFixed(1) + ' ميجابايت'; }
  function safe(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- عرض الشاشات ----------
  function showLogin(msg, kind) {
    $('checkingView').classList.add('hidden');
    $('appView').classList.add('hidden');
    $('siteNav').classList.add('hidden');
    $('menuToggle').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    if (msg) status(msg, kind);
  }
  function showApp(user) {
    $('checkingView').classList.add('hidden');
    $('loginView').classList.add('hidden');
    $('appView').classList.remove('hidden');
    $('siteNav').classList.remove('hidden');
    $('menuToggle').classList.remove('hidden');
    $('teacherName').textContent = user?.user_metadata?.full_name || user?.email || '';
    loadLibrary();
  }

  // ---------- الدخول ----------
  async function hasAccess() {
    const { data, error } = await state.sb.rpc('taqweem_can_view');
    return !error && data === true;
  }
  async function checkSession() {
    const { data } = await state.sb.auth.getSession();
    if (!data.session) return showLogin();
    if (await hasAccess()) return showApp(data.session.user);
    await state.sb.auth.signOut();
    showLogin('حسابك غير مفعّل حاليًا. تواصل مع إدارة المكتبة.', 'error');
  }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.submitter || $('loginForm').querySelector('button');
    btn.disabled = true; status('جارٍ التحقق من بيانات الدخول…');
    try {
      const { data, error } = await state.sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
      if (error) { status('البريد أو كلمة المرور غير صحيحة.', 'error'); return; }
      if (!(await hasAccess())) { await state.sb.auth.signOut(); status('هذا الحساب غير مفعّل للدخول إلى المكتبة.', 'error'); return; }
      $('password').value = ''; status('');
      showApp(data.user);
    } finally { btn.disabled = false; }
  });
  $('logoutBtn').addEventListener('click', async () => {
    await state.sb.auth.signOut();
    state.items = []; $('resourceGrid').innerHTML = '';
    $('siteNav').classList.remove('open');
    showLogin('تم تسجيل الخروج.', 'success');
  });

  // ---------- المكتبة ----------
  function visibleItems() {
    const q = $('searchInput').value.trim().toLowerCase(), g = $('gradeFilter').value, t = $('typeFilter').value;
    return state.items.filter(x =>
      (!q || [x.title, x.description, x.file_name, gradeLabel(x.grade), typeLabel(x.type)].join(' ').toLowerCase().includes(q)) &&
      (g === 'all' || String(x.grade) === g) &&
      (t === 'all' || x.type === t));
  }
  function render() {
    const items = visibleItems();
    $('totalCount').textContent = state.items.length;
    $('gradeCount').textContent = new Set(state.items.filter(x => x.grade !== 'other').map(x => String(x.grade))).size;
    const answers = state.items.filter(x => x.type === 'answer').length;
    if (answers) { $('answerCount').textContent = answers; $('answerLabel').textContent = 'نموذج إجابة'; }
    else {
      const last = state.items.reduce((m, x) => Math.max(m, Date.parse(x.created_at) || 0), 0);
      $('answerCount').textContent = last ? new Date(last).toLocaleDateString('ar-OM', { day: 'numeric', month: 'short' }) : '—';
      $('answerLabel').textContent = 'آخر تحديث';
    }
    $('shownCount').textContent = items.length;
    $('resourceGrid').innerHTML = '';
    $('emptyState').classList.toggle('hidden', items.length !== 0);
    items.forEach(x => {
      const card = document.createElement('article');
      card.className = 'resource-card';
      card.dataset.grade = ['5', '6', '7', '8', '9', '10'].includes(String(x.grade)) ? String(x.grade) : 'other';
      const isNew = Date.now() - (Date.parse(x.created_at) || 0) < 7 * 864e5;
      const symbol = x.type === 'answer' ? '✓' : x.type === 'guide' ? '▤' : '▧';
      card.innerHTML = `<div class="resource-top"><span class="file-symbol ${safe(x.type)}">${symbol}</span>${isNew ? '<span class="new-badge">جديد</span>' : ''}<span class="file-tag">${safe(typeLabel(x.type))}</span></div><h3>${safe(x.title)}</h3><p class="resource-desc">${safe(x.description || 'مورد تعليمي متاح للتنزيل.')}</p><div class="resource-meta"><span class="grade-chip">${safe(gradeLabel(x.grade))}</span><span>${safe(x.term || '')}</span><span>${safe(x.year || '')}</span></div><div class="resource-bottom"><span class="file-size">${safe((x.file_name || 'ملف').split('.').pop().toUpperCase())} · ${sizeLabel(x.file_size)}</span><a class="download-btn" href="#" data-download="${safe(x.id)}">تنزيل الملف <span>↓</span></a></div>`;
      $('resourceGrid').appendChild(card);
    });
  }
  async function loadLibrary() {
    $('resourceGrid').innerHTML = '<div class="loading-state"><span class="spinner"></span><p>جارٍ تجهيز المكتبة…</p></div>';
    const { data, error } = await state.sb.from('resources').select('*').eq('published', true).order('created_at', { ascending: false });
    if (error) { $('libraryStatus').textContent = 'تعذّر تحميل المكتبة. حاول مرة أخرى.'; state.items = []; }
    else {
      const gOrder = g => ({ '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10 }[String(g)] || 99), tOrder = { exam: 0, answer: 1, guide: 2 };
      state.items = (data || []).sort((a, b) => gOrder(a.grade) - gOrder(b.grade) || (tOrder[a.type] ?? 9) - (tOrder[b.type] ?? 9) || String(a.title).localeCompare(String(b.title), 'ar'));
      $('libraryStatus').textContent = state.items.length ? 'المكتبة جاهزة للبحث' : 'لا توجد موارد منشورة بعد'; }
    render();
  }
  async function download(id, btn) {
    const x = state.items.find(i => String(i.id) === String(id));
    if (!x || !x.storage_path) { toast('هذا المورد غير متاح للتنزيل.'); return; }
    const label = btn.innerHTML;
    btn.classList.add('busy'); btn.innerHTML = 'جارٍ التنزيل… <span class="spinner" style="width:13px;height:13px;border-width:2px"></span>';
    const done = () => { btn.classList.remove('busy'); btn.innerHTML = label; };
    // رابط مؤقت مع اسم الملف الأصلي، ويُفتح في نفس الصفحة ليعمل على الجوال
    const { data, error } = await state.sb.storage.from('resources').createSignedUrl(x.storage_path, 60, { download: x.file_name || true });
    if (error) { done(); toast('تعذّر تنزيل الملف. تأكد أن حسابك مفعّل.'); return; }
    window.location.assign(data.signedUrl);
    setTimeout(() => { done(); toast('بدأ تنزيل الملف.'); }, 2500);
  }

  $('resourceGrid').addEventListener('click', e => { const a = e.target.closest('[data-download]'); if (a) { e.preventDefault(); download(a.dataset.download, a); } });
  ['searchInput', 'gradeFilter', 'typeFilter'].forEach(id => $(id).addEventListener(id === 'searchInput' ? 'input' : 'change', render));
  function reset() { $('searchInput').value = ''; $('gradeFilter').value = 'all'; $('typeFilter').value = 'all'; render(); }
  $('resetFilters').addEventListener('click', reset);
  $('emptyReset').addEventListener('click', reset);
  $('menuToggle').addEventListener('click', () => { const open = $('siteNav').classList.toggle('open'); $('menuToggle').setAttribute('aria-expanded', open); });

  // ---------- البدء ----------
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) { showLogin('تعذّر الاتصال بالخادم. حدّث الصفحة لاحقًا.', 'error'); return; }
  state.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  checkSession().catch(() => showLogin('تعذّر الاتصال بالخادم. تحقق من الإنترنت.', 'error'));
})();
