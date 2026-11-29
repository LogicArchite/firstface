import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, ClipboardList, Plus, QrCode, Search } from 'lucide-react';
import { api, fmtTime, timeLeft } from '../../lib/api.js';
import QrModal from '../../components/QrModal.jsx';
import {
  Badge,
  Button,
  Checkbox,
  Empty,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
  cn,
  toast,
} from '../../components/ui.jsx';

const EMPTY_FORM = {
  courseId: '',
  classId: '',
  title: '',
  description: '',
  allowedTypes: ['file', 'image'],
  maxSizeMB: '50',
  deadline: '',
  noteRequired: false,
  allowLate: false,
};

function toLocalInput(daysAhead = 7) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

export default function TeacherTasks() {
  const [params, setParams] = useSearchParams();
  const [tasks, setTasks] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [classes, setClasses] = useState([]);
  const [saving, setSaving] = useState(false);
  const [qrTask, setQrTask] = useState(null);

  const load = async () => {
    const [t, c] = await Promise.all([api('/teacher/tasks'), api('/teacher/courses')]);
    setTasks(t.tasks || []);
    setCourses(c.courses || []);
  };

  useEffect(() => {
    load()
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (params.get('new') === '1' && courses.length) {
      setForm({ ...EMPTY_FORM, courseId: String(courses[0].id), deadline: toLocalInput(7) });
      setCreating(true);
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courses]);

  useEffect(() => {
    if (!form.courseId) return;
    api(`/teacher/courses/${form.courseId}`)
      .then((data) => setClasses(data.classes || []))
      .catch(() => setClasses([]));
  }, [form.courseId]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, courseId: courses[0] ? String(courses[0].id) : '', deadline: toLocalInput(7) });
    setCreating(true);
  };

  const createTask = async () => {
    setSaving(true);
    try {
      const res = await api('/teacher/tasks', {
        method: 'POST',
        body: {
          courseId: Number(form.courseId),
          classId: form.classId ? Number(form.classId) : null,
          title: form.title,
          description: form.description,
          allowedTypes: form.allowedTypes,
          maxSizeMB: Number(form.maxSizeMB),
          deadline: form.deadline ? form.deadline.replace('T', ' ') : null,
          noteRequired: form.noteRequired,
          allowLate: form.allowLate,
        },
      });
      toast.success('任务已创建，学生端立即可见');
      setCreating(false);
      await load();
      setQrTask(res.task);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (filter === 'open' && t.status !== 'open') return false;
      if (filter === 'closed' && t.status !== 'closed') return false;
      if (filter === 'pending' && Number(t.pending_count) === 0) return false;
      if (keyword && !`${t.title}${t.course_name}`.includes(keyword)) return false;
      return true;
    });
  }, [tasks, filter, keyword]);

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title="作业任务"
        description="为课程发起收集任务，二维码、截止时间、类型限制都在这里设置"
        actions={
          <Button onClick={openCreate}>
            <Plus size={15} /> 发起收集
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg bg-ink-100 p-1">
          {[
            { value: 'all', label: '全部' },
            { value: 'open', label: '进行中' },
            { value: 'pending', label: '待批阅' },
            { value: 'closed', label: '已关闭' },
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => setFilter(tab.value)}
              className={cn(
                'rounded-md px-3 py-1.5 text-[12.5px] font-medium transition',
                filter === tab.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索任务名或课程" className="pl-8" />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <Empty
            icon={ClipboardList}
            title="还没有任务"
            description="点击右上角「发起收集」，设置作业名称与截止时间即可"
            action={<Button onClick={openCreate}>发起收集</Button>}
          />
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((task) => {
            const left = timeLeft(task.deadline);
            const submitted = Number(task.submitted_count || 0);
            return (
              <div key={task.id} className="card p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/teacher/tasks/${task.id}`} className="truncate text-[14px] font-medium text-ink-900 hover:underline">
                        {task.title}
                      </Link>
                      <StatusBadge code={task.status} />
                      {Number(task.pending_count) > 0 ? <Badge tone="dark">{task.pending_count} 待批阅</Badge> : null}
                      {left.passed ? <Badge tone="muted">已截止</Badge> : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-400">
                      <span>{task.course_name}</span>
                      {task.class_name ? <span>{task.class_name}</span> : <span>全课程</span>}
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} /> {task.deadline ? fmtTime(task.deadline) : '不限截止'} {!left.passed ? `· ${left.text}` : ''}
                      </span>
                      <span>{submitted} 份已交</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setQrTask(task)}>
                      <QrCode size={14} /> 二维码
                    </Button>
                    <Link to={`/teacher/tasks/${task.id}`}>
                      <Button size="sm">查阅</Button>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="发起收集任务"
        description="创建后学生端立即可见并收到站内通知"
        width="max-w-2xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCreating(false)}>
              取消
            </Button>
            <Button size="sm" loading={saving} onClick={createTask} disabled={!form.title || !form.courseId}>
              创建任务
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="课程" required>
            <Select value={form.courseId} onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value, classId: '' }))}>
              <option value="">选择课程</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.code}）
                </option>
              ))}
            </Select>
          </Field>
          <Field label="面向班级" hint="不选则面向该课程全部学生">
            <Select value={form.classId} onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}>
              <option value="">全课程</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="作业名称" required className="sm:col-span-2">
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="例如：实验一 · TCP 抓包分析" maxLength={150} />
          </Field>
          <Field label="作业说明" className="sm:col-span-2">
            <Textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="提交要求、格式说明、评分标准等"
            />
          </Field>
          <Field label="允许上传的类型" required>
            <div className="flex flex-wrap gap-4 pt-1.5">
              {[
                ['file', '文件'],
                ['image', '图片'],
                ['video', '视频'],
              ].map(([value, label]) => (
                <Checkbox
                  key={value}
                  checked={form.allowedTypes.includes(value)}
                  onChange={(checked) =>
                    setForm((f) => ({
                      ...f,
                      allowedTypes: checked ? [...f.allowedTypes, value] : f.allowedTypes.filter((t) => t !== value),
                    }))
                  }
                  label={label}
                />
              ))}
            </div>
          </Field>
          <Field label="单文件大小上限（MB）">
            <Input type="number" min="1" max="2048" value={form.maxSizeMB} onChange={(e) => setForm((f) => ({ ...f, maxSizeMB: e.target.value }))} />
          </Field>
          <Field label="截止时间" hint="留空表示不限时间">
            <Input type="datetime-local" value={form.deadline} onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))} />
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <Checkbox checked={form.noteRequired} onChange={(v) => setForm((f) => ({ ...f, noteRequired: v }))} label="备注必填" />
            <Checkbox checked={form.allowLate} onChange={(v) => setForm((f) => ({ ...f, allowLate: v }))} label="允许逾期补交" />
          </div>
        </div>
      </Modal>

      <QrModal open={!!qrTask} task={qrTask} onClose={() => setQrTask(null)} />
    </div>
  );
}
