// ============================================================
// ClinicFlow - Edge Function: manage-users
// الاسم عند النشر لازم يكون: manage-users
// يتولى: إنشاء حسابات، تغيير الباسورد، إيقاف/تفعيل الموظفين
// ============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

// الأدوار المسموح لمدير العيادة بإنشائها (بدون admin)
const STAFF_ROLES = ['doctor', 'nurse', 'receptionist'];
const MIN_PASSWORD = 8;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // 1) من هو المتصل؟
    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return json({ error: 'غير مصرح: سجّل الدخول من جديد' }, 401);
    }
    const caller = userData.user;

    // 2) عميل بصلاحيات كاملة (يُستخدم بعد التحقق من الصلاحية فقط)
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: pa } = await admin
      .from('platform_admins')
      .select('email')
      .eq('email', (caller.email ?? '').toLowerCase())
      .maybeSingle();
    const isPlatform = !!pa;

    const { data: callerProfile } = await admin
      .from('profiles')
      .select('id, clinic_id, role')
      .eq('id', caller.id)
      .maybeSingle();
    const isClinicAdmin = !!callerProfile && callerProfile.role === 'admin';

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    // ---------- مدير المنصة: إنشاء حساب دكتور ----------
    if (action === 'create_user') {
      if (!isPlatform) return json({ error: 'غير مصرح' }, 403);
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      if (!email || password.length < MIN_PASSWORD) {
        return json({ error: `الإيميل مطلوب والباسورد ${MIN_PASSWORD} أحرف على الأقل` }, 400);
      }
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, id: data.user?.id });
    }

    // ---------- تغيير باسورد ----------
    if (action === 'reset_password') {
      const target = String(body.user_id ?? '');
      const password = String(body.password ?? '');
      if (!target) return json({ error: 'المستخدم مطلوب' }, 400);
      if (password.length < MIN_PASSWORD) {
        return json({ error: `الباسورد ${MIN_PASSWORD} أحرف على الأقل` }, 400);
      }
      if (!isPlatform) {
        if (!isClinicAdmin) return json({ error: 'غير مصرح' }, 403);
        const { data: tp } = await admin
          .from('profiles')
          .select('clinic_id, role')
          .eq('id', target)
          .maybeSingle();
        if (!tp || tp.clinic_id !== callerProfile!.clinic_id || tp.role === 'admin') {
          return json({ error: 'لا يمكنك تغيير باسورد هذا المستخدم' }, 403);
        }
      }
      const { error } = await admin.auth.admin.updateUserById(target, { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    // ---------- باقي العمليات: لمدير العيادة فقط ----------
    if (!isClinicAdmin) return json({ error: 'غير مصرح' }, 403);
    const clinicId = callerProfile!.clinic_id;

    if (action === 'list_staff') {
      const { data: rows, error } = await admin
        .from('profiles')
        .select('id, full_name, role')
        .eq('clinic_id', clinicId)
        .order('full_name');
      if (error) return json({ error: error.message }, 400);
      const staff = [];
      for (const r of rows ?? []) {
        const { data } = await admin.auth.admin.getUserById(r.id);
        const u = data?.user;
        const banned = !!u?.banned_until && new Date(u.banned_until) > new Date();
        staff.push({
          id: r.id,
          full_name: r.full_name,
          role: r.role,
          email: u?.email ?? '',
          banned,
        });
      }
      return json({ staff });
    }

    if (action === 'create_staff') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const fullName = String(body.full_name ?? '').trim();
      const role = String(body.role ?? '');
      if (!email || !fullName) return json({ error: 'الاسم والإيميل مطلوبين' }, 400);
      if (password.length < MIN_PASSWORD) {
        return json({ error: `الباسورد ${MIN_PASSWORD} أحرف على الأقل` }, 400);
      }
      if (!STAFF_ROLES.includes(role)) return json({ error: 'دور غير صالح' }, 400);

      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) return json({ error: error?.message ?? 'تعذّر إنشاء الحساب' }, 400);

      const { error: pErr } = await admin.from('profiles').insert({
        id: data.user.id,
        clinic_id: clinicId,
        full_name: fullName,
        role,
      });
      if (pErr) {
        await admin.auth.admin.deleteUser(data.user.id); // تراجع
        return json({ error: 'تعذّر ربط الموظف بالعيادة: ' + pErr.message }, 400);
      }
      return json({ ok: true, id: data.user.id });
    }

    if (action === 'set_staff_banned') {
      const target = String(body.user_id ?? '');
      const banned = body.banned === true;
      const { data: tp } = await admin
        .from('profiles')
        .select('clinic_id, role')
        .eq('id', target)
        .maybeSingle();
      if (!tp || tp.clinic_id !== clinicId || tp.role === 'admin') {
        return json({ error: 'لا يمكنك تعديل هذا المستخدم' }, 403);
      }
      const { error } = await admin.auth.admin.updateUserById(target, {
        ban_duration: banned ? '876000h' : 'none',
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: 'عملية غير معروفة' }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
