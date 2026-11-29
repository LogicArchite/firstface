import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api, fmtTime } from '../../lib/api.js';
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  Empty,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  cn,
  toast,
} from '../../components/ui.jsx';

const ROLE_LABEL = { admin: '管理员', teacher: '老师', student: '学生' };
const EMPTY_NEW = { role: 'student', name: '', email: '', phone: '', studentNo: '', password: '' };

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ role: '', status: params.get('status') || '', q: '' });
  const [newOpen, setNewOpen] = useState(false);
  const [newUser, setNewUser] = useState({ ...EMPTY_NEW });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const data = await api('/admin/users', query);
      setUsers(data.users || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    if (params.get('status')) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(
    () => ({
      all: users.length,
      pending: users.filter((u) => u.status === 'pending').length,
      active: users.filter((u) => u.status === 'active').length,
      disabled: users.filter((u) => u.status === 'disabled').length,
    }),
    [users],
  );

  const act = async (fn, successText) => {
    setBusy(true);
    try {
      await fn();
      toast.success(successText);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setCreating(true);
    try {
      const res = await api('/admin/users', {
        method: 'POST',
        body: {
          role: newUser.role,
          name: newUser.name,
          email: newUser.email,
          phone: newUser.phone,
          studentNo: newUser.role === 'student' ? newUser.studentNo : undefined,
          password: newUser.password || undefined,
        },
      });
      setCreated({ name: newUser.name, password: res.initialPassword });
      setNewOpen(false);
      setNewUser({ ...EMPTY_NEW });
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="用户管理"
        description="审核注册账号、重置密码、停用账号、解绑微信"
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <UserPlus size={15} /> 新建账号
          </Button>
        }
      />

      <div className="mb-4">
        <Tabs
          tabs={[
            { value: '', label: '全部', count: counts.all },
            { value: 'pending', label: '待审核', count: counts.pending },
            { value: 'active', label: '正常', count: counts.active },
            { value: 'disabled', label: '已停用', count: counts.disabled },
          ]}
          value={filters.status}
          onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
        />
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="角色" className="w-36">
          <Select value={filters.role} onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value }))}>
            <option value="">全部</option>
            <option value="student">学生</option>
            <option value="teacher">老师</option>
            <option value="admin">管理员</option>
          </Select>
        </Field>
        <Field label="搜索" className="min-w-[200px] flex-1">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
            <Input className="pl-8" value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} placeholder="姓名 / 邮箱 / 手机号 / 学号" />
          </div>
        </Field>
      </div>

      {loading ? (
        <Loading />
      ) : users.length === 0 ? (
        <div className="card">
          <Empty icon={Users} title="没有匹配的用户" />
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px] text-left">
            <thead>
              <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] text-ink-500">
                <th className="px-4 py-2.5 font-medium">用户</th>
                <th className="px-4 py-2.5 font-medium">角色</th>
                <th className="px-4 py-2.5 font-medium">联系方式</th>
                <th className="px-4 py-2.5 font-medium">状态</th>
                <th className="px-4 py-2.5 font-medium">注册时间</th>
                <th className="px-4 py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-ink-100 text-[12.5px] last:border-0 hover:bg-ink-50/40">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} size={30} dark={u.status === 'active'} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink-900">{u.name}</p>
                        <p className="text-[11px] text-ink-400">{u.student_no ? `学号 ${u.student_no}` : `ID ${u.id}`}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-ink-600">{ROLE_LABEL[u.role]}</td>
                  <td className="px-4 py-2.5 text-[11.5px] text-ink-500">
                    <p>{u.email || '—'}</p>
                    <p className="text-ink-400">{u.phone || '—'}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge code={u.status} />
                    {u.status === 'rejected' && u.reject_reason ? (
                      <p className="mt-1 max-w-[180px] truncate text-[10.5px] text-ink-400" title={u.reject_reason}>
                        {u.reject_reason}
                      </p>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[11.5px] text-ink-400">{fmtTime(u.created_at)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {u.status === 'pending' ? (
                        <>
                          <Button size="sm" loading={busy} onClick={() => act(() => api(`/admin/users/${u.id}/approve`, { method: 'POST', body: {} }), '已通过审核')}>
                            <Check size={13} /> 通过
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => { setRejecting(u); setRejectReason(''); }}>
                            <X size={13} /> 驳回
                          </Button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => setEditing(u)}
                            className="rounded-md px-2 py-1 text-[11.5px] text-ink-600 hover:bg-ink-100 hover:text-ink-900"
                          >
                            编辑
                          </button>
                          {u.role !== 'admin' ? (
                            <button
                              onClick={() => act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { status: u.status === 'disabled' ? 'active' : 'disabled' } }), u.status === 'disabled' ? '已启用' : '已停用')}
                              className="rounded-md px-2 py-1 text-[11.5px] text-ink-600 hover:bg-ink-100 hover:text-ink-900"
                            >
                              {u.status === 'disabled' ? '启用' : '停用'}
                            </button>
                          ) : null}
                          <button
                            onClick={() => act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { resetPassword: true } }), '密码已重置为 Hw@123456')}
                            className="rounded-md px-2 py-1 text-[11.5px] text-ink-600 hover:bg-ink-100 hover:text-ink-900"
                          >
                            重置密码
                          </button>
                          {u.wechat_openid ? (
                            <button
                              onClick={() => act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { unbindWechat: true } }), '已解绑微信')}
                              className="rounded-md px-2 py-1 text-[11.5px] text-ink-600 hover:bg-ink-100 hover:text-ink-900"
                            >
                              解绑微信
                            </button>
                          ) : null}
                          {u.role !== 'admin' ? (
                            <button onClick={() => setDeleting(u)} className="rounded-md px-2 py-1 text-[11.5px] text-ink-400 hover:bg-ink-100 hover:text-ink-900">
                              <Trash2 size={13} />
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 新建账号 */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="新建账号"
        description="管理员创建的账号无需审核，可直接登录"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setNewOpen(false)}>
              取消
            </Button>
            <Button size="sm" loading={creating} onClick={create} disabled={!newUser.name || (!newUser.email && !newUser.phone)}>
              创建
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="角色" required>
            <Select value={newUser.role} onChange={(e) => setNewUser((f) => ({ ...f, role: e.target.value }))}>
              <option value="student">学生</option>
              <option value="teacher">老师</option>
              <option value="admin">管理员</option>
            </Select>
          </Field>
          <Field label="姓名" required>
            <Input value={newUser.name} onChange={(e) => setNewUser((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="邮箱">
            <Input value={newUser.email} onChange={(e) => setNewUser((f) => ({ ...f, email: e.target.value }))} placeholder="you@school.edu" />
          </Field>
          <Field label="手机号">
            <Input value={newUser.phone} onChange={(e) => setNewUser((f) => ({ ...f, phone: e.target.value }))} />
          </Field>
          {newUser.role === 'student' ? (
            <Field label="学号" required>
              <Input value={newUser.studentNo} onChange={(e) => setNewUser((f) => ({ ...f, studentNo: e.target.value }))} />
            </Field>
          ) : null}
          <Field label="初始密码" hint="留空则使用 Hw@123456">
            <Input value={newUser.password} onChange={(e) => setNewUser((f) => ({ ...f, password: e.target.value }))} placeholder="至少 8 位，含字母与数字" />
          </Field>
        </div>
      </Modal>

      {/* 编辑账号 */}
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title="编辑账号"
        description={editing ? `#${editing.id} ${editing.name}` : ''}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              loading={busy}
              onClick={() =>
                act(async () => {
                  await api(`/admin/users/${editing.id}`, {
                    method: 'PATCH',
                    body: {
                      name: editing.name,
                      email: editing.email,
                      phone: editing.phone,
                      studentNo: editing.student_no,
                    },
                  });
                  setEditing(null);
                }, '已保存')
              }
            >
              保存
            </Button>
          </>
        }
      >
        {editing ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="姓名">
              <Input value={editing.name} onChange={(e) => setEditing((u) => ({ ...u, name: e.target.value }))} />
            </Field>
            <Field label="角色">
              <Input value={ROLE_LABEL[editing.role]} disabled />
            </Field>
            <Field label="邮箱">
              <Input value={editing.email || ''} onChange={(e) => setEditing((u) => ({ ...u, email: e.target.value }))} />
            </Field>
            <Field label="手机号">
              <Input value={editing.phone || ''} onChange={(e) => setEditing((u) => ({ ...u, phone: e.target.value }))} />
            </Field>
            {editing.role === 'student' ? (
              <Field label="学号">
                <Input value={editing.student_no || ''} onChange={(e) => setEditing((u) => ({ ...u, student_no: e.target.value }))} />
              </Field>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* 驳回 */}
      <Modal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="驳回注册申请"
        description={rejecting ? `${rejecting.name} 将无法登录，原因会通过站内通知告知` : ''}
        width="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRejecting(null)}>
              取消
            </Button>
            <Button
              size="sm"
              loading={busy}
              onClick={() =>
                act(async () => {
                  await api(`/admin/users/${rejecting.id}/reject`, { method: 'POST', body: { reason: rejectReason } });
                  setRejecting(null);
                }, '已驳回')
              }
            >
              确认驳回
            </Button>
          </>
        }
      >
        <Field label="驳回原因" required hint="例如：学号与姓名不匹配，请提供学生证照片后重新注册">
          <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="填写原因" maxLength={200} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title="确认删除该账号？"
        message={deleting ? `将删除 ${deleting.name}（${ROLE_LABEL[deleting.role]}）及其班级关联。已有提交记录的用户无法删除，建议改为停用。` : ''}
        confirmText="删除"
        loading={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          act(async () => {
            await api(`/admin/users/${deleting.id}`, { method: 'DELETE' });
            setDeleting(null);
          }, '已删除')
        }
      />

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="账号创建成功"
        width="max-w-md"
        footer={
          <Button size="sm" onClick={() => setCreated(null)}>
            知道了
          </Button>
        }
      >
        {created ? (
          <div className="space-y-2 text-[13px] text-ink-700">
            <p>姓名：{created.name}</p>
            <p>
              初始密码：<span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono">{created.password}</span>
            </p>
            <p className="text-[12px] text-ink-500">请通过安全方式告知本人，首次登录后建议修改密码。</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
