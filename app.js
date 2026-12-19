// ============================================================
// ClinicFlow — نسخة متجاوبة (قائمة جانبية منزلقة على الموبايل)
// ============================================================

window.__clinicflow_started__ = true;

const API_BASE = window.SUPABASE_URL;
const ANON_KEY = window.SUPABASE_ANON_KEY;
const STORAGE_KEY = 'clinicflow_session';

const COMMON_CONDITIONS = [
    'السكري (Type 2 Diabetes)',
    'ضغط الدم المرتفع (Hypertension)',
    'السرطان (Cancer)',
    'أمراض القلب',
    'الفشل الكلوي',
    'الربو',
    'الغدة الدرقية',
];

function showStartupError(title, detail) {
    const el = document.getElementById('app');
    if (el) {
        el.innerHTML = `
            <div style="max-width:600px;margin:40px auto;padding:20px;background:#fee;border:2px solid #f88;border-radius:8px;font-family:sans-serif;direction:rtl;text-align:right;">
                <h2 style="color:#c00;margin-top:0;">${title}</h2>
                <p style="color:#600;white-space:pre-wrap;">${detail}</p>
            </div>`;
    }
}

function showMessage(text, type = 'info') {
    const colors = {
        error: { bg: '#fee2e2', border: '#f87171', text: '#991b1b' },
        success: { bg: '#dcfce7', border: '#4ade80', text: '#166534' },
        info: { bg: '#dbeafe', border: '#60a5fa', text: '#1e40af' },
    };
    const c = colors[type] || colors.info;
    let banner = document.getElementById('clinicflow-message-banner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'clinicflow-message-banner';
        banner.style.cssText = `position:fixed;top:0;left:0;right:0;z-index:9999;margin:0;padding:14px 20px;font-family:'Cairo',sans-serif;direction:rtl;text-align:right;font-size:15px;line-height:1.5;`;
        document.body.prepend(banner);
    }
    banner.style.background = c.bg;
    banner.style.borderBottom = `2px solid ${c.border}`;
    banner.style.color = c.text;
    banner.textContent = text;
    banner.style.display = 'block';
    clearTimeout(window.__clinicflow_msg_timeout__);
    window.__clinicflow_msg_timeout__ = setTimeout(() => { banner.style.display = 'none'; }, 5000);
}

// ---------- طبقة اتصال خام بـ Supabase ----------

async function authRequest(path, body) {
    const res = await fetch(`${API_BASE}/auth/v1/${path}`, {
        method: 'POST',
        headers: { 'apikey': ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error_description || data.msg || data.error || 'حدث خطأ في المصادقة');
    }
    return data;
}

async function getAuthUser(accessToken) {
    const res = await fetch(`${API_BASE}/auth/v1/user`, {
        headers: { 'apikey': ANON_KEY, 'Authorization': 'Bearer ' + accessToken },
    });
    if (!res.ok) return null;
    return res.json();
}

let __refreshPromise = null;
async function refreshAccessToken(oldToken) {
    const stored = loadStoredSession();
    if (stored && stored.access_token && stored.access_token !== oldToken) return stored.access_token;
    if (!stored || !stored.refresh_token) return null;
    if (!__refreshPromise) {
        __refreshPromise = authRequest('token?grant_type=refresh_token', { refresh_token: stored.refresh_token })
            .then(fresh => {
                saveSession(fresh);
                if (window.__cfApp) window.__cfApp.session = fresh;
                return fresh.access_token;
            })
            .catch(() => null)
            .finally(() => { __refreshPromise = null; });
    }
    return __refreshPromise;
}

async function pgFetch(path, { method = 'GET', body, accessToken, extraHeaders = {} } = {}) {
    const send = (tok) => fetch(`${API_BASE}/rest/v1/${path}`, {
        method,
        headers: {
            'apikey': ANON_KEY,
            'Authorization': 'Bearer ' + tok,
            'Content-Type': 'application/json',
            ...extraHeaders,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let res = await send(accessToken);
    if (res.status === 401) {
        const fresh = await refreshAccessToken(accessToken);
        if (fresh) res = await send(fresh);
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
        const msg = (data && (data.message || data.error_description || data.msg)) || 'حدث خطأ في الطلب';
        throw new Error(msg);
    }
    return data;
}

async function callManageUsers(action, payload = {}) {
    const run = (tok) => fetch(`${API_BASE}/functions/v1/manage-users`, {
        method: 'POST',
        headers: { 'apikey': ANON_KEY, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
    });
    const tok = window.__cfApp ? window.__cfApp.token : null;
    let res = await run(tok);
    if (res.status === 401) {
        const fresh = await refreshAccessToken(tok);
        if (fresh) res = await run(fresh);
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error('الدالة السحابية manage-users غير منشورة بعد في Supabase');
    if (!res.ok) throw new Error(data.error || data.message || 'تعذّر تنفيذ العملية');
    return data;
}

function pgRpc(fnName, params, accessToken) {
    return pgFetch(`rpc/${fnName}`, { method: 'POST', body: params, accessToken });
}

function saveSession(session) { localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); }
function loadStoredSession() {
    try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; }
    catch { return null; }
}
function clearSession() { localStorage.removeItem(STORAGE_KEY); }

function fmtDate(d) { return d ? new Date(d).toLocaleDateString('ar-EG') : '-'; }
function esc(s) { return (s ?? '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function toYMD(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}
function addMonthsYMD(base, n) {
    const d = new Date(base.getFullYear(), base.getMonth() + n, 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(base.getDate(), last));
    return toYMD(d);
}
const SPECIALTY_LABELS = {
    obgyn: '🤰 نساء وتوليد', diabetes_hypertension: '💊 سكر وضغط', chronic: '💊 سكر وضغط',
    cardiology: '❤️ قلب', oncology: '🎗️ أورام', general: '🏥 عامة',
};

// ---------- التطبيق ----------

class ClinicApp {
    constructor() {
        this.session = null;
        this.profile = null;
        this.clinic = null;
        this.currentPage = 'login';
        window.__cfApp = this;
        this.selectedPatient = null;
        this.isAdmin = false;
        this._adminClinics = [];
        this._patientsCache = [];
        this.init().catch((e) => {
            console.error(e);
            showStartupError('حدث خطأ أثناء تحميل التطبيق', e.message || String(e));
        });
    }

    async init() {
        const stored = loadStoredSession();
        if (stored && stored.access_token) {
            const user = await getAuthUser(stored.access_token);
            if (user) {
                this.session = { ...stored, user };
            } else if (stored.refresh_token) {
                try {
                    const refreshed = await authRequest('token?grant_type=refresh_token', { refresh_token: stored.refresh_token });
                    this.session = refreshed;
                    saveSession(refreshed);
                } catch { clearSession(); }
            } else {
                clearSession();
            }
        }
        if (this.session) await this.afterAuth();
        else this.currentPage = 'login';
        this.render();
        this.runPageLoader();
    }

    async loadProfile() {
        try {
            const rows = await pgFetch(`profiles?id=eq.${this.session.user.id}&select=*`, { accessToken: this.session.access_token });
            this.profile = rows && rows[0] ? rows[0] : null;
        } catch (e) {
            console.error(e);
            this.profile = null;
            this._lastProfileError = e.message;
        }
    }

    async loadClinic() {
        try {
            const rows = await pgFetch(`clinics?id=eq.${this.profile.clinic_id}&select=*`, { accessToken: this.token });
            this.clinic = rows && rows[0] ? rows[0] : { specialty: 'general' };
        } catch (e) {
            console.error(e);
            this.clinic = { specialty: 'general' };
        }
    }

    // خرائط التخصص: كل تخصص له هوية بصرية مستقلة
    get specialtyTheme() {
        let specialty = this.clinic?.specialty || 'general';
        if (specialty === 'chronic') specialty = 'diabetes_hypertension';
        const themes = {
            obgyn: { key: 'obgyn', color: 'pink', from: 'from-pink-500', to: 'to-rose-400', label: 'عيادة النساء والتوليد', icon: '🤰' },
            diabetes_hypertension: { key: 'diabetes_hypertension', color: 'amber', from: 'from-amber-500', to: 'to-orange-400', label: 'عيادة السكر والضغط', icon: '💊' },
            cardiology: { key: 'cardiology', color: 'rose', from: 'from-rose-600', to: 'to-red-400', label: 'عيادة القلب', icon: '❤️' },
            oncology: { key: 'oncology', color: 'purple', from: 'from-purple-600', to: 'to-fuchsia-400', label: 'عيادة الأورام', icon: '🎗️' },
            general: { key: 'general', color: 'blue', from: 'from-blue-600', to: 'to-cyan-400', label: 'عيادة عامة', icon: '🏥' },
        };
        return themes[specialty] || themes.general;
    }

    get commonConditionsForSpecialty() {
        const key = this.specialtyTheme.key;
        const lists = {
            diabetes_hypertension: ['السكري (Type 2 Diabetes)', 'السكري (Type 1 Diabetes)', 'ضغط الدم المرتفع (Hypertension)', 'الكوليسترول المرتفع'],
            cardiology: ['أمراض الشريان التاجي', 'قصور القلب', 'عدم انتظام ضربات القلب', 'ارتفاع ضغط الدم الرئوي'],
            oncology: ['سرطان الثدي', 'سرطان القولون', 'سرطان الرئة', 'سرطان الدم (اللوكيميا)', 'سرطان أخرى'],
            general: COMMON_CONDITIONS,
            obgyn: COMMON_CONDITIONS,
        };
        return lists[key] || COMMON_CONDITIONS;
    }

    logout() {
        clearSession();
        this.session = null;
        this.profile = null;
        this.clinic = null;
        this.isAdmin = false;
        this.currentPage = 'login';
        this.render();
    }

    get token() { return this.session?.access_token; }

    // موظف الاستقبال يشوف بيانات المريض الأساسية والمواعيد بس
    get isClinicalRole() {
        return this.profile && ['doctor', 'admin', 'nurse'].includes(this.profile.role);
    }

    // ---------- بعد تسجيل الدخول: مدير المنصة / عيادة / اشتراك ----------
    async afterAuth() {
        this.isAdmin = false;
        this.profile = null;
        this.clinic = null;
        try {
            this.isAdmin = (await pgRpc('is_platform_admin', {}, this.token)) === true;
        } catch (e) { console.error(e); }
        if (this.isAdmin) { this.currentPage = 'admin'; return; }
        await this.loadProfile();
        if (!this.profile) { this.currentPage = 'no-clinic'; return; }
        await this.loadClinic();
        this.currentPage = this.subscriptionLocked ? 'locked' : 'dashboard';
    }

    // يرجع false لو الاشتراك سليم، أو 'inactive' / 'expired'
    get subscriptionLocked() {
        const c = this.clinic;
        if (!c) return false;
        if (c.is_active === false) return 'inactive';
        if (c.subscription_end) {
            const end = new Date(c.subscription_end + 'T23:59:59');
            if (end < new Date()) return 'expired';
        }
        return false;
    }

    runPageLoader() {
        if (this.currentPage === 'dashboard') this.loadDashboard();
        if (this.currentPage === 'admin') this.loadAdmin();
    }

    // ---------- Auth ----------
    async login(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const session = await authRequest('token?grant_type=password', { email: form.get('email'), password: form.get('password') });
            this.session = session;
            saveSession(session);
            await this.afterAuth();
            this.render();
            this.runPageLoader();
        } catch (e) { showMessage('فشل تسجيل الدخول: ' + e.message, 'error'); }
    }

    async registerAccount(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const result = await authRequest('signup', { email: form.get('email'), password: form.get('password') });
            if (!result.access_token) {
                showMessage('تم إنشاء الحساب. تحقق من بريدك لتأكيد الحساب، ثم سجّل الدخول.', 'info');
                this.navigate('login');
                return;
            }
            this.session = result;
            saveSession(result);
            this._pendingClinicName = form.get('clinic_name');
            this._pendingAdminName = form.get('admin_full_name');
            this._pendingSpecialty = form.get('specialty') || 'general';
            await this.finishClinicRegistration();
        } catch (e) { showMessage('فشل إنشاء الحساب: ' + e.message, 'error'); }
    }

    async completeSignup(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        this._pendingClinicName = form.get('clinic_name');
        this._pendingAdminName = form.get('admin_full_name');
        this._pendingSpecialty = form.get('specialty') || 'general';
        await this.finishClinicRegistration();
    }

    async finishClinicRegistration() {
        try {
            await pgRpc('register_clinic', {
                p_clinic_name: this._pendingClinicName,
                p_admin_full_name: this._pendingAdminName,
                p_specialty: this._pendingSpecialty || 'general',
            }, this.token);
            await this.loadProfile();
            await this.loadClinic();
            this.navigate('dashboard');
        } catch (e) { showMessage('فشل إنشاء العيادة: ' + e.message, 'error'); }
    }

    // ---------- Navigation ----------
    navigate(page, data = null) {
        this.currentPage = page;
        if (data) this.selectedPatient = data;
        this.render();
        if (page === 'dashboard') this.loadDashboard();
        if (page === 'patients') this.loadPatients();
        if (page === 'appointments') this.loadAppointments();
        if (page === 'patient-detail') this.loadPatientDetail();
        if (page === 'invoices') this.loadInvoices();
        if (page === 'reports') this.loadReports();
        if (page === 'team') this.loadTeam();
    }

    // ---------- Dashboard ----------
    async loadDashboard() {
        const token = this.token;
        try {
            const [todayCount, patients, visits, pregnancies] = await Promise.all([
                this._todayAppointmentsCount(token),
                pgFetch('patients?select=id', { accessToken: token }),
                pgFetch('visits?select=id', { accessToken: token }),
                pgFetch('pregnancies?status=eq.active&select=id', { accessToken: token }),
            ]);
            const el1 = document.getElementById('today-appointments');
            const el2 = document.getElementById('total-patients');
            const el3 = document.getElementById('total-visits');
            const el4 = document.getElementById('active-pregnancies');
            if (el1) el1.textContent = todayCount;
            if (el2) el2.textContent = patients.length;
            if (el3) el3.textContent = visits.length;
            if (el4) el4.textContent = pregnancies.length;
        } catch (e) { console.error(e); }

        if (!this.isClinicalRole) {
            const lockedMsg = '<p class="text-gray-400 text-center py-6 text-sm">🔒 متاح للطاقم الطبي فقط</p>';
            ['active-pregnancies-list', 'chronic-conditions-list', 'cardiology-conditions-list', 'oncology-conditions-list'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = lockedMsg;
            });
            return;
        }

        try {
            const pregnancies = await pgFetch('active_pregnancies_view?select=*&order=edd_date.asc', { accessToken: token });
            let patientsById = {};
            if (pregnancies && pregnancies.length) {
                const ids = pregnancies.map(p => p.patient_id).join(',');
                const patients = await pgFetch(`patients?id=in.(${ids})&select=id,name`, { accessToken: token });
                patientsById = Object.fromEntries(patients.map(p => [p.id, p.name]));
            }
            const el = document.getElementById('active-pregnancies-list');
            if (el) {
                el.innerHTML = (pregnancies && pregnancies.length)
                    ? pregnancies.map(p => `
                        <div class="flex justify-between items-center border-b border-gray-100 py-3">
                            <div>
                                <span class="font-semibold text-gray-800">${esc(patientsById[p.patient_id] || 'مريضة')}</span>
                                <span class="text-sm text-gray-500 mr-2">أسبوع ${p.current_ga_weeks ?? '-'} + ${p.current_ga_days ?? 0} يوم</span>
                            </div>
                            <span class="text-xs bg-pink-50 text-pink-700 px-2 py-1 rounded-full">EDD: ${fmtDate(p.edd_date)}</span>
                        </div>`).join('')
                    : '<p class="text-gray-400 text-center py-6">لا توجد حالات حمل نشطة حاليًا</p>';
            }
        } catch (e) { console.error(e); }

        try {
            const allConditions = await pgFetch('chronic_conditions?status=eq.active&select=*,patients(name)&order=created_at.desc&limit=40', { accessToken: token });
            const isCancer = (name) => /سرطان|cancer|ورم خبيث|أورام/i.test(name || '');
            const isCardiac = (name) => /قلب|شريان تاجي|cardiac|heart/i.test(name || '');
            const oncologyOnly = (allConditions || []).filter(c => isCancer(c.condition_name)).slice(0, 8);
            const cardiologyOnly = (allConditions || []).filter(c => !isCancer(c.condition_name) && isCardiac(c.condition_name)).slice(0, 8);
            const chronicOnly = (allConditions || []).filter(c => !isCancer(c.condition_name) && !isCardiac(c.condition_name)).slice(0, 8);

            const renderConditionRow = (c, badgeColor) => `
                <div class="flex justify-between items-center border-b border-gray-100 py-3">
                    <div>
                        <span class="font-semibold text-gray-800">${esc(c.patients?.name || 'مريض')}</span>
                        <span class="text-sm text-gray-500 mr-2">${esc(c.condition_name)}</span>
                    </div>
                    <span class="text-xs bg-${badgeColor}-50 text-${badgeColor}-700 px-2 py-1 rounded-full">${esc(c.status)}</span>
                </div>`;

            const chronicEl = document.getElementById('chronic-conditions-list');
            if (chronicEl) {
                chronicEl.innerHTML = chronicOnly.length
                    ? chronicOnly.map(c => renderConditionRow(c, 'amber')).join('')
                    : '<p class="text-gray-400 text-center py-6">لا توجد حالات نشطة</p>';
            }
            const cardiologyEl = document.getElementById('cardiology-conditions-list');
            if (cardiologyEl) {
                cardiologyEl.innerHTML = cardiologyOnly.length
                    ? cardiologyOnly.map(c => renderConditionRow(c, 'rose')).join('')
                    : '<p class="text-gray-400 text-center py-6">لا توجد حالات قلب نشطة</p>';
            }
            const oncologyEl = document.getElementById('oncology-conditions-list');
            if (oncologyEl) {
                oncologyEl.innerHTML = oncologyOnly.length
                    ? oncologyOnly.map(c => renderConditionRow(c, 'purple')).join('')
                    : '<p class="text-gray-400 text-center py-6">لا توجد حالات أورام نشطة</p>';
            }
        } catch (e) { console.error(e); }
    }

    async _todayAppointmentsCount(token) {
        const today = new Date();
        const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
        const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toISOString();
        const rows = await pgFetch(`appointments?select=id&start_time=gte.${start}&start_time=lt.${end}`, { accessToken: token });
        return rows.length;
    }

    // ---------- Patients ----------
    async loadPatients() {
        try {
            const data = await pgFetch('patients?select=*&order=created_at.desc', { accessToken: this.token });
            this._patientsCache = data || [];
            this.renderPatients(data);
        } catch (e) { showMessage('تعذّر تحميل المرضى: ' + e.message, 'error'); }
    }

    filterPatients(query) {
        const q = (query || '').trim().toLowerCase();
        if (!q) { this.renderPatients(this._patientsCache); return; }
        const filtered = this._patientsCache.filter(p =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.phone || '').toLowerCase().includes(q) ||
            (p.patient_number || '').toLowerCase().includes(q)
        );
        this.renderPatients(filtered);
    }

    async createPatient(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        const token = this.token;
        try {
            const branches = await pgFetch(`branches?clinic_id=eq.${this.profile.clinic_id}&select=id&limit=1`, { accessToken: token });
            const branchId = branches && branches[0] ? branches[0].id : null;
            const payload = {
                clinic_id: this.profile.clinic_id,
                branch_id: branchId,
                name: form.get('name'),
                gender: form.get('gender'),
                phone: form.get('phone'),
                date_of_birth: form.get('date_of_birth') || null,
                allergies: form.get('allergies') || null,
                chronic_conditions: form.get('chronic_conditions') || null,
            };
            const rows = await pgFetch('patients', { method: 'POST', body: payload, accessToken: token, extraHeaders: { 'Prefer': 'return=representation' } });
            showMessage('تم إضافة المريض بنجاح! رقم الملف: ' + rows[0].patient_number, 'success');
            event.target.reset();
            this.loadPatients();
        } catch (e) { showMessage('حدث خطأ: ' + e.message, 'error'); }
    }

    renderPatients(patients) {
        const container = document.getElementById('patients-list');
        if (!container) return;
        if (!patients || patients.length === 0) {
            container.innerHTML = '<p class="text-gray-400 text-center py-10">لا يوجد مرضى بعد — أضف أول مريض من النموذج</p>';
            return;
        }
        container.innerHTML = patients.map(p => `
            <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3 hover:shadow-md transition-shadow">
                <div class="flex justify-between items-center">
                    <div>
                        <h3 class="font-bold text-gray-800">${esc(p.name)}</h3>
                        <p class="text-xs text-gray-500 mt-1">رقم الملف: ${esc(p.patient_number)} · ${esc(p.phone || '-')}</p>
                    </div>
                    <button data-id="${p.id}" class="view-patient-btn bg-blue-600 text-white text-sm px-4 py-2 rounded-lg hover:bg-blue-700">
                        عرض الملف
                    </button>
                </div>
            </div>
        `).join('');
        container.querySelectorAll('.view-patient-btn').forEach(btn => {
            btn.addEventListener('click', () => this.navigate('patient-detail', { id: btn.dataset.id }));
        });
    }

    // ---------- Patient detail ----------
    async loadPatientDetail() {
        const id = this.selectedPatient?.id;
        if (!id) return;
        const token = this.token;

        try {
            const rows = await pgFetch(`patients?id=eq.${id}&select=*`, { accessToken: token });
            this._currentPatient = rows[0];
            if (this._currentPatient) {
                const p = this._currentPatient;
                document.getElementById('patient-detail-header').innerHTML = `
                    <div class="flex justify-between items-start">
                        <div>
                            <h2 class="text-xl font-bold text-gray-800">${esc(p.name)}</h2>
                            <p class="text-sm text-gray-500 mt-1">رقم الملف: ${esc(p.patient_number)} · ${esc(p.phone || '-')} · ${p.gender === 'female' ? 'أنثى' : 'ذكر'}</p>
                            ${p.allergies ? `<p class="text-sm text-red-600 mt-2">⚠️ حساسية: ${esc(p.allergies)}</p>` : ''}
                        </div>
                        <button id="goto-invoice-btn" class="text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700">💵 إنشاء فاتورة</button>
                    </div>`;
                const gotoInvoiceBtn = document.getElementById('goto-invoice-btn');
                if (gotoInvoiceBtn) gotoInvoiceBtn.addEventListener('click', () => this.navigate('invoices'));
            }
        } catch (e) { showMessage('تعذّر تحميل بيانات المريض: ' + e.message, 'error'); }

        this.loadPatientVisits(id, token);
        this.loadPatientPregnancy(id, token);
        this.loadPatientChronic(id, token);
    }

    async loadPatientVisits(id, token) {
        const container = document.getElementById('patient-visits');
        if (!container) return;
        if (!this.isClinicalRole) {
            try {
                const visits = await pgFetch(`visits?patient_id=eq.${id}&select=created_at&order=created_at.desc`, { accessToken: token });
                container.innerHTML = (visits && visits.length)
                    ? `<p class="text-xs text-gray-500 mb-2">عدد الزيارات: ${visits.length}</p>` +
                      visits.map(v => `<div class="border-b border-gray-100 py-2 text-sm text-gray-600">${fmtDate(v.created_at)}</div>`).join('')
                    : '<p class="text-gray-400 text-sm text-center py-4">لا توجد زيارات مسجلة</p>';
            } catch (e) { console.error(e); }
            return;
        }
        try {
            const visits = await pgFetch(`visits?patient_id=eq.${id}&select=*,prescriptions(*)&order=created_at.desc`, { accessToken: token });
            container.innerHTML = `
                <button id="new-visit-btn" class="w-full bg-blue-600 text-white py-2 rounded-lg text-sm hover:bg-blue-700 mb-3">+ تسجيل زيارة/كشف جديد</button>
                <div id="new-visit-form-container"></div>
                <div id="visits-history">
                    ${(visits && visits.length) ? visits.map(v => `
                        <div class="border-b border-gray-100 py-3">
                            <div class="flex justify-between">
                                <span class="font-semibold text-sm">${esc(v.diagnosis || v.chief_complaint)}</span>
                                <span class="text-xs text-gray-400">${fmtDate(v.created_at)}</span>
                            </div>
                            ${v.chief_complaint ? `<p class="text-xs text-gray-500 mt-1">الشكوى: ${esc(v.chief_complaint)}</p>` : ''}
                            ${v.bp_systolic ? `<p class="text-xs text-gray-500">ضغط: ${v.bp_systolic}/${v.bp_diastolic} ${v.weight ? '· الوزن: ' + v.weight + ' كجم' : ''}</p>` : ''}
                            ${v.plan ? `<p class="text-xs text-gray-500 mt-1">الخطة العلاجية: ${esc(v.plan)}</p>` : ''}
                            ${(v.prescriptions && v.prescriptions.length) ? `
                                <div class="mt-2 bg-blue-50 rounded-lg p-2">
                                    <p class="text-xs font-semibold text-blue-700 mb-1">الوصفة الطبية:</p>
                                    ${v.prescriptions.map(p => `<p class="text-xs text-gray-700">• ${esc(p.drug_name)} ${p.dose ? '- ' + esc(p.dose) : ''} ${p.frequency ? '- ' + esc(p.frequency) : ''} ${p.duration_days ? '- ' + p.duration_days + ' يوم' : ''}</p>`).join('')}
                                </div>` : ''}
                            <button data-vid="${v.id}" class="add-prescription-btn text-xs text-blue-600 hover:underline mt-2">+ إضافة دواء للوصفة</button>
                            <div class="prescription-form-slot" data-slot="${v.id}"></div>
                        </div>`).join('') : '<p class="text-gray-400 text-sm text-center py-4">لا توجد زيارات مسجلة</p>'}
                </div>`;
            document.getElementById('new-visit-btn').addEventListener('click', () => this.showNewVisitForm());
            container.querySelectorAll('.add-prescription-btn').forEach(btn => {
                btn.addEventListener('click', () => this.showPrescriptionForm(btn.dataset.vid));
            });
        } catch (e) { showMessage('تعذّر تحميل الزيارات: ' + e.message, 'error'); }
    }

    showNewVisitForm() {
        const container = document.getElementById('new-visit-form-container');
        container.innerHTML = `
            <form id="new-visit-form" class="space-y-2 mb-4 bg-gray-50 p-3 rounded-lg">
                <textarea name="chief_complaint" placeholder="شكوى المريض (سبب الزيارة)" required class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <textarea name="examination" placeholder="الفحص السريري (اختياري)" class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <input name="diagnosis" placeholder="التشخيص" class="w-full px-3 py-2 border rounded-lg text-sm">
                <textarea name="plan" placeholder="الخطة العلاجية" class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <div class="grid grid-cols-2 gap-2">
                    <input name="bp_systolic" type="number" placeholder="الضغط الانقباضي" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="bp_diastolic" type="number" placeholder="الضغط الانبساطي" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <input name="weight" type="number" step="0.1" placeholder="الوزن (كجم)" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="temperature" type="number" step="0.1" placeholder="الحرارة (°C)" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <input name="followup_date" type="date" placeholder="موعد المتابعة القادم" class="w-full px-3 py-2 border rounded-lg text-sm">
                <button type="submit" class="w-full bg-blue-600 text-white py-2 rounded-lg text-sm hover:bg-blue-700">حفظ الزيارة</button>
            </form>`;
        document.getElementById('new-visit-form').addEventListener('submit', (e) => this.createVisit(e));
    }

    async createVisit(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                clinic_id: this.profile.clinic_id,
                patient_id: this.selectedPatient.id,
                doctor_id: this.profile.id,
                chief_complaint: form.get('chief_complaint'),
                examination: form.get('examination') || null,
                diagnosis: form.get('diagnosis') || null,
                plan: form.get('plan') || null,
                bp_systolic: form.get('bp_systolic') ? parseFloat(form.get('bp_systolic')) : null,
                bp_diastolic: form.get('bp_diastolic') ? parseFloat(form.get('bp_diastolic')) : null,
                weight: form.get('weight') ? parseFloat(form.get('weight')) : null,
                temperature: form.get('temperature') ? parseFloat(form.get('temperature')) : null,
                followup_date: form.get('followup_date') || null,
            };
            await pgFetch('visits', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم تسجيل الزيارة بنجاح', 'success');
            this.loadPatientVisits(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    showPrescriptionForm(visitId) {
        const slot = document.querySelector(`.prescription-form-slot[data-slot="${visitId}"]`);
        if (!slot) return;
        slot.innerHTML = `
            <form class="prescription-form space-y-1 mt-2 bg-white border rounded-lg p-2">
                <input name="drug_name" placeholder="اسم الدواء" required class="w-full px-2 py-1.5 border rounded text-xs">
                <div class="grid grid-cols-2 gap-1">
                    <input name="dose" placeholder="الجرعة" class="px-2 py-1.5 border rounded text-xs">
                    <input name="frequency" placeholder="عدد المرات يوميًا" class="px-2 py-1.5 border rounded text-xs">
                </div>
                <input name="duration_days" type="number" placeholder="المدة بالأيام" class="w-full px-2 py-1.5 border rounded text-xs">
                <button type="submit" class="w-full bg-blue-600 text-white py-1.5 rounded text-xs hover:bg-blue-700">إضافة للوصفة</button>
            </form>`;
        slot.querySelector('.prescription-form').addEventListener('submit', (e) => this.addPrescriptionItem(e, visitId));
    }

    async addPrescriptionItem(event, visitId) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                visit_id: visitId,
                drug_name: form.get('drug_name'),
                dose: form.get('dose') || null,
                frequency: form.get('frequency') || null,
                duration_days: form.get('duration_days') ? parseInt(form.get('duration_days')) : null,
            };
            await pgFetch('prescriptions', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تمت إضافة الدواء للوصفة', 'success');
            this.loadPatientVisits(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- Pregnancy module ----------
    async loadPatientPregnancy(id, token) {
        const el = document.getElementById('pregnancy-section');
        if (!el) return;
        try {
            const pregnancies = await pgFetch(`pregnancies?patient_id=eq.${id}&status=eq.active&select=*&order=created_at.desc&limit=1`, { accessToken: token });
            const pregnancy = pregnancies && pregnancies[0];
            if (!pregnancy) {
                el.innerHTML = `
                    <p class="text-gray-400 text-sm mb-3">لا توجد متابعة حمل نشطة لهذه المريضة</p>
                    <button id="start-pregnancy-btn" class="w-full bg-pink-500 text-white py-2 rounded-lg text-sm hover:bg-pink-600">+ بدء متابعة حمل جديدة</button>
                    <div id="pregnancy-form-container"></div>`;
                document.getElementById('start-pregnancy-btn').addEventListener('click', () => this.showNewPregnancyForm());
                return;
            }
            this._currentPregnancy = pregnancy;
            const lmp = pregnancy.lmp_date ? new Date(pregnancy.lmp_date) : null;
            let gaWeeks = '-', gaDays = '-';
            if (lmp) {
                const days = Math.floor((new Date() - lmp) / 86400000);
                if (days >= 0) { gaWeeks = Math.floor(days / 7); gaDays = days % 7; }
            }
            const ancVisits = await pgFetch(`anc_visits?pregnancy_id=eq.${pregnancy.id}&select=*&order=visit_date.desc`, { accessToken: token });
            el.innerHTML = `
                <div class="bg-pink-50 rounded-lg p-4 mb-4">
                    <div class="flex justify-between items-center">
                        <span class="font-bold text-pink-800">أسبوع ${gaWeeks} + ${gaDays} يوم</span>
                        <span class="text-xs text-pink-600">EDD: ${fmtDate(pregnancy.edd_date)}</span>
                    </div>
                    <p class="text-xs text-gray-600 mt-1">G${pregnancy.gravida ?? '-'} P${pregnancy.para ?? '-'} A${pregnancy.abortions ?? '-'} ${pregnancy.is_multiple ? '· حمل متعدد' : ''}</p>
                    ${pregnancy.risk_factors ? `<p class="text-xs text-red-600 mt-1">⚠️ ${esc(pregnancy.risk_factors)}</p>` : ''}
                </div>
                <button id="add-anc-btn" class="w-full bg-pink-500 text-white py-2 rounded-lg text-sm hover:bg-pink-600 mb-3">+ تسجيل زيارة متابعة (ANC)</button>
                <div id="anc-form-container"></div>
                <h4 class="text-sm font-bold text-gray-700 mt-3 mb-2">سجل زيارات المتابعة</h4>
                <div>${(ancVisits && ancVisits.length) ? ancVisits.map(v => `
                    <div class="border-b border-gray-100 py-2 text-sm">
                        <div class="flex justify-between">
                            <span>أسبوع ${v.gestational_age_weeks ?? '-'}</span>
                            <span class="text-xs text-gray-400">${fmtDate(v.visit_date)}</span>
                        </div>
                        ${v.bp_systolic ? `<p class="text-xs text-gray-500">ضغط: ${v.bp_systolic}/${v.bp_diastolic}${v.fetal_heart_rate ? ' · نبض الجنين: ' + v.fetal_heart_rate : ''}</p>` : ''}
                    </div>`).join('') : '<p class="text-gray-400 text-sm text-center py-2">لا توجد زيارات متابعة بعد</p>'}
                </div>
                <button id="record-delivery-btn" class="w-full mt-3 text-sm text-gray-500 hover:text-gray-700 underline">تسجيل الولادة (إنهاء متابعة الحمل)</button>
                <div id="delivery-form-container"></div>
            `;
            document.getElementById('add-anc-btn').addEventListener('click', () => this.showAncVisitForm(pregnancy.id));
            document.getElementById('record-delivery-btn').addEventListener('click', () => this.showDeliveryForm(pregnancy.id));
        } catch (e) {
            el.innerHTML = `<p class="text-red-500 text-sm">تعذّر تحميل بيانات الحمل: ${esc(e.message)}</p>`;
        }
    }

    showNewPregnancyForm() {
        const container = document.getElementById('pregnancy-form-container');
        container.innerHTML = `
            <form id="new-pregnancy-form" class="space-y-2 mt-3 bg-gray-50 p-3 rounded-lg">
                <label class="text-xs text-gray-600">تاريخ آخر دورة شهرية (LMP)</label>
                <input name="lmp_date" type="date" required class="w-full px-3 py-2 border rounded-lg text-sm">
                <div class="grid grid-cols-3 gap-2">
                    <input name="gravida" type="number" placeholder="G (مرات الحمل)" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="para" type="number" placeholder="P (الولادات)" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="abortions" type="number" placeholder="A (الإجهاض)" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="is_multiple"> حمل متعدد (توأم)</label>
                <textarea name="risk_factors" placeholder="عوامل الخطورة (اختياري)" class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <button type="submit" class="w-full bg-pink-500 text-white py-2 rounded-lg text-sm hover:bg-pink-600">حفظ</button>
            </form>`;
        document.getElementById('new-pregnancy-form').addEventListener('submit', (e) => this.createPregnancy(e));
    }

    async createPregnancy(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                patient_id: this.selectedPatient.id,
                clinic_id: this.profile.clinic_id,
                lmp_date: form.get('lmp_date'),
                gravida: form.get('gravida') ? parseInt(form.get('gravida')) : null,
                para: form.get('para') ? parseInt(form.get('para')) : null,
                abortions: form.get('abortions') ? parseInt(form.get('abortions')) : null,
                is_multiple: form.get('is_multiple') === 'on',
                risk_factors: form.get('risk_factors') || null,
            };
            await pgFetch('pregnancies', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم بدء متابعة الحمل بنجاح', 'success');
            this.loadPatientPregnancy(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    showAncVisitForm(pregnancyId) {
        const container = document.getElementById('anc-form-container');
        container.innerHTML = `
            <form id="anc-visit-form" class="space-y-2 mb-4 bg-gray-50 p-3 rounded-lg">
                <div class="grid grid-cols-2 gap-2">
                    <input name="weight" type="number" step="0.1" placeholder="الوزن (كجم)" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="fetal_heart_rate" type="number" placeholder="نبض الجنين" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <input name="bp_systolic" type="number" placeholder="الضغط الانقباضي" class="px-3 py-2 border rounded-lg text-sm">
                    <input name="bp_diastolic" type="number" placeholder="الضغط الانبساطي" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <input name="fundal_height_cm" type="number" step="0.1" placeholder="ارتفاع قاع الرحم (سم)" class="w-full px-3 py-2 border rounded-lg text-sm">
                <textarea name="notes" placeholder="ملاحظات" class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <button type="submit" class="w-full bg-pink-500 text-white py-2 rounded-lg text-sm hover:bg-pink-600">حفظ الزيارة</button>
            </form>`;
        document.getElementById('anc-visit-form').addEventListener('submit', (e) => this.createAncVisit(e, pregnancyId));
    }

    async createAncVisit(event, pregnancyId) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                pregnancy_id: pregnancyId,
                doctor_id: this.profile.id,
                weight: form.get('weight') ? parseFloat(form.get('weight')) : null,
                bp_systolic: form.get('bp_systolic') ? parseFloat(form.get('bp_systolic')) : null,
                bp_diastolic: form.get('bp_diastolic') ? parseFloat(form.get('bp_diastolic')) : null,
                fetal_heart_rate: form.get('fetal_heart_rate') ? parseInt(form.get('fetal_heart_rate')) : null,
                fundal_height_cm: form.get('fundal_height_cm') ? parseFloat(form.get('fundal_height_cm')) : null,
                notes: form.get('notes') || null,
            };
            await pgFetch('anc_visits', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم تسجيل زيارة المتابعة', 'success');
            this.loadPatientPregnancy(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    showDeliveryForm(pregnancyId) {
        const container = document.getElementById('delivery-form-container');
        container.innerHTML = `
            <form id="delivery-form" class="space-y-2 mt-3 bg-gray-50 p-3 rounded-lg">
                <input name="delivery_date" type="date" required class="w-full px-3 py-2 border rounded-lg text-sm">
                <select name="delivery_type" class="w-full px-3 py-2 border rounded-lg text-sm">
                    <option value="vaginal">ولادة طبيعية</option>
                    <option value="c_section">قيصرية</option>
                    <option value="assisted">ولادة بمساعدة</option>
                </select>
                <input name="hospital" placeholder="المستشفى" class="w-full px-3 py-2 border rounded-lg text-sm">
                <div class="grid grid-cols-2 gap-2">
                    <select name="baby_gender" class="px-3 py-2 border rounded-lg text-sm">
                        <option value="male">ذكر</option>
                        <option value="female">أنثى</option>
                    </select>
                    <input name="baby_weight_grams" type="number" placeholder="وزن المولود (جم)" class="px-3 py-2 border rounded-lg text-sm">
                </div>
                <button type="submit" class="w-full bg-green-600 text-white py-2 rounded-lg text-sm hover:bg-green-700">تأكيد وإنهاء متابعة الحمل</button>
            </form>`;
        document.getElementById('delivery-form').addEventListener('submit', (e) => this.recordDelivery(e, pregnancyId));
    }

    async recordDelivery(event, pregnancyId) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                pregnancy_id: pregnancyId,
                delivery_date: form.get('delivery_date'),
                delivery_type: form.get('delivery_type'),
                hospital: form.get('hospital') || null,
                baby_gender: form.get('baby_gender'),
                baby_weight_grams: form.get('baby_weight_grams') ? parseFloat(form.get('baby_weight_grams')) : null,
            };
            await pgFetch('deliveries', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم تسجيل الولادة بنجاح', 'success');
            this.loadPatientPregnancy(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- Chronic conditions ----------
    async loadPatientChronic(id, token) {
        const el = document.getElementById('chronic-section');
        if (!el) return;
        try {
            const conditions = await pgFetch(`chronic_conditions?patient_id=eq.${id}&select=*&order=created_at.desc`, { accessToken: token });
            const optionsHtml = this.commonConditionsForSpecialty.map(c => `<option value="${esc(c)}">`).join('');
            el.innerHTML = `
                <button id="add-condition-btn" class="w-full bg-amber-500 text-white py-2 rounded-lg text-sm hover:bg-amber-600 mb-3">+ تسجيل مرض مزمن (سكري، ضغط، سرطان، ...)</button>
                <div id="condition-form-container"></div>
                <datalist id="condition-suggestions">${optionsHtml}</datalist>
                <div id="conditions-list">
                    ${(conditions && conditions.length) ? conditions.map(c => `
                        <div class="border border-gray-100 rounded-lg p-3 mb-2">
                            <div class="flex justify-between items-center">
                                <span class="font-semibold text-sm">${esc(c.condition_name)}</span>
                                <span class="text-xs px-2 py-1 rounded-full ${c.status === 'active' ? 'bg-red-50 text-red-600' : c.status === 'controlled' ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-500'}">${esc(c.status)}</span>
                            </div>
                            ${c.diagnosed_date ? `<p class="text-xs text-gray-400 mt-1">تاريخ التشخيص: ${fmtDate(c.diagnosed_date)}</p>` : ''}
                            <button data-cid="${c.id}" class="record-reading-btn text-xs text-blue-600 hover:underline mt-2">+ تسجيل قياسة مرتبطة</button>
                            <div class="reading-form-slot" data-slot="${c.id}"></div>
                        </div>`).join('') : '<p class="text-gray-400 text-sm text-center py-4">لا توجد حالات مزمنة مسجلة</p>'}
                </div>
                <h4 class="text-sm font-bold text-gray-700 mt-4 mb-2">سجل جميع القياسات (سكر / ضغط / أخرى)</h4>
                <div id="all-readings-list"></div>
            `;
            document.getElementById('add-condition-btn').addEventListener('click', () => this.showNewConditionForm());
            el.querySelectorAll('.record-reading-btn').forEach(btn => {
                btn.addEventListener('click', () => this.showReadingForm(btn.dataset.cid));
            });
            this.loadAllReadings(id, token);
        } catch (e) {
            el.innerHTML = `<p class="text-red-500 text-sm">تعذّر تحميل الأمراض المزمنة: ${esc(e.message)}</p>`;
        }
    }

    showNewConditionForm() {
        const container = document.getElementById('condition-form-container');
        container.innerHTML = `
            <form id="new-condition-form" class="space-y-2 mb-4 bg-gray-50 p-3 rounded-lg">
                <input name="condition_name" list="condition-suggestions" placeholder="اسم المرض (اختر من القائمة أو اكتب اسمًا آخر)" required class="w-full px-3 py-2 border rounded-lg text-sm">
                <input name="diagnosed_date" type="date" class="w-full px-3 py-2 border rounded-lg text-sm">
                <select name="status" class="w-full px-3 py-2 border rounded-lg text-sm">
                    <option value="active">نشط</option>
                    <option value="controlled">تحت السيطرة</option>
                    <option value="resolved">تم الشفاء</option>
                </select>
                <textarea name="notes" placeholder="ملاحظات (نوع العلاج، المرحلة، إلخ)" class="w-full px-3 py-2 border rounded-lg text-sm"></textarea>
                <button type="submit" class="w-full bg-amber-500 text-white py-2 rounded-lg text-sm hover:bg-amber-600">حفظ</button>
            </form>`;
        document.getElementById('new-condition-form').addEventListener('submit', (e) => this.createCondition(e));
    }

    async createCondition(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        try {
            const payload = {
                patient_id: this.selectedPatient.id,
                clinic_id: this.profile.clinic_id,
                condition_name: form.get('condition_name'),
                diagnosed_date: form.get('diagnosed_date') || null,
                status: form.get('status'),
                notes: form.get('notes') || null,
            };
            await pgFetch('chronic_conditions', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم تسجيل الحالة المزمنة', 'success');
            this.loadPatientChronic(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    showReadingForm(conditionId) {
        const slot = document.querySelector(`.reading-form-slot[data-slot="${conditionId}"]`);
        if (!slot) return;
        slot.innerHTML = `
            <form class="reading-form space-y-2 mt-2 bg-white border rounded-lg p-2">
                <select name="reading_type" class="w-full px-2 py-1.5 border rounded text-xs">
                    <option value="blood_pressure">ضغط الدم</option>
                    <option value="blood_glucose">سكر الدم</option>
                    <option value="weight">الوزن</option>
                    <option value="hba1c">HbA1c</option>
                    <option value="other">قيمة أخرى</option>
                </select>
                <div class="grid grid-cols-2 gap-1">
                    <input name="systolic" type="number" placeholder="الانقباضي" class="px-2 py-1.5 border rounded text-xs">
                    <input name="diastolic" type="number" placeholder="الانبساطي" class="px-2 py-1.5 border rounded text-xs">
                </div>
                <input name="glucose_value" type="number" placeholder="قيمة السكر" class="w-full px-2 py-1.5 border rounded text-xs">
                <select name="glucose_context" class="w-full px-2 py-1.5 border rounded text-xs">
                    <option value="fasting">صائم</option>
                    <option value="postprandial">بعد الأكل</option>
                    <option value="random">عشوائي</option>
                </select>
                <input name="value" type="number" placeholder="القيمة (عام)" class="w-full px-2 py-1.5 border rounded text-xs">
                <input name="unit" placeholder="الوحدة" class="w-full px-2 py-1.5 border rounded text-xs">
                <button type="submit" class="w-full bg-blue-600 text-white py-1.5 rounded text-xs hover:bg-blue-700">حفظ القياسة</button>
            </form>`;
        slot.querySelector('.reading-form').addEventListener('submit', (e) => this.createReading(e, conditionId));
    }

    async createReading(event, conditionId) {
        event.preventDefault();
        const form = new FormData(event.target);
        const type = form.get('reading_type');
        const payload = {
            clinic_id: this.profile.clinic_id,
            patient_id: this.selectedPatient.id,
            chronic_condition_id: conditionId || null,
            reading_type: type,
            recorded_by: this.profile.id,
        };
        if (type === 'blood_pressure') {
            payload.systolic = parseFloat(form.get('systolic'));
            payload.diastolic = parseFloat(form.get('diastolic'));
        } else if (type === 'blood_glucose') {
            payload.glucose_value = parseFloat(form.get('glucose_value'));
            payload.glucose_context = form.get('glucose_context');
        } else {
            payload.value = form.get('value') ? parseFloat(form.get('value')) : null;
            payload.unit = form.get('unit') || null;
        }
        try {
            await pgFetch('vital_readings', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم تسجيل القياسة', 'success');
            this.loadPatientChronic(this.selectedPatient.id, this.token);
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    async loadAllReadings(id, token) {
        try {
            const readings = await pgFetch(`vital_readings?patient_id=eq.${id}&select=*&order=reading_date.desc&limit=30`, { accessToken: token });
            const target = document.getElementById('all-readings-list');
            if (!target) return;
            target.innerHTML = (readings && readings.length)
                ? readings.map(r => `
                    <div class="border-b border-gray-100 py-2 flex justify-between text-sm">
                        <span>
                            ${r.reading_type === 'blood_pressure' ? `ضغط: ${r.systolic}/${r.diastolic}` : ''}
                            ${r.reading_type === 'blood_glucose' ? `سكر: ${r.glucose_value} (${r.glucose_context || ''})` : ''}
                            ${!['blood_pressure', 'blood_glucose'].includes(r.reading_type) ? `${r.reading_type}: ${r.value ?? ''} ${r.unit ?? ''}` : ''}
                        </span>
                        <span class="text-xs ${r.is_abnormal === 'high' || r.is_abnormal === 'critical' ? 'text-red-600 font-semibold' : 'text-gray-400'}">
                            ${fmtDate(r.reading_date)} ${r.is_abnormal ? '· ' + r.is_abnormal : ''}
                        </span>
                    </div>`).join('')
                : '<p class="text-gray-400 text-sm text-center py-4">لا توجد قياسات مسجلة</p>';
        } catch (e) { console.error(e); }
    }

    // ---------- Appointments ----------
    async loadAppointments() {
        try {
            this._appointments = (await pgFetch('appointments?select=*,patients(name)&order=start_time.asc', { accessToken: this.token })) || [];
            this.renderAppointments();
        } catch (e) { showMessage('تعذّر تحميل المواعيد: ' + e.message, 'error'); }

        try {
            const patients = await pgFetch('patients?select=id,name,patient_number', { accessToken: this.token });
            this._patientsCache = patients || [];
            const list = document.getElementById('appointment-patient-list');
            if (list) list.innerHTML = this._patientsCache.map(p => `<option value="${esc(p.name)} (${esc(p.patient_number)})" data-id="${p.id}">`).join('');
        } catch (e) { console.error(e); }
    }

    renderAppointments() {
        const container = document.getElementById('appointments-list');
        const tabs = document.getElementById('appt-tabs');
        if (!container) return;
        const filter = this._apptFilter || 'upcoming';
        const all = this._appointments || [];
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
        const tests = {
            today: a => { const d = new Date(a.start_time); return d >= today && d < tomorrow; },
            upcoming: a => new Date(a.start_time) >= today,
            past: a => new Date(a.start_time) < today,
            all: () => true,
        };
        let list = all.filter(tests[filter] || tests.all);
        if (filter === 'past') list = list.slice().reverse();
        const typeLabels = { new: 'كشف جديد', followup: 'متابعة', anc: 'متابعة حمل', chronic_followup: 'متابعة مرض مزمن' };
        if (tabs) {
            tabs.innerHTML = [['today', 'اليوم'], ['upcoming', 'القادمة'], ['past', 'السابقة'], ['all', 'الكل']].map(([k, l]) =>
                `<button data-filter="${k}" class="appt-tab px-3 py-1.5 rounded-full text-xs ${k === filter ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border border-gray-200'}">${l} (${all.filter(tests[k]).length})</button>`).join('');
            tabs.querySelectorAll('.appt-tab').forEach(b => b.addEventListener('click', () => { this._apptFilter = b.dataset.filter; this.renderAppointments(); }));
        }
        container.innerHTML = list.length ? list.map(a => `
            <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3">
                <div class="flex justify-between items-center">
                    <div>
                        <h3 class="font-bold text-gray-800">${esc(a.patients?.name || 'مريض')}</h3>
                        <p class="text-sm text-gray-500">${new Date(a.start_time).toLocaleString('ar-EG')}</p>
                        ${a.type ? `<p class="text-xs text-gray-400 mt-0.5">${esc(typeLabels[a.type] || a.type)}</p>` : ''}
                    </div>
                    <span class="bg-green-50 text-green-700 px-3 py-1 rounded-full text-xs">${esc(a.status)}</span>
                </div>
            </div>`).join('') : '<p class="text-gray-400 text-center py-10">لا توجد مواعيد في هذا القسم</p>';
    }

    async createAppointment(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        const patientLabel = form.get('patient_search');
        const match = this._patientsCache.find(p => `${p.name} (${p.patient_number})` === patientLabel);
        if (!match) { showMessage('اختر مريضًا من القائمة المقترحة', 'error'); return; }
        try {
            const branches = await pgFetch(`branches?clinic_id=eq.${this.profile.clinic_id}&select=id&limit=1`, { accessToken: this.token });
            const branchId = branches && branches[0] ? branches[0].id : null;
            const payload = {
                clinic_id: this.profile.clinic_id,
                branch_id: branchId,
                patient_id: match.id,
                doctor_id: this.profile.id,
                start_time: form.get('start_time'),
                type: form.get('type') || 'followup',
                notes: form.get('notes') || null,
            };
            await pgFetch('appointments', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم حجز الموعد بنجاح', 'success');
            event.target.reset();
            this.loadAppointments();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- Invoices ----------
    async loadInvoices() {
        try {
            const data = await pgFetch('invoices?select=*,patients(name,patient_number)&order=created_at.desc', { accessToken: this.token });
            this._invoices = data || [];
            const container = document.getElementById('invoices-list');
            if (!container) return;
            const statusLabels = { draft: 'مسودة', issued: 'صادرة', paid: 'مدفوعة', partially_paid: 'مدفوعة جزئيًا', cancelled: 'ملغاة' };
            const statusColors = { draft: 'gray', issued: 'blue', paid: 'green', partially_paid: 'amber', cancelled: 'red' };
            container.innerHTML = (data && data.length)
                ? data.map(inv => `
                    <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3">
                        <div class="flex justify-between items-center">
                            <div>
                                <h3 class="font-bold text-gray-800">${esc(inv.patients?.name || 'مريض')}</h3>
                                <p class="text-xs text-gray-500">رقم الملف: ${esc(inv.patients?.patient_number || '-')} · ${fmtDate(inv.created_at)}</p>
                            </div>
                            <div class="text-left">
                                <p class="font-bold text-gray-800">${inv.grand_total} ج.م</p>
                                <span class="text-xs bg-${statusColors[inv.status] || 'gray'}-50 text-${statusColors[inv.status] || 'gray'}-700 px-2 py-1 rounded-full">${statusLabels[inv.status] || inv.status}</span>
                            </div>
                        </div>
                        <div class="flex flex-wrap gap-4 mt-2">
                            ${inv.status !== 'paid' && inv.status !== 'cancelled' ? `<button data-iid="${inv.id}" class="mark-paid-btn text-xs text-green-600 hover:underline">✓ تحديد كمدفوعة</button>` : ''}
                            <button data-iid="${inv.id}" class="print-inv-btn text-xs text-blue-600 hover:underline">🖨️ طباعة</button>
                            ${inv.status !== 'paid' && inv.status !== 'cancelled' ? `<button data-iid="${inv.id}" class="cancel-inv-btn text-xs text-red-600 hover:underline">✕ إلغاء الفاتورة</button>` : ''}
                        </div>
                    </div>`).join('')
                : '<p class="text-gray-400 text-center py-10">لا توجد فواتير بعد</p>';
            container.querySelectorAll('.mark-paid-btn').forEach(btn => {
                btn.addEventListener('click', () => this.markInvoicePaid(btn.dataset.iid));
            });
            container.querySelectorAll('.print-inv-btn').forEach(btn => {
                btn.addEventListener('click', () => this.printInvoice(btn.dataset.iid));
            });
            container.querySelectorAll('.cancel-inv-btn').forEach(btn => {
                btn.addEventListener('click', () => this.cancelInvoice(btn.dataset.iid));
            });
        } catch (e) { showMessage('تعذّر تحميل الفواتير: ' + e.message, 'error'); }

        try {
            const patients = await pgFetch('patients?select=id,name,patient_number', { accessToken: this.token });
            this._patientsCache = patients || [];
            const list = document.getElementById('invoice-patient-list');
            if (list) list.innerHTML = this._patientsCache.map(p => `<option value="${esc(p.name)} (${esc(p.patient_number)})">`).join('');
        } catch (e) { console.error(e); }
    }

    async createInvoice(event) {
        event.preventDefault();
        const form = new FormData(event.target);
        const patientLabel = form.get('patient_search');
        const match = this._patientsCache.find(p => `${p.name} (${p.patient_number})` === patientLabel);
        if (!match) { showMessage('اختر مريضًا من القائمة المقترحة', 'error'); return; }
        const total = parseFloat(form.get('total_amount')) || 0;
        const discount = parseFloat(form.get('discount')) || 0;
        const tax = parseFloat(form.get('tax')) || 0;
        const grandTotal = total - discount + tax;
        try {
            const payload = {
                clinic_id: this.profile.clinic_id,
                patient_id: match.id,
                total_amount: total,
                discount,
                tax,
                grand_total: grandTotal,
                status: 'issued',
            };
            await pgFetch('invoices', { method: 'POST', body: payload, accessToken: this.token });
            showMessage('تم إنشاء الفاتورة بنجاح', 'success');
            event.target.reset();
            this.loadInvoices();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    async cancelInvoice(invoiceId) {
        if (!confirm('إلغاء هذه الفاتورة؟')) return;
        try {
            await pgFetch(`invoices?id=eq.${invoiceId}`, { method: 'PATCH', body: { status: 'cancelled' }, accessToken: this.token });
            showMessage('تم إلغاء الفاتورة', 'success');
            this.loadInvoices();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    printInvoice(invoiceId) {
        const inv = (this._invoices || []).find(x => String(x.id) === String(invoiceId));
        if (!inv) return;
        const c = this.clinic || {};
        const statusLabels = { draft: 'مسودة', issued: 'صادرة', paid: 'مدفوعة', partially_paid: 'مدفوعة جزئيًا', cancelled: 'ملغاة' };
        const money = (v) => Number(v || 0).toFixed(2) + ' ج.م';
        const number = inv.invoice_number || String(inv.id).slice(0, 8);
        const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>فاتورة ${esc(number)}</title>
            <style>
                body{font-family:Tahoma,Arial,sans-serif;margin:0;padding:24px;color:#111}
                .box{max-width:600px;margin:0 auto;border:1px solid #ddd;border-radius:8px;padding:24px}
                h1{margin:0 0 4px;font-size:22px} .muted{color:#666;font-size:13px;margin:2px 0}
                hr{border:none;border-top:1px solid #ddd;margin:16px 0}
                table{width:100%;border-collapse:collapse;font-size:15px} td{padding:8px 0}
                td:last-child{text-align:left} .total td{border-top:2px solid #111;font-weight:bold;font-size:17px}
                .badge{display:inline-block;border:1px solid #999;border-radius:12px;padding:2px 10px;font-size:12px}
                @media print{body{padding:0}.box{border:none}}
            </style></head><body><div class="box">
            <h1>${esc(c.name || 'العيادة')}</h1>
            ${c.phone ? `<p class="muted">هاتف: ${esc(c.phone)}</p>` : ''}
            ${c.address ? `<p class="muted">${esc(c.address)}</p>` : ''}
            <hr>
            <p class="muted">فاتورة رقم: <b>${esc(number)}</b> &nbsp; <span class="badge">${esc(statusLabels[inv.status] || inv.status)}</span></p>
            <p class="muted">التاريخ: ${fmtDate(inv.created_at)}</p>
            <p>المريض: <b>${esc(inv.patients?.name || '-')}</b> &nbsp; <span class="muted">رقم الملف: ${esc(inv.patients?.patient_number || '-')}</span></p>
            <hr>
            <table>
                <tr><td>قيمة الخدمة</td><td>${money(inv.total_amount)}</td></tr>
                <tr><td>الخصم</td><td>${money(inv.discount)}</td></tr>
                <tr><td>الضريبة</td><td>${money(inv.tax)}</td></tr>
                <tr class="total"><td>الإجمالي</td><td>${money(inv.grand_total)}</td></tr>
            </table>
            <hr><p class="muted" style="text-align:center">شكرًا لزيارتكم</p>
            </div></body></html>`;
        const w = window.open('', '_blank');
        if (!w) { showMessage('المتصفح منع نافذة الطباعة، اسمح بالنوافذ المنبثقة لهذا الموقع', 'error'); return; }
        w.document.open();
        w.document.write(html);
        w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch (e) { console.error(e); } }, 400);
    }

    async markInvoicePaid(invoiceId) {
        try {
            await pgFetch(`invoices?id=eq.${invoiceId}`, { method: 'PATCH', body: { status: 'paid' }, accessToken: this.token });
            showMessage('تم تحديد الفاتورة كمدفوعة', 'success');
            this.loadInvoices();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- التقارير ----------
    renderReportsPage() {
        return `
            <div id="reports-content"><p class="text-gray-400 text-center py-10">جاري تحميل التقارير...</p></div>
        `;
    }

    async loadReports() {
        const el = document.getElementById('reports-content');
        if (!el) return;
        const token = this.token;
        const theme = this.specialtyTheme;
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const sixAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1).toISOString();
        try {
            const [invoices, patients, visits, appts] = await Promise.all([
                pgFetch(`invoices?select=grand_total,status,created_at&created_at=gte.${sixAgo}`, { accessToken: token }),
                pgFetch(`patients?select=id&created_at=gte.${monthStart}`, { accessToken: token }),
                pgFetch(`visits?select=id&created_at=gte.${monthStart}`, { accessToken: token }),
                pgFetch(`appointments?select=id&start_time=gte.${monthStart}`, { accessToken: token }),
            ]);
            const months = [];
            for (let i = 5; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('ar-EG', { month: 'long' }), total: 0 });
            }
            let outstanding = 0, outstandingCount = 0;
            (invoices || []).forEach(inv => {
                const d = new Date(inv.created_at);
                const amount = Number(inv.grand_total) || 0;
                if (inv.status === 'paid') {
                    const m = months.find(x => x.key === `${d.getFullYear()}-${d.getMonth()}`);
                    if (m) m.total += amount;
                } else if (inv.status === 'issued' || inv.status === 'partially_paid') {
                    outstanding += amount; outstandingCount++;
                }
            });
            const current = months[months.length - 1].total;
            const max = Math.max(...months.map(m => m.total), 1);
            const fmt = (n) => Math.round(n).toLocaleString('ar-EG');
            const card = (title, value, color) => `
                <div class="bg-white p-4 rounded-xl shadow-md border-t-4 border-${color}-400">
                    <h3 class="text-gray-400 text-xs mb-1">${title}</h3>
                    <p class="text-xl md:text-2xl font-bold text-${color}-600">${value}</p>
                </div>`;
            el.innerHTML = `
                <div class="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4 mb-6">
                    ${card('إيرادات الشهر (مدفوعة)', fmt(current) + ' ج.م', 'green')}
                    ${card('فواتير غير مسددة (آخر 6 شهور)', fmt(outstanding) + ' ج.م · ' + outstandingCount, 'amber')}
                    ${card('مرضى جدد هذا الشهر', (patients || []).length, 'blue')}
                    ${card('زيارات هذا الشهر', (visits || []).length, 'violet')}
                    ${card('مواعيد هذا الشهر', (appts || []).length, theme.color)}
                </div>
                <div class="bg-white p-4 md:p-5 rounded-xl shadow-md">
                    <h2 class="font-bold text-gray-800 mb-4">الإيرادات المدفوعة - آخر 6 شهور</h2>
                    <div class="flex items-end gap-2" style="height:170px">
                        ${months.map(m => `
                            <div class="flex-1 flex flex-col items-center justify-end" style="height:100%">
                                <span class="text-[10px] text-gray-500 mb-1">${m.total ? fmt(m.total) : ''}</span>
                                <div class="w-full rounded-t bg-${theme.color}-400" style="height:${Math.max(3, Math.round(m.total / max * 120))}px"></div>
                                <span class="text-[10px] text-gray-500 mt-1">${m.label}</span>
                            </div>`).join('')}
                    </div>
                    <p class="text-xs text-gray-400 mt-3">ملاحظة: الفواتير المدفوعة جزئيًا تُحسب ضمن غير المسددة بقيمتها الكاملة.</p>
                </div>`;
        } catch (e) {
            el.innerHTML = `<p class="text-red-500 text-sm">تعذّر تحميل التقارير: ${esc(e.message)}</p>`;
        }
    }

    // ---------- الفريق ----------
    renderTeamPage() {
        return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-1">
                    <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                        <h2 class="font-bold text-gray-800 mb-1">إضافة موظف</h2>
                        <p class="text-xs text-gray-500 mb-4">يدخل بالإيميل والباسورد اللي تحددهم هنا.</p>
                        <form id="staff-form" class="space-y-3">
                            <input name="full_name" placeholder="اسم الموظف" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <select name="role" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                                <option value="receptionist">استقبال / سكرتارية</option>
                                <option value="nurse">ممرض / ممرضة</option>
                                <option value="doctor">طبيب</option>
                            </select>
                            <input name="email" type="email" placeholder="الإيميل" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input name="password" type="text" placeholder="الباسورد (8 أحرف على الأقل)" required minlength="8" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <button type="submit" class="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700">إضافة</button>
                        </form>
                    </div>
                </div>
                <div class="lg:col-span-2">
                    <h2 class="font-bold text-gray-800 mb-4">أعضاء الفريق</h2>
                    <div id="team-list"><p class="text-gray-400 text-center py-8">جاري التحميل...</p></div>
                </div>
            </div>
        `;
    }

    async loadTeam() {
        const box = document.getElementById('team-list');
        if (!box) return;
        const roleLabels = { admin: 'مدير العيادة', doctor: 'طبيب', nurse: 'ممرض/ة', receptionist: 'استقبال' };
        try {
            const res = await callManageUsers('list_staff');
            const staff = res.staff || [];
            box.innerHTML = staff.length ? staff.map(m => `
                <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3">
                    <div class="flex justify-between items-start gap-2">
                        <div class="min-w-0">
                            <h3 class="font-bold text-gray-800 truncate">${esc(m.full_name || '-')}</h3>
                            <p class="text-xs text-gray-500 truncate">${esc(m.email)}</p>
                        </div>
                        <div class="flex flex-col items-end gap-1">
                            <span class="text-xs px-2 py-1 rounded-full bg-blue-50 text-blue-700 whitespace-nowrap">${esc(roleLabels[m.role] || m.role)}</span>
                            ${m.banned ? '<span class="text-xs px-2 py-1 rounded-full bg-red-50 text-red-600">موقوف</span>' : ''}
                        </div>
                    </div>
                    ${m.role === 'admin' ? '' : `
                    <div class="flex flex-wrap gap-2 mt-3">
                        <button data-act="pwd" data-id="${m.id}" data-name="${esc(m.full_name || '')}" class="staff-act text-xs bg-amber-500 text-white px-3 py-1.5 rounded-lg">🔑 تغيير الباسورد</button>
                        <button data-act="ban" data-id="${m.id}" data-banned="${m.banned ? '1' : '0'}" class="staff-act text-xs ${m.banned ? 'bg-green-600' : 'bg-gray-500'} text-white px-3 py-1.5 rounded-lg">${m.banned ? '▶️ تفعيل' : '⏸️ إيقاف'}</button>
                    </div>`}
                </div>`).join('') : '<p class="text-gray-400 text-center py-8">لا يوجد أعضاء</p>';
            box.querySelectorAll('.staff-act').forEach(btn => btn.addEventListener('click', () => this.staffAction(btn)));
        } catch (e) {
            box.innerHTML = `<p class="text-red-500 text-sm">${esc(e.message)}</p>`;
        }
    }

    async createStaff(event) {
        event.preventDefault();
        const f = new FormData(event.target);
        try {
            await callManageUsers('create_staff', {
                full_name: f.get('full_name'),
                role: f.get('role'),
                email: (f.get('email') || '').trim(),
                password: f.get('password'),
            });
            showMessage('تمت إضافة الموظف', 'success');
            event.target.reset();
            this.loadTeam();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    async staffAction(btn) {
        try {
            if (btn.dataset.act === 'pwd') {
                const pw = prompt('اكتب الباسورد الجديد لـ ' + (btn.dataset.name || 'الموظف') + ' (8 أحرف على الأقل):');
                if (!pw) return;
                await callManageUsers('reset_password', { user_id: btn.dataset.id, password: pw.trim() });
                showMessage('تم تغيير الباسورد', 'success');
            } else {
                const willBan = btn.dataset.banned !== '1';
                if (willBan && !confirm('إيقاف هذا الموظف؟ مش هيقدر يدخل لحد ما تفعّله.')) return;
                await callManageUsers('set_staff_banned', { user_id: btn.dataset.id, banned: willBan });
                showMessage(willBan ? 'تم إيقاف الموظف' : 'تم تفعيل الموظف', 'success');
                this.loadTeam();
            }
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- إعدادات العيادة ----------
    renderSettingsPage() {
        const c = this.clinic || {};
        const theme = this.specialtyTheme;
        let sub = 'فعّال', subColor = 'green';
        const locked = this.subscriptionLocked;
        if (locked) { sub = locked === 'expired' ? 'منتهي' : 'موقوف'; subColor = 'red'; }
        let remaining = '';
        if (c.subscription_end) {
            const end = new Date(c.subscription_end + 'T00:00:00');
            const today = new Date(); today.setHours(0, 0, 0, 0);
            const days = Math.round((end - today) / 86400000);
            remaining = days >= 0 ? ` (متبقي ${days} يوم)` : '';
            if (days >= 0 && days <= 7) subColor = 'amber';
        }
        return `
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-4xl">
                <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                    <h2 class="font-bold text-gray-800 mb-4">بيانات العيادة</h2>
                    <form id="settings-form" class="space-y-3">
                        <label class="text-xs text-gray-500">اسم العيادة</label>
                        <input name="name" value="${esc(c.name || '')}" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                        <label class="text-xs text-gray-500">رقم الهاتف</label>
                        <input name="phone" value="${esc(c.phone || '')}" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                        <label class="text-xs text-gray-500">البريد الإلكتروني</label>
                        <input name="email" type="email" value="${esc(c.email || '')}" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                        <label class="text-xs text-gray-500">العنوان</label>
                        <input name="address" value="${esc(c.address || '')}" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                        <button type="submit" class="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700">حفظ</button>
                        <p class="text-xs text-gray-400">هذه البيانات تظهر في أعلى الفاتورة المطبوعة.</p>
                    </form>
                </div>
                <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100 h-fit">
                    <h2 class="font-bold text-gray-800 mb-4">الاشتراك</h2>
                    <p class="text-sm text-gray-600 mb-2">التخصص: ${theme.icon} ${theme.label}</p>
                    <p class="text-sm text-gray-600 mb-2">الحالة: <span class="text-xs px-2 py-1 rounded-full bg-${subColor}-50 text-${subColor}-700">${sub}</span></p>
                    <p class="text-sm text-gray-600 mb-4">ينتهي في: ${c.subscription_end ? fmtDate(c.subscription_end) : 'مفتوح'}${remaining}</p>
                    <p class="text-xs text-gray-400">لتجديد الاشتراك أو تغيير التخصص تواصل مع إدارة البرنامج.</p>
                </div>
            </div>
        `;
    }

    async saveClinicSettings(event) {
        event.preventDefault();
        const f = new FormData(event.target);
        try {
            const rows = await pgFetch(`clinics?id=eq.${this.profile.clinic_id}`, {
                method: 'PATCH',
                body: { name: f.get('name'), phone: f.get('phone') || null, email: f.get('email') || null, address: f.get('address') || null },
                accessToken: this.token,
                extraHeaders: { 'Prefer': 'return=representation' },
            });
            if (!rows || !rows.length) throw new Error('لا توجد صلاحية لتعديل بيانات العيادة. شغّل ملف update_01.sql في Supabase.');
            this.clinic = { ...this.clinic, ...rows[0] };
            showMessage('تم حفظ بيانات العيادة', 'success');
            this.render();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    // ---------- لوحة مدير المنصة ----------
    async loadAdmin() {
        const box = document.getElementById('admin-clinics');
        if (!box) return;
        try {
            this._adminClinics = (await pgRpc('admin_list_clinics', {}, this.token)) || [];
            this.renderAdminClinics();
        } catch (e) { box.innerHTML = `<p class="text-red-500 text-sm">${esc(e.message)}</p>`; }
    }

    _clinicInfo(c) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        if (c.is_active === false) return { label: 'موقوفة', color: 'red' };
        if (c.subscription_end) {
            const end = new Date(c.subscription_end + 'T00:00:00');
            const days = Math.round((end - today) / 86400000);
            if (days < 0) return { label: 'منتهي', color: 'red' };
            if (days <= 7) return { label: `ينتهي بعد ${days} يوم`, color: 'amber' };
        }
        return { label: 'نشطة', color: 'green' };
    }

    renderAdminClinics() {
        const box = document.getElementById('admin-clinics');
        const stats = document.getElementById('admin-stats');
        if (!box) return;
        const list = this._adminClinics || [];
        const infos = list.map(c => this._clinicInfo(c));
        const active = infos.filter(i => i.color === 'green' || i.color === 'amber').length;
        if (stats) {
            stats.innerHTML = `
                <div class="bg-white p-3 rounded-xl shadow-sm border-t-4 border-blue-400 text-center"><p class="text-xs text-gray-400">العيادات</p><p class="text-2xl font-bold text-blue-600">${list.length}</p></div>
                <div class="bg-white p-3 rounded-xl shadow-sm border-t-4 border-green-400 text-center"><p class="text-xs text-gray-400">نشطة</p><p class="text-2xl font-bold text-green-600">${active}</p></div>
                <div class="bg-white p-3 rounded-xl shadow-sm border-t-4 border-red-400 text-center"><p class="text-xs text-gray-400">منتهية/موقوفة</p><p class="text-2xl font-bold text-red-600">${list.length - active}</p></div>`;
        }
        box.innerHTML = list.length ? list.map((c, i) => {
            const s = infos[i];
            return `
            <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                <div class="flex justify-between items-start gap-2">
                    <div class="min-w-0">
                        <h3 class="font-bold text-gray-800 truncate">${esc(c.name)}</h3>
                        <p class="text-xs text-gray-500 mt-1">${SPECIALTY_LABELS[c.specialty] || esc(c.specialty || '-')}</p>
                        <p class="text-xs text-gray-500 truncate">👨‍⚕️ ${esc(c.doctor_name || '-')} · ${esc(c.doctor_email || '-')}</p>
                        <p class="text-xs text-gray-500">المرضى: ${c.patients_count} · الاشتراك حتى: ${c.subscription_end ? fmtDate(c.subscription_end) : 'مفتوح'}</p>
                    </div>
                    <span class="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-${s.color}-50 text-${s.color}-700">${s.label}</span>
                </div>
                <div class="flex flex-wrap gap-2 mt-3">
                    <button data-act="extend" data-months="1" data-id="${c.id}" class="admin-act text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg">+ شهر</button>
                    <button data-act="extend" data-months="3" data-id="${c.id}" class="admin-act text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg">+ 3 شهور</button>
                    <button data-act="extend" data-months="12" data-id="${c.id}" class="admin-act text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg">+ سنة</button>
                    <button data-act="edit" data-id="${c.id}" class="admin-act text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg">✏️ تعديل</button>
                    <button data-act="toggle" data-id="${c.id}" class="admin-act text-xs ${c.is_active === false ? 'bg-blue-600' : 'bg-gray-500'} text-white px-3 py-1.5 rounded-lg">${c.is_active === false ? '▶️ تفعيل' : '⏸️ إيقاف'}</button>
                    <button data-act="pwd" data-id="${c.id}" class="admin-act text-xs bg-amber-500 text-white px-3 py-1.5 rounded-lg">🔑 باسورد الدكتور</button>
                    <button data-act="cancel" data-id="${c.id}" class="admin-act text-xs bg-red-600 text-white px-3 py-1.5 rounded-lg">⛔ إلغاء الاشتراك</button>
                </div>
                <div class="admin-edit-slot" data-slot="${c.id}"></div>
            </div>`;
        }).join('') : '<p class="text-gray-400 text-center py-8">لا توجد عيادات بعد</p>';
        box.querySelectorAll('.admin-act').forEach(btn => btn.addEventListener('click', () => this.adminAction(btn)));
    }

    async adminAction(btn) {
        const c = (this._adminClinics || []).find(x => String(x.id) === btn.dataset.id);
        if (!c) return;
        let end = c.subscription_end || null;
        let active = c.is_active !== false;
        if (btn.dataset.act === 'extend') {
            const today = new Date(); today.setHours(0, 0, 0, 0);
            let base = today;
            if (c.subscription_end) {
                const e = new Date(c.subscription_end + 'T00:00:00');
                if (e > today) base = e;
            }
            end = addMonthsYMD(base, parseInt(btn.dataset.months, 10));
            active = true;
        } else if (btn.dataset.act === 'pwd') {
            if (!c.doctor_id) { showMessage('لا يوجد دكتور مرتبط بهذه العيادة (شغّل update_02.sql)', 'error'); return; }
            const pw = prompt('الباسورد الجديد للدكتور ' + (c.doctor_name || '') + ' (8 أحرف على الأقل):');
            if (!pw) return;
            try {
                await callManageUsers('reset_password', { user_id: c.doctor_id, password: pw.trim() });
                showMessage('تم تغيير باسورد الدكتور', 'success');
            } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
            return;
        } else if (btn.dataset.act === 'edit') {
            this.showAdminEditForm(c);
            return;
        } else if (btn.dataset.act === 'cancel') {
            if (!confirm('إلغاء اشتراك "' + c.name + '"؟ العيادة هتتقفل فورًا ومش هتقدر تدخل.')) return;
            const y = new Date(); y.setHours(0, 0, 0, 0); y.setDate(y.getDate() - 1);
            end = toYMD(y);
            active = false;
        } else {
            active = !active;
        }
        try {
            await pgRpc('admin_set_subscription', { p_clinic_id: c.id, p_end: end, p_active: active }, this.token);
            showMessage('تم التحديث', 'success');
            this.loadAdmin();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    showAdminEditForm(c) {
        const slot = document.querySelector(`.admin-edit-slot[data-slot="${c.id}"]`);
        if (!slot) return;
        const opts = [['obgyn', '🤰 نساء وتوليد'], ['cardiology', '❤️ أمراض القلب'], ['oncology', '🎗️ الأورام'], ['diabetes_hypertension', '💊 السكر والضغط'], ['general', '🏥 عيادة عامة']];
        const cur = c.specialty === 'chronic' ? 'diabetes_hypertension' : c.specialty;
        slot.innerHTML = `
            <form class="admin-edit-form space-y-2 mt-3 bg-gray-50 p-3 rounded-lg">
                <input name="name" value="${esc(c.name)}" required placeholder="اسم العيادة" class="w-full px-3 py-2 border rounded-lg text-sm">
                <select name="specialty" class="w-full px-3 py-2 border rounded-lg text-sm">
                    ${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
                <label class="text-xs text-gray-500">نهاية الاشتراك (اتركه فاضي = بدون تاريخ انتهاء)</label>
                <input name="end" type="date" value="${esc(c.subscription_end || '')}" class="w-full px-3 py-2 border rounded-lg text-sm">
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="active" ${c.is_active === false ? '' : 'checked'}> العيادة مفعّلة</label>
                <div class="flex gap-2">
                    <button type="submit" class="flex-1 bg-blue-600 text-white py-2 rounded-lg text-sm">حفظ</button>
                    <button type="button" class="admin-edit-cancel flex-1 bg-gray-200 text-gray-700 py-2 rounded-lg text-sm">إغلاق</button>
                </div>
            </form>`;
        slot.querySelector('.admin-edit-cancel').addEventListener('click', () => { slot.innerHTML = ''; });
        slot.querySelector('.admin-edit-form').addEventListener('submit', (e) => this.adminSaveEdit(e, c));
    }

    async adminSaveEdit(event, c) {
        event.preventDefault();
        const f = new FormData(event.target);
        try {
            await pgRpc('admin_update_clinic', { p_clinic_id: c.id, p_name: f.get('name'), p_specialty: f.get('specialty') }, this.token);
            await pgRpc('admin_set_subscription', { p_clinic_id: c.id, p_end: f.get('end') || null, p_active: f.get('active') === 'on' }, this.token);
            showMessage('تم حفظ التعديلات', 'success');
            this.loadAdmin();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    async adminCreateClinic(event) {
        event.preventDefault();
        const f = new FormData(event.target);
        try {
            const pw = (f.get('doctor_password') || '').trim();
            if (pw) {
                try {
                    await callManageUsers('create_user', { email: (f.get('doctor_email') || '').trim(), password: pw });
                } catch (err) {
                    if (!/already|registered|exists|مسجل/i.test(err.message)) throw err;
                }
            }
            await pgRpc('admin_create_clinic', {
                p_clinic_name: f.get('clinic_name'),
                p_specialty: f.get('specialty'),
                p_doctor_email: (f.get('doctor_email') || '').trim(),
                p_doctor_name: f.get('doctor_name'),
                p_end: f.get('end') || null,
            }, this.token);
            showMessage('تم فتح العيادة وربطها بالدكتور', 'success');
            event.target.reset();
            this.loadAdmin();
        } catch (e) { showMessage('خطأ: ' + e.message, 'error'); }
    }

    renderAdminShell() {
        const defEnd = addMonthsYMD(new Date(), 1);
        return `
        <div class="flex flex-col h-[100dvh] overflow-hidden">
            <header class="bg-gradient-to-l from-slate-800 to-slate-600 text-white shadow-md px-3 md:px-6 py-3 flex items-center justify-between">
                <div class="min-w-0">
                    <h1 class="font-bold text-base md:text-lg">🛡️ لوحة إدارة ClinicFlow</h1>
                    <p class="text-xs text-white/70">إدارة العيادات والاشتراكات</p>
                </div>
                <button id="logout-btn" class="px-3 py-2 rounded-lg bg-white/20 text-sm">🚪 خروج</button>
            </header>
            <main class="flex-1 overflow-y-auto p-3 md:p-6 bg-gray-50">
                <div class="max-w-4xl mx-auto space-y-4">
                    <div id="admin-stats" class="grid grid-cols-3 gap-3"></div>
                    <div class="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                        <h2 class="font-bold text-gray-800 mb-1">➕ فتح عيادة جديدة</h2>
                        <p class="text-xs text-gray-500 mb-3">اكتب إيميل الدكتور وباسورد له وهيتعمل الحساب تلقائيًا. لو الحساب موجود بالفعل سيب الباسورد فاضي.</p>
                        <form id="admin-clinic-form" class="space-y-3">
                            <input name="clinic_name" placeholder="اسم العيادة" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <select name="specialty" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                                <option value="">اختر التخصص</option>
                                <option value="obgyn">🤰 نساء وتوليد</option>
                                <option value="cardiology">❤️ أمراض القلب</option>
                                <option value="oncology">🎗️ الأورام</option>
                                <option value="diabetes_hypertension">💊 السكر والضغط</option>
                                <option value="general">🏥 عيادة عامة (كل الوحدات)</option>
                            </select>
                            <input name="doctor_name" placeholder="اسم الدكتور" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input name="doctor_email" type="email" placeholder="إيميل الدكتور" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input name="doctor_password" type="text" placeholder="باسورد الدكتور (8 أحرف على الأقل)" minlength="8" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <label class="text-xs text-gray-500">نهاية الاشتراك</label>
                            <input name="end" type="date" value="${defEnd}" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <button type="submit" class="w-full bg-slate-700 text-white py-2.5 rounded-lg hover:bg-slate-800">فتح العيادة</button>
                        </form>
                    </div>
                    <h2 class="font-bold text-gray-800">العيادات</h2>
                    <div id="admin-clinics" class="space-y-3"><p class="text-gray-400 text-center py-6">جاري التحميل...</p></div>
                </div>
            </main>
        </div>`;
    }

    // ---------- Render shell (Responsive Sidebar) ----------
    toggleSidebar(forceOpen) {
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebar-overlay');
        if (!sb || !ov) return;
        const open = typeof forceOpen === 'boolean' ? forceOpen : sb.classList.contains('translate-x-full');
        sb.classList.toggle('translate-x-full', !open);
        sb.classList.toggle('translate-x-0', open);
        ov.classList.toggle('hidden', !open);
    }

    render() {
        const app = document.getElementById('app');
        if (this.isAdmin) {
            document.body.className = 'bg-gray-50';
            app.innerHTML = this.renderAdminShell();
            document.getElementById('logout-btn').addEventListener('click', () => this.logout());
            document.getElementById('admin-clinic-form').addEventListener('submit', (e) => this.adminCreateClinic(e));
            return;
        }
        if (!this.profile || this.currentPage === 'locked') {
            document.body.className = 'bg-gradient-to-br from-slate-50 to-blue-50 min-h-screen';
            app.innerHTML = this.renderAuthPages();
            this.bindAuthForms();
            return;
        }

        const theme = this.specialtyTheme;
        document.body.className = 'bg-gray-50';
        const cp = this.currentPage;
        const navBtn = (page, icon, label, active) => `
            <button data-nav="${page}" class="nav-btn w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all
                ${active ? `bg-gradient-to-l ${theme.from} ${theme.to} text-white shadow-md` : 'text-gray-600 hover:bg-gray-100'}">
                <span class="text-lg">${icon}</span><span>${label}</span>
            </button>`;
        const pageTitle = cp === 'dashboard' ? 'لوحة التحكم'
            : (cp === 'patients' || cp === 'patient-detail') ? 'إدارة المرضى'
            : cp === 'appointments' ? 'المواعيد'
            : cp === 'invoices' ? 'الفواتير'
            : cp === 'reports' ? 'التقارير'
            : cp === 'team' ? 'الفريق'
            : cp === 'settings' ? 'إعدادات العيادة' : '';

        app.innerHTML = `
            <div class="flex flex-col h-[100dvh] overflow-hidden">
                <!-- الشريط العلوي: اسم العيادة -->
                <header class="bg-gradient-to-l ${theme.from} ${theme.to} text-white shadow-md z-30 px-3 md:px-6 py-3 flex items-center justify-between">
                    <div class="flex items-center gap-3 min-w-0">
                        <button id="menu-btn" class="md:hidden w-10 h-10 flex items-center justify-center rounded-lg bg-white/20 text-xl" aria-label="القائمة">☰</button>
                        <span class="text-2xl">${theme.icon}</span>
                        <div class="min-w-0">
                            <h1 class="font-bold text-base md:text-lg truncate">${esc(this.clinic?.name || 'ClinicFlow')}</h1>
                            <p class="text-xs text-white/80 truncate">${theme.label} · ${pageTitle}</p>
                        </div>
                    </div>
                    <div class="hidden md:block text-sm text-white/90">
                        ${new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                    </div>
                </header>

                <div class="flex flex-1 overflow-hidden relative">
                    <!-- طبقة تعتيم للموبايل -->
                    <div id="sidebar-overlay" class="hidden fixed inset-0 bg-black/40 z-30 md:hidden"></div>

                    <!-- القائمة الجانبية -->
                    <aside id="sidebar" class="fixed md:static inset-y-0 right-0 z-40 w-64 bg-white border-l border-gray-200 flex flex-col shadow-xl md:shadow-none transform transition-transform duration-200 translate-x-full md:translate-x-0">
                        <div class="md:hidden flex items-center justify-between px-4 py-3 border-b border-gray-100">
                            <span class="font-bold text-gray-700">القائمة</span>
                            <button id="close-menu-btn" class="w-9 h-9 rounded-lg bg-gray-100 text-gray-600">✕</button>
                        </div>
                        <nav class="flex-1 p-3 space-y-1 overflow-y-auto">
                            ${navBtn('dashboard', '📊', 'الرئيسية', cp === 'dashboard')}
                            ${navBtn('patients', '👥', 'المرضى', ['patients', 'patient-detail'].includes(cp))}
                            ${navBtn('appointments', '📅', 'المواعيد', cp === 'appointments')}
                            ${navBtn('invoices', '💰', 'الفواتير', cp === 'invoices')}
                            ${this.profile.role === 'admin' ? navBtn('reports', '📈', 'التقارير', cp === 'reports') + navBtn('team', '🧑‍⚕️', 'الفريق', cp === 'team') + navBtn('settings', '⚙️', 'إعدادات العيادة', cp === 'settings') : ''}
                        </nav>
                        <div class="p-4 border-t border-gray-100">
                            <div class="flex items-center gap-3 mb-3">
                                <div class="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-bold text-sm">${esc((this.profile.full_name || 'U').charAt(0))}</div>
                                <div class="overflow-hidden">
                                    <p class="text-sm font-medium text-gray-800 truncate">${esc(this.profile.full_name || '')}</p>
                                    <p class="text-xs text-gray-500">${this.profile.role === 'admin' ? 'مدير' : esc(this.profile.role)}</p>
                                </div>
                            </div>
                            <button id="logout-btn" class="w-full px-4 py-2.5 rounded-xl text-sm text-red-600 hover:bg-red-50 border border-red-100">🚪 تسجيل الخروج</button>
                        </div>
                    </aside>

                    <!-- المحتوى -->
                    <main class="flex-1 overflow-y-auto p-3 md:p-6 bg-gray-50">
                        <div class="max-w-7xl mx-auto">${this.renderCurrentPage()}</div>
                    </main>
                </div>
            </div>
        `;

        app.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', () => this.navigate(btn.dataset.nav));
        });
        document.getElementById('logout-btn').addEventListener('click', () => this.logout());
        document.getElementById('menu-btn').addEventListener('click', () => this.toggleSidebar());
        document.getElementById('close-menu-btn').addEventListener('click', () => this.toggleSidebar(false));
        document.getElementById('sidebar-overlay').addEventListener('click', () => this.toggleSidebar(false));
        this.bindPageForms();
    }

    renderAuthPages() {
        if (this.currentPage === 'no-clinic' || this.currentPage === 'locked') {
            const locked = this.currentPage === 'locked';
            const reason = this.subscriptionLocked;
            const title = locked ? '🔒 الاشتراك غير فعّال' : '⚠️ الحساب غير مرتبط بعيادة';
            const text = !locked
                ? 'هذا الحساب غير مرتبط بأي عيادة. تواصل مع إدارة البرنامج لتفعيله.'
                : (reason === 'expired'
                    ? `انتهى اشتراك العيادة بتاريخ ${fmtDate(this.clinic?.subscription_end)}. تواصل مع إدارة البرنامج لتجديد الاشتراك.`
                    : 'تم إيقاف اشتراك العيادة. تواصل مع إدارة البرنامج لإعادة التفعيل.');
            return `
            <div class="min-h-screen flex items-center justify-center bg-gray-50 p-4">
                <div class="bg-white p-8 rounded-2xl shadow-lg w-full max-w-md text-center">
                    <h1 class="text-2xl font-bold text-gray-800 mb-3">${title}</h1>
                    ${locked && this.clinic?.name ? `<p class="text-sm text-gray-500 mb-2">${esc(this.clinic.name)}</p>` : ''}
                    <p class="text-sm text-gray-600 mb-6">${text}</p>
                    <button id="complete-signup-logout" class="w-full bg-gray-800 text-white py-2.5 rounded-lg">تسجيل الخروج</button>
                </div>
            </div>`;
        }
        return `
        <div class="min-h-screen flex items-center justify-center p-4">
            <div class="bg-white p-8 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                <div class="bg-gradient-to-l from-blue-600 to-cyan-500 -mx-8 -mt-8 mb-6 px-8 py-8 text-center">
                    <h1 class="text-3xl font-bold text-white">🏥 ClinicFlow</h1>
                    <p class="text-white/80 text-sm mt-1">نظام إدارة العيادات المتخصصة</p>
                </div>
                <form id="login-form" class="space-y-3">
                    <input name="email" type="email" placeholder="البريد الإلكتروني" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                    <input name="password" type="password" placeholder="كلمة المرور" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                    <button type="submit" class="w-full bg-gradient-to-l from-blue-600 to-cyan-500 text-white py-2.5 rounded-lg font-semibold hover:opacity-90">دخول</button>
                </form>
            </div>
        </div>`;
    }

    bindAuthForms() {
        const loginForm = document.getElementById('login-form');
        if (loginForm) loginForm.addEventListener('submit', (e) => this.login(e));
        const registerForm = document.getElementById('register-form');
        if (registerForm) registerForm.addEventListener('submit', (e) => this.registerAccount(e));
        const completeForm = document.getElementById('complete-signup-form');
        if (completeForm) completeForm.addEventListener('submit', (e) => this.completeSignup(e));
        const completeLogout = document.getElementById('complete-signup-logout');
        if (completeLogout) completeLogout.addEventListener('click', () => this.logout());
        const goRegister = document.getElementById('go-register');
        if (goRegister) goRegister.addEventListener('click', (e) => { e.preventDefault(); this.currentPage = 'register'; this.render(); });
        const goLogin = document.getElementById('go-login');
        if (goLogin) goLogin.addEventListener('click', (e) => { e.preventDefault(); this.currentPage = 'login'; this.render(); });
    }

    bindPageForms() {
        const patientForm = document.getElementById('patient-form');
        if (patientForm) patientForm.addEventListener('submit', (e) => this.createPatient(e));
        const backBtn = document.getElementById('back-to-patients');
        if (backBtn) backBtn.addEventListener('click', () => this.navigate('patients'));
        const apptForm = document.getElementById('appointment-form');
        if (apptForm) apptForm.addEventListener('submit', (e) => this.createAppointment(e));
        const invoiceForm = document.getElementById('invoice-form');
        if (invoiceForm) invoiceForm.addEventListener('submit', (e) => this.createInvoice(e));
        const staffForm = document.getElementById('staff-form');
        if (staffForm) staffForm.addEventListener('submit', (e) => this.createStaff(e));
        const settingsForm = document.getElementById('settings-form');
        if (settingsForm) settingsForm.addEventListener('submit', (e) => this.saveClinicSettings(e));
        const searchBox = document.getElementById('patient-search-box');
        if (searchBox) searchBox.addEventListener('input', (e) => this.filterPatients(e.target.value));
    }

    renderCurrentPage() {
        switch (this.currentPage) {
            case 'patients': return this.renderPatientsPage();
            case 'appointments': return this.renderAppointmentsPage();
            case 'patient-detail': return this.renderPatientDetailPage();
            case 'invoices': return this.renderInvoicesPage();
            case 'reports': return this.renderReportsPage();
            case 'team': return this.renderTeamPage();
            case 'settings': return this.renderSettingsPage();
            default: return this.renderDashboard();
        }
    }

    renderDashboard() {
        let specialty = this.clinic?.specialty || 'general';
        if (specialty === 'chronic') specialty = 'diabetes_hypertension';
        const showPregnancy = specialty === 'obgyn' || specialty === 'general';
        const showDiabetes = specialty === 'diabetes_hypertension' || specialty === 'general';
        const showCardiology = specialty === 'cardiology' || specialty === 'general';
        const showOncology = specialty === 'oncology' || specialty === 'general';
        const theme = this.specialtyTheme;

        const statCards = [
            `<div class="bg-white p-4 md:p-5 rounded-xl shadow-md border-t-4 border-${theme.color}-400">
                <h3 class="text-gray-400 text-xs mb-1">مواعيد اليوم</h3>
                <p id="today-appointments" class="text-2xl font-bold text-${theme.color}-600">0</p>
            </div>`,
            `<div class="bg-white p-4 md:p-5 rounded-xl shadow-md border-t-4 border-green-400">
                <h3 class="text-gray-400 text-xs mb-1">إجمالي المرضى</h3>
                <p id="total-patients" class="text-2xl font-bold text-green-600">0</p>
            </div>`,
            `<div class="bg-white p-4 md:p-5 rounded-xl shadow-md border-t-4 border-violet-400">
                <h3 class="text-gray-400 text-xs mb-1">إجمالي الزيارات</h3>
                <p id="total-visits" class="text-2xl font-bold text-violet-600">0</p>
            </div>`,
        ];
        if (showPregnancy) {
            statCards.push(`<div class="bg-white p-4 md:p-5 rounded-xl shadow-md border-t-4 border-pink-400">
                <h3 class="text-gray-400 text-xs mb-1">حالات حمل نشطة</h3>
                <p id="active-pregnancies" class="text-2xl font-bold text-pink-600">0</p>
            </div>`);
        } else {
            statCards.push('<p id="active-pregnancies" style="display:none"></p>');
        }

        const sections = [];
        if (showPregnancy) {
            sections.push(`<div class="bg-white p-4 md:p-5 rounded-xl shadow-md">
                <h2 class="font-bold text-gray-800 mb-3">🤰 متابعة الحمل النشطة</h2>
                <div id="active-pregnancies-list"></div>
            </div>`);
        } else {
            sections.push('<div id="active-pregnancies-list" style="display:none"></div>');
        }
        if (showDiabetes) {
            sections.push(`<div class="bg-white p-4 md:p-5 rounded-xl shadow-md">
                <h2 class="font-bold text-gray-800 mb-3">💊 متابعة السكر والضغط</h2>
                <div id="chronic-conditions-list"></div>
            </div>`);
        } else {
            sections.push('<div id="chronic-conditions-list" style="display:none"></div>');
        }
        if (showCardiology) {
            sections.push(`<div class="bg-white p-4 md:p-5 rounded-xl shadow-md">
                <h2 class="font-bold text-gray-800 mb-3">❤️ متابعة حالات القلب</h2>
                <div id="cardiology-conditions-list"></div>
            </div>`);
        } else {
            sections.push('<div id="cardiology-conditions-list" style="display:none"></div>');
        }
        if (showOncology) {
            sections.push(`<div class="bg-white p-4 md:p-5 rounded-xl shadow-md">
                <h2 class="font-bold text-gray-800 mb-3">🎗️ متابعة حالات الأورام</h2>
                <div id="oncology-conditions-list"></div>
            </div>`);
        } else {
            sections.push('<div id="oncology-conditions-list" style="display:none"></div>');
        }

        return `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-4 md:mb-6">${statCards.join('')}</div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">${sections.join('')}</div>
        `;
    }

    renderPatientsPage() {
        return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-1">
                    <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                        <h2 class="font-bold text-gray-800 mb-4">إضافة مريض جديد</h2>
                        <form id="patient-form" class="space-y-3">
                            <input type="text" name="name" placeholder="اسم المريض" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <select name="gender" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                                <option value="female">أنثى</option>
                                <option value="male">ذكر</option>
                            </select>
                            <input type="text" name="phone" placeholder="رقم الهاتف" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input type="date" name="date_of_birth" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input type="text" name="allergies" placeholder="الحساسية (إن وجدت)" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <input type="text" name="chronic_conditions" placeholder="ملاحظات عامة (اختياري)" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <button type="submit" class="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700">إضافة</button>
                        </form>
                    </div>
                </div>
                <div class="lg:col-span-2">
                    <h2 class="font-bold text-gray-800 mb-4">قائمة المرضى</h2>
                    <input id="patient-search-box" type="text" placeholder="🔍 ابحث بالاسم، الهاتف، أو رقم الملف" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg mb-4">
                    <div id="patients-list"></div>
                </div>
            </div>
        `;
    }

    renderAppointmentsPage() {
        return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-1">
                    <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                        <h2 class="font-bold text-gray-800 mb-4">حجز موعد جديد</h2>
                        <form id="appointment-form" class="space-y-3">
                            <input name="patient_search" list="appointment-patient-list" placeholder="ابحث عن اسم المريض" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <datalist id="appointment-patient-list"></datalist>
                            <input name="start_time" type="datetime-local" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <select name="type" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                                <option value="new">كشف جديد</option>
                                <option value="followup">متابعة</option>
                                <option value="anc">متابعة حمل</option>
                                <option value="chronic_followup">متابعة مرض مزمن</option>
                            </select>
                            <textarea name="notes" placeholder="ملاحظات" class="w-full px-4 py-2.5 border border-gray-200 rounded-lg"></textarea>
                            <button type="submit" class="w-full bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700">حجز</button>
                        </form>
                    </div>
                </div>
                <div class="lg:col-span-2">
                    <h2 class="font-bold text-gray-800 mb-3">المواعيد</h2>
                    <div id="appt-tabs" class="flex flex-wrap gap-2 mb-4"></div>
                    <div id="appointments-list"></div>
                </div>
            </div>
        `;
    }

    renderInvoicesPage() {
        return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-1">
                    <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                        <h2 class="font-bold text-gray-800 mb-4">إنشاء فاتورة جديدة</h2>
                        <form id="invoice-form" class="space-y-3">
                            <input name="patient_search" list="invoice-patient-list" placeholder="ابحث عن اسم المريض" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <datalist id="invoice-patient-list"></datalist>
                            <input name="total_amount" type="number" step="0.01" placeholder="قيمة الخدمة (ج.م)" required class="w-full px-4 py-2.5 border border-gray-200 rounded-lg">
                            <div class="grid grid-cols-2 gap-2">
                                <input name="discount" type="number" step="0.01" placeholder="الخصم" class="px-4 py-2.5 border border-gray-200 rounded-lg">
                                <input name="tax" type="number" step="0.01" placeholder="الضريبة" class="px-4 py-2.5 border border-gray-200 rounded-lg">
                            </div>
                            <button type="submit" class="w-full bg-green-600 text-white py-2.5 rounded-lg hover:bg-green-700">إنشاء الفاتورة</button>
                        </form>
                    </div>
                </div>
                <div class="lg:col-span-2">
                    <h2 class="font-bold text-gray-800 mb-4">الفواتير</h2>
                    <div id="invoices-list"></div>
                </div>
            </div>
        `;
    }

    renderPatientDetailPage() {
        let specialty = this.clinic?.specialty || 'general';
        if (specialty === 'chronic') specialty = 'diabetes_hypertension';
        const clinical = this.isClinicalRole;
        const showPregnancy = clinical && (specialty === 'obgyn' || specialty === 'general');
        const showChronic = clinical && specialty !== 'obgyn';
        const chronicMeta = {
            oncology: { title: 'متابعة الأورام والقياسات', icon: '🎗️' },
            cardiology: { title: 'متابعة القلب والقياسات', icon: '❤️' },
            diabetes_hypertension: { title: 'متابعة السكر والضغط', icon: '💊' },
            general: { title: 'الأمراض المزمنة والقياسات', icon: '💊' },
        }[specialty] || { title: 'الأمراض المزمنة والقياسات', icon: '💊' };

        const columns = [`
            <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                <h3 class="font-bold text-gray-800 mb-3">سجل الزيارات</h3>
                ${!clinical ? '<p class="text-xs text-gray-400 mb-2">🔒 التفاصيل الطبية متاحة للطاقم الطبي فقط</p>' : ''}
                <div id="patient-visits"></div>
            </div>`];
        if (showPregnancy) {
            columns.push(`
            <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                <h3 class="font-bold text-gray-800 mb-3">🤰 متابعة الحمل</h3>
                <div id="pregnancy-section"></div>
            </div>`);
        } else {
            columns.push('<div id="pregnancy-section" style="display:none"></div>');
        }
        if (showChronic) {
            columns.push(`
            <div class="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                <h3 class="font-bold text-gray-800 mb-3">${chronicMeta.icon} ${chronicMeta.title}</h3>
                <div id="chronic-section"></div>
            </div>`);
        } else {
            columns.push('<div id="chronic-section" style="display:none"></div>');
        }

        return `
            <button id="back-to-patients" class="mb-4 text-blue-600 text-sm">&rarr; رجوع لقائمة المرضى</button>
            <div id="patient-detail-header" class="bg-white p-5 rounded-xl shadow-sm border border-gray-100 mb-6"></div>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">${columns.join('')}</div>
        `;
    }
}

const app = new ClinicApp();
