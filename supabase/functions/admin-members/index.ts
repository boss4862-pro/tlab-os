// Member management for the back office. Auth: signed-in admin only.
// body.action = list | create | update | delete
import { requireAdmin } from '../_shared/db.ts';
import { HttpError, json, readJson, requireMethod, serve } from '../_shared/http.ts';

const TIERS = ['free', 'pro', 'boss'];

serve(async (req) => {
  requireMethod(req, 'POST');
  const { db, userId } = await requireAdmin(req);
  const body = await readJson(req);
  const action = String(body.action || 'list');

  if (action === 'list') {
    const [users, profiles] = await Promise.all([
      db.auth.admin.listUsers({ page: 1, perPage: 200 }),
      db.from('profiles').select('id, display_name, role, tier, is_active, created_at'),
    ]);
    if (users.error) throw new HttpError(500, users.error.message);
    if (profiles.error) throw new HttpError(500, profiles.error.message);
    const byId = new Map((profiles.data ?? []).map((p: any) => [p.id, p]));
    const members = users.data.users.map((u: any) => {
      const p: any = byId.get(u.id) ?? {};
      return {
        id: u.id,
        email: u.email ?? '',
        display_name: p.display_name ?? '',
        role: p.role ?? 'member',
        tier: p.tier ?? 'free',
        is_active: p.is_active ?? true,
        email_confirmed: Boolean(u.email_confirmed_at),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
      };
    });
    return json({ ok: true, members });
  }

  if (action === 'create') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.display_name || '').trim().slice(0, 60) || email.split('@')[0];
    const tier = TIERS.includes(body.tier) ? body.tier : 'free';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'อีเมลไม่ถูกต้อง');
    if (password.length < 8) throw new HttpError(400, 'รหัสผ่านต้องอย่างน้อย 8 ตัวอักษร');
    const { data, error } = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    });
    if (error || !data.user) throw new HttpError(400, error?.message || 'สร้างสมาชิกไม่สำเร็จ');
    const { error: pErr } = await db.from('profiles').upsert({ id: data.user.id, display_name: displayName, tier });
    if (pErr) throw new HttpError(500, pErr.message);
    return json({ ok: true, id: data.user.id });
  }

  const id = String(body.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'ไม่พบสมาชิก');
  const { data: target } = await db.from('profiles').select('role').eq('id', id).maybeSingle();
  if (!target) throw new HttpError(404, 'ไม่พบสมาชิก');

  if (action === 'update') {
    const patch: Record<string, unknown> = {};
    if (typeof body.display_name === 'string' && body.display_name.trim()) patch.display_name = body.display_name.trim().slice(0, 60);
    if (TIERS.includes(body.tier)) patch.tier = body.tier;
    if (typeof body.is_active === 'boolean') {
      if (target.role === 'admin') throw new HttpError(400, 'ปิดบัญชีผู้ดูแลระบบไม่ได้');
      patch.is_active = body.is_active;
      const { error } = await db.auth.admin.updateUserById(id, { ban_duration: body.is_active ? 'none' : '876000h' });
      if (error) throw new HttpError(500, error.message);
    }
    if (typeof body.new_password === 'string' && body.new_password) {
      if (target.role === 'admin' && id !== userId) throw new HttpError(400, 'เปลี่ยนรหัสผ่านผู้ดูแลคนอื่นไม่ได้');
      if (body.new_password.length < 8) throw new HttpError(400, 'รหัสผ่านต้องอย่างน้อย 8 ตัวอักษร');
      const { error } = await db.auth.admin.updateUserById(id, { password: body.new_password });
      if (error) throw new HttpError(500, error.message);
    }
    if (Object.keys(patch).length) {
      const { error } = await db.from('profiles').update(patch).eq('id', id);
      if (error) throw new HttpError(500, error.message);
    }
    return json({ ok: true, updated_id: id });
  }

  if (action === 'delete') {
    if (target.role === 'admin' || id === userId) throw new HttpError(400, 'ลบบัญชีผู้ดูแลระบบไม่ได้');
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) throw new HttpError(500, error.message);
    return json({ ok: true, deleted_id: id });
  }

  throw new HttpError(400, 'ไม่รู้จักคำสั่ง');
});
