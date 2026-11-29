import React, { useEffect, useMemo, useState } from 'react';
import { Archive, BookOpen, GraduationCap, Plus, Users, X } from 'lucide-react';
import { api } from '../../lib/api.js';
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
  Tabs,
  cn,
  toast,
} from '../../components/ui.jsx';

const EMPTY = { code: '', name: '', subject: '', term: '' };

export default function AdminCourses() {
  const [courses, setCourses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY });
  const [busy, setBusy] = useState(false);
  const [managing, setManaging] = useState(null);
  const [manageTab, setManageTab] = useState('teachers');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [teacherToAdd, setTeacherToAdd] = useState('');
  const [enroll, setEnroll] = useState({ studentId: '', classId: '' });
  const [removing, setRemoving] = useState(null);

  const load = async () => {
    const [c, t, s] = await Promise.all([
      api('/admin/courses'),
      api('/admin/users', { role: 'teacher' }),
      api('/admin/users', { role: 'student', status: 'active' }),
    ]);
    setCourses(c.courses || []);
    setTeachers(t.users || []);
    setStudents(s.users || []);
  };

  useEffect(() => {
    load()
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const openManage = async (course) => {
    setManaging(course);
    setManageTab('teachers');
    setDetailLoading(true);
    try {
      const data = await api(`/admin/courses/${course.id}/students`);
      setDetail(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!managing) return;
    const [data] = await Promise.all([api(`/admin/courses/${managing.id}/students`), load()]);
    setDetail(data);
  };

  const createCourse = async () => {
    setBusy(true);
    try {
      await api('/admin/courses', { method: 'POST', body: form });
      toast.success('课程已创建');
      setCreating(false);
      setForm({ ...EMPTY });
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn, text) => {
    try {
      await fn();
      toast.success(text);
      await refreshDetail();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const filteredStudents = useMemo(() => students, [students]);
  const managedCourse = managing ? courses.find((c) => c.id === managing.id) || managing : null;

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title="课程管理"
        description="建课、分配老师、管理班级与学生归属"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus size={15} /> 新建课程
          </Button>
        }
      />

      {courses.length === 0 ? (
        <div className="card">
          <Empty icon={BookOpen} title="还没有课程" description="先创建课程，再分配老师、建立班级、导入学生" action={<Button onClick={() => setCreating(true)}>新建课程</Button>} />
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <div key={course.id} className={cn('card p-4', Number(course.archived) === 1 && 'bg-ink-50/60')}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-400">{course.code}</span>
                    <h3 className="text-[14.5px] font-semibold text-ink-900">{course.name}</h3>
                    {Number(course.archived) === 1 ? <Badge tone="muted">已归档</Badge> : null}
                  </div>
                  <p className="mt-1 text-[11.5px] text-ink-400">
                    {course.subject || '未设置科目'} · {course.term || '未设置学期'} · {course.class_count} 个班级 · {course.student_count} 名学生 · {course.task_count} 个任务
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {course.teachers.length === 0 ? (
                      <Badge tone="outline">未分配老师</Badge>
                    ) : (
                      course.teachers.map((t) => (
                        <span key={t.id} className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-white py-0.5 pl-0.5 pr-2">
                          <Avatar name={t.name} size={18} />
                          <span className="text-[11px] text-ink-700">{t.name}</span>
                        </span>
                      ))
                    )}
                    {course.classes.map((c) => (
                      <Badge key={c.id} tone="muted">
                        {c.name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => openManage(course)}>
                    <GraduationCap size={14} /> 管理
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await api(`/admin/courses/${course.id}`, { method: 'PATCH', body: { archived: Number(course.archived) === 1 ? 0 : 1 } });
                        toast.success(Number(course.archived) === 1 ? '已取消归档' : '已归档');
                        await load();
                      } catch (err) {
                        toast.error(err.message);
                      }
                    }}
                  >
                    <Archive size={14} /> {Number(course.archived) === 1 ? '取消归档' : '归档'}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="新建课程"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCreating(false)}>
              取消
            </Button>
            <Button size="sm" loading={busy} onClick={createCourse} disabled={!form.code || !form.name}>
              创建
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="课程编号" required>
            <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="如 CS201" />
          </Field>
          <Field label="课程名称" required>
            <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="如 计算机网络" />
          </Field>
          <Field label="科目">
            <Input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} placeholder="计算机" />
          </Field>
          <Field label="学期">
            <Input value={form.term} onChange={(e) => setForm((f) => ({ ...f, term: e.target.value }))} placeholder="2025-2026 秋" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!managing}
        onClose={() => setManaging(null)}
        title={managedCourse ? `${managedCourse.name} · 课程管理` : ''}
        description={managedCourse ? `${managedCourse.code} · ${managedCourse.subject || '未设置科目'} · ${managedCourse.term || '未设置学期'}` : ''}
        width="max-w-3xl"
      >
        <Tabs
          tabs={[
            { value: 'teachers', label: '老师', count: managedCourse?.teachers?.length || 0 },
            { value: 'classes', label: '班级', count: detail?.classes?.length || 0 },
            { value: 'students', label: '学生名单', count: detail?.students?.length || 0 },
          ]}
          value={manageTab}
          onChange={setManageTab}
        />

        {detailLoading ? (
          <Loading />
        ) : (
          <div className="mt-4">
            {manageTab === 'teachers' ? (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <Select value={teacherToAdd} onChange={(e) => setTeacherToAdd(e.target.value)} className="flex-1">
                    <option value="">选择要分配的老师</option>
                    {teachers
                      .filter((t) => !managedCourse?.teachers?.some((x) => x.id === t.id))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}（{t.email}）
                        </option>
                      ))}
                  </Select>
                  <Button
                    size="sm"
                    disabled={!teacherToAdd}
                    onClick={() =>
                      act(async () => {
                        await api(`/admin/courses/${managing.id}/teachers`, { method: 'POST', body: { teacherId: Number(teacherToAdd) } });
                        setTeacherToAdd('');
                      }, '已分配老师')
                    }
                  >
                    <Plus size={14} /> 分配
                  </Button>
                </div>
                <div className="space-y-2">
                  {(managedCourse?.teachers || []).map((t) => (
                    <div key={t.id} className="flex items-center gap-2.5 rounded-lg border border-ink-200 px-3 py-2">
                      <Avatar name={t.name} size={28} dark />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-ink-900">{t.name}</p>
                        <p className="text-[11px] text-ink-400">{t.email}</p>
                      </div>
                      <button
                        onClick={() => setRemoving({ type: 'teacher', id: t.id, name: t.name })}
                        className="text-ink-300 hover:text-ink-900"
                        title="移除"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                  {(managedCourse?.teachers || []).length === 0 ? <p className="py-5 text-center text-[12px] text-ink-400">还没有分配老师</p> : null}
                </div>
              </div>
            ) : null}

            {manageTab === 'classes' ? (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <Input value={newClassName} onChange={(e) => setNewClassName(e.target.value)} placeholder="班级名称，如 计科2101" />
                  <Button
                    size="sm"
                    disabled={!newClassName.trim()}
                    onClick={() =>
                      act(async () => {
                        await api(`/admin/courses/${managing.id}/classes`, { method: 'POST', body: { name: newClassName } });
                        setNewClassName('');
                      }, '班级已创建')
                    }
                  >
                    <Plus size={14} /> 添加
                  </Button>
                </div>
                <div className="space-y-2">
                  {(detail?.classes || []).map((c) => (
                    <div key={c.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2">
                      <Users size={14} className="text-ink-400" />
                      <p className="flex-1 text-[13px] text-ink-800">{c.name}</p>
                      <span className="text-[11px] text-ink-400">
                        {detail?.students?.filter((s) => s.class_id === c.id).length || 0} 人
                      </span>
                      <button onClick={() => setRemoving({ type: 'class', id: c.id, name: c.name })} className="text-ink-300 hover:text-ink-900" title="删除班级">
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                  {(detail?.classes || []).length === 0 ? <p className="py-5 text-center text-[12px] text-ink-400">还没有班级，先添加一个</p> : null}
                </div>
              </div>
            ) : null}

            {manageTab === 'students' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Select value={enroll.studentId} onChange={(e) => setEnroll((f) => ({ ...f, studentId: e.target.value }))} className="min-w-[180px] flex-1">
                    <option value="">选择学生</option>
                    {filteredStudents
                      .filter((s) => !detail?.students?.some((x) => x.id === s.id))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}（{s.student_no}）
                        </option>
                      ))}
                  </Select>
                  <Select value={enroll.classId} onChange={(e) => setEnroll((f) => ({ ...f, classId: e.target.value }))} className="w-40">
                    <option value="">选择班级</option>
                    {(detail?.classes || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="sm"
                    disabled={!enroll.studentId || !enroll.classId}
                    onClick={() =>
                      act(async () => {
                        await api(`/admin/courses/${managing.id}/enroll`, {
                          method: 'POST',
                          body: { studentId: Number(enroll.studentId), classId: Number(enroll.classId) },
                        });
                        setEnroll({ studentId: '', classId: '' });
                      }, '已加入班级')
                    }
                  >
                    加入
                  </Button>
                </div>

                <div className="overflow-hidden rounded-lg border border-ink-200">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] text-ink-500">
                        <th className="px-3 py-2 font-medium">学生</th>
                        <th className="px-3 py-2 font-medium">学号</th>
                        <th className="px-3 py-2 font-medium">班级</th>
                        <th className="px-3 py-2 text-right font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail?.students || []).map((s) => (
                        <tr key={s.id} className="border-b border-ink-100 text-[12.5px] last:border-0">
                          <td className="px-3 py-2 text-ink-900">{s.name}</td>
                          <td className="px-3 py-2 text-ink-500">{s.student_no || '—'}</td>
                          <td className="px-3 py-2">
                            <select
                              className="rounded border border-ink-200 bg-white px-1.5 py-1 text-[11.5px] text-ink-700"
                              value={s.class_id || ''}
                              onChange={(e) =>
                                act(
                                  () => api(`/admin/courses/${managing.id}/transfer`, { method: 'POST', body: { studentId: s.id, classId: Number(e.target.value) } }),
                                  '已转班',
                                )
                              }
                            >
                              {(detail?.classes || []).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              onClick={() => setRemoving({ type: 'student', id: s.id, name: s.name })}
                              className="text-[11.5px] text-ink-500 hover:text-ink-900"
                            >
                              移出课程
                            </button>
                          </td>
                        </tr>
                      ))}
                      {(detail?.students || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-[12px] text-ink-400">
                            课程还没有学生，先建立班级再加入学生
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        title="确认移除？"
        message={
          removing?.type === 'teacher'
            ? `将从本课程移除老师 ${removing?.name}，其权限立即失效。`
            : removing?.type === 'class'
              ? `将删除班级 ${removing?.name}（班级下已有任务时无法删除）。`
              : `将学生 ${removing?.name} 移出本课程全部班级。`
        }
        confirmText="确认"
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          act(async () => {
            if (removing.type === 'teacher') await api(`/admin/courses/${managing.id}/teachers/${removing.id}`, { method: 'DELETE' });
            if (removing.type === 'class') await api(`/admin/classes/${removing.id}`, { method: 'DELETE' });
            if (removing.type === 'student') await api(`/admin/courses/${managing.id}/students/${removing.id}`, { method: 'DELETE' });
            setRemoving(null);
          }, '已完成')
        }
      />
    </div>
  );
}
